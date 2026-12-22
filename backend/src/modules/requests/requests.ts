import { Controller, Get, Req, Param, Patch, Post } from "@nestjs/common";
import { Prisma, Status } from "@prisma/client";
import { DateTime } from "luxon";
import { z } from "zod";
import {
  Actor,
  Tx,
  db,
  roles,
  scope,
  settings,
  page,
  fail,
  local,
  str,
  text,
  id,
  hash,
  audit,
  identity,
  clean,
} from "../../core";
const date = z.iso.date();
export const filters = z.object({
  q: str.optional(),
  status: z.enum(Status).optional(),
  typeId: id.optional(),
  provinceId: id.optional(),
  courtId: id.optional(),
  departmentId: id.optional(),
  lawyerId: id.optional(),
  from: date.optional(),
  to: date.optional(),
  by: z.enum(["hearing", "submission"]).default("submission"),
  ids: z.array(id).max(5000).optional(),
});
export function where(r: Actor, input: unknown): Prisma.RequestWhereInput {
  const {
    q,
    status,
    typeId,
    provinceId,
    courtId,
    departmentId,
    lawyerId,
    from,
    to,
    by,
    ids,
  } = filters.parse(input);
  if (from && to && from > to) fail();
  const term = { contains: q, mode: "insensitive" as const };
  const zone = by === "hearing" ? "utc" : "Africa/Algiers";
  return {
    AND: [
      scope(r),
      {
        id: ids ? { in: ids } : undefined,
        lawyerId,
        departmentId,
        status,
        typeId,
        department: { courtId, court: { provinceId } },
        ...(q && {
          OR: [
            { caseNumber: term },
            { referenceNumber: term },
            { lawyerNameSnapshot: term },
            { concernedPersonName: term },
          ],
        }),
        ...((from || to) && {
          [by === "hearing" ? "hearingDate" : "createdAt"]: {
            gte: from ? DateTime.fromISO(from, { zone }).toJSDate() : undefined,
            lt: to
              ? DateTime.fromISO(to, { zone }).plus({ days: 1 }).toJSDate()
              : undefined,
          },
        }),
      },
    ],
  };
}
export const include = {
  department: { include: { court: { include: { province: true } } } },
  type: true,
};
const form = z
  .object({
    departmentId: id,
    typeId: id,
    caseNumber: str,
    concernedPersonName: str,
    hearingDate: date.nullish(),
    reason: text.nullish(),
    notes: text.nullish(),
  })
  .strict();
async function validate(tx: Tx, data: z.infer<typeof form>) {
  const link = await tx.departmentRequestType.findFirst({
    where: {
      departmentId: data.departmentId,
      typeId: data.typeId,
      isActive: true,
      type: { isActive: true },
      department: {
        isActive: true,
        court: { isActive: true, province: { isActive: true } },
      },
    },
    include: { department: true, type: true },
  });
  if (!link) fail();
  const cfg = link.type.configuration as Record<string, boolean>,
    d = link.department;
  if (
    ((cfg.requireHearing || d.hearingRequired) && !data.hearingDate) ||
    (cfg.requireReason && !data.reason) ||
    (!cfg.reason && !cfg.requireReason && data.reason) ||
    (cfg.requireNotes && !data.notes) ||
    (d.deadline && local().toFormat("HH:mm") > d.deadline)
  )
    fail();
  return {
    ...data,
    hearingDate: data.hearingDate ? new Date(data.hearingDate) : null,
    notes: data.notes || null,
    reason: data.reason || null,
  };
}
const notice = (
  tx: Tx,
  userId: string,
  relatedRequestId: string,
  notificationType: string,
) =>
  tx.notification.create({
    data: {
      userId,
      relatedRequestId,
      notificationType,
      title: "تحديث الطلب",
      message: "Demande mise à jour",
    },
  });
import { LifecycleService, transitionDto } from "./lifecycle.service";
@Controller("requests")
@roles("ADMIN", "LAWYER", "CLERK")
export class Requests {
  constructor(private readonly lifecycle: LifecycleService) {}
  @Get(["", "me"]) async list(@Req() r: Actor) {
    const filter = where(r, r.query);
    const [items, total] = await db.$transaction([
      db.request.findMany({
        where: filter,
        ...page(r.query),
        include,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      db.request.count({ where: filter }),
    ]);
    return { items, total };
  }
  @Get(":id") async detail(@Req() r: Actor, @Param("id") key: string) {
    const item = await db.request.findFirstOrThrow({
      where: { id: id.parse(key), ...scope(r) },
      include: {
        ...include,
        requestHistoryrequest: {
          orderBy: { createdAt: "asc" },
          include: { actor: { select: identity } },
        },
        requestRevisionrequest: {
          orderBy: { revisionNumber: "asc" },
          include: { modifiedBy: { select: identity } },
        },
      },
    });
    if (r.user.role === "LAWYER") {
      const cfg = await settings();
      for (const event of item.requestHistoryrequest)
        if (!cfg.shareRemarks || !event.visible) event.remark = null;
    }
    return item;
  }
  @Get(":id/history") async history(@Req() r: Actor, @Param("id") key: string) {
    return (await this.detail(r, key)).requestHistoryrequest;
  }
  @roles("LAWYER") @Post() async create(@Req() r: Actor) {
    const key = id.parse(r.headers["idempotency-key"]),
      data = form.parse(r.body),
      payloadHash = hash(JSON.stringify(data)),
      lawyerId = r.user.id;
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${lawyerId}))`;
      const exists = await tx.request.findUnique({
        where: { lawyerId_idempotencyKey: { lawyerId, idempotencyKey: key } },
        include,
      });
      if (exists) {
        if (exists.payloadHash !== payloadHash) fail(409);
        return exists;
      }
      const valid = await validate(tx, data);
      if (
        await tx.request.findFirst({
          where: {
            ...valid,
            lawyerId,
            status: { not: "CANCELLED" },
            createdAt: { gt: new Date(Date.now() - 60000) },
          },
        })
      )
        fail(409);
      const profile = await tx.lawyerProfile.findUniqueOrThrow({
        where: { userId: lawyerId },
      });
      const [n] = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT nextval('request_reference') AS n`;
      const referenceNumber =
        "REQ-" + local().year + "-" + String(n.n).padStart(6, "0");
      const item = await tx.request.create({
        data: {
          ...valid,
          lawyerId,
          referenceNumber,
          idempotencyKey: key,
          payloadHash,
          lawyerNameSnapshot: profile.firstNameAr + " " + profile.lastNameAr,
          lawyerRegistrationSnapshot: profile.registrationNumber,
        },
        include,
      });
      await tx.requestHistory.create({
        data: { actorId: lawyerId, requestId: item.id, newStatus: "SUBMITTED" },
      });
      await notice(tx, lawyerId, item.id, "SUBMITTED");
      await audit(tx, r, "SUBMIT", "Request", item.id);
      return item;
    });
  }
  @roles("ADMIN", "LAWYER") @Patch(":id") async edit(
    @Req() r: Actor,
    @Param("id") key: string,
  ) {
    const { version, changeReason, ...data } = form
      .extend({ version: z.number().int(), changeReason: str })
      .parse(r.body);
    return db.$transaction(async (tx) => {
      const old = await tx.request.findFirstOrThrow({
        where: { id: id.parse(key), ...scope(r) },
      });
      if (
        old.status === "CANCELLED" ||
        (r.user.role === "LAWYER" &&
          (!(await settings(tx)).allowEdit || old.status !== "SUBMITTED"))
      )
        fail(403);
      if (old.version !== version) fail(409);
      const next = await validate(tx, data);
      const current = await tx.request.update({
        where: { id: key, version },
        data: { ...next, version: { increment: 1 } },
        include,
      });
      await tx.requestRevision.create({
        data: {
          requestId: key,
          revisionNumber: version,
          previousValues: clean(old),
          newValues: clean(current),
          modifiedById: r.user.id,
          modificationReason: changeReason,
        },
      });
      await notice(tx, current.lawyerId, key, "EDIT");
      await audit(tx, r, "CORRECT", "Request", key, { version });
      return current;
    });
  }
  @Post(":id/:action") async act(
    @Req() r: Actor,
    @Param("id") key: string,
    @Param("action") action: string,
  ) {
    const input = transitionDto.parse(r.body);
    const { version, changeReason, remark, visible } = input;
    return db.$transaction(async (tx) => {
      const current = await tx.request.findFirstOrThrow({
        where: { id: id.parse(key), ...scope(r) },
      });
      const policy = await settings(tx),
        actorId = r.user.id,
        role = r.user.role;
      const previousStatus = current.status,
        newStatus = this.lifecycle.next(current, role, policy, action, input);
      const result = await tx.request.updateMany({
        where: { id: key, version, ...scope(r) },
        data: { status: newStatus, version: { increment: 1 } },
      });
      if (!result.count) fail(409);
      await tx.requestHistory.create({
        data: {
          requestId: key,
          previousStatus,
          newStatus,
          actorId,
          changeReason: action === "cancel" ? changeReason : null,
          remark,
          visible: visible && policy.shareRemarks,
        },
      });
      if (action !== "remark" || (visible && policy.shareRemarks))
        await notice(tx, current.lawyerId, key, newStatus);
      await audit(tx, r, action.toUpperCase(), "Request", key, {
        previousStatus,
        newStatus,
      });
      return { status: newStatus, version: version + 1 };
    });
  }
}
