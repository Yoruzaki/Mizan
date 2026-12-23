import { Controller, Get, Req, Param, Patch, Post } from "@nestjs/common";
import { Prisma, Status } from "@prisma/client";
import { DateTime } from "luxon";
import { z } from "zod";
import { identifier } from "../users/users";
import {
  Actor,
  Tx,
  db,
  roles,
  scope,
  provinceCode,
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
            { lawyerRegistrationSnapshot: term },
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
const representative = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("registered"),
    registrationNumber: identifier,
  }),
  z.strictObject({
    kind: z.literal("external"),
    fullName: str,
    registrationNumber: str.optional(),
    country: str.optional(),
    bar: str.optional(),
  }),
]);
async function checkIntake(tx: Tx, actorId: string, departmentId: string) {
  if (!(await settings(tx)).clerkIntake) fail(403);
  // Hold the assignment until commit so a simultaneous revocation cannot race the insert.
  const assigned = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "ClerkAssignment"
    WHERE "clerkId"=${actorId}::uuid AND "departmentId"=${departmentId}::uuid FOR SHARE`;
  if (!assigned.length) fail(403);
}
async function lawyerInfo(
  tx: Tx,
  actorId: string,
  entry?: z.infer<typeof representative>,
) {
  if (entry?.kind === "external")
    return {
      lawyerId: null,
      lawyerNameSnapshot: entry.fullName,
      lawyerRegistrationSnapshot: entry.registrationNumber ?? null,
      externalCountry: entry.country ?? null,
      externalBar: entry.bar ?? null,
    };
  const profile = await tx.lawyerProfile.findFirstOrThrow({
    where: {
      ...(entry
        ? { registrationNumber: entry.registrationNumber }
        : { userId: actorId }),
      user: { role: "LAWYER", isActive: true },
    },
  });
  return {
    lawyerId: profile.userId,
    lawyerNameSnapshot: profile.firstNameAr + " " + profile.lastNameAr,
    lawyerRegistrationSnapshot: profile.registrationNumber,
  };
}
async function validate(tx: Tx, data: z.infer<typeof form>) {
  const link = await tx.departmentRequestType.findFirst({
    where: {
      departmentId: data.departmentId,
      typeId: data.typeId,
      isActive: true,
      type: { isActive: true },
      department: {
        isActive: true,
        court: { isActive: true, province: { isActive: true, code: provinceCode } },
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
  @roles("CLERK") @Post("intake/lookup") async lookup(@Req() r: Actor) {
    const { departmentId, registrationNumber } = z
      .strictObject({ departmentId: id, registrationNumber: identifier })
      .parse(r.body);
    return db.$transaction(async (tx) => {
      await checkIntake(tx, r.user.id, departmentId);
      const info = await lawyerInfo(tx, r.user.id, {
        kind: "registered",
        registrationNumber,
      });
      await audit(tx, r, "INTAKE_LOOKUP", "User", info.lawyerId!);
      return { fullName: info.lawyerNameSnapshot };
    });
  }
  @roles("LAWYER", "CLERK") @Post() async create(@Req() r: Actor) {
    const key = id.parse(r.headers["idempotency-key"]);
    const submittedById = r.user.id;
    const { lawyer, ...data } =
      r.user.role === "CLERK"
        ? form.extend({ lawyer: representative }).parse(r.body)
        : { ...form.parse(r.body), lawyer: undefined };
    const payloadHash = hash(JSON.stringify({ ...data, lawyer }));
    return db.$transaction(async (tx) => {
      if (lawyer) await checkIntake(tx, submittedById, data.departmentId);
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${submittedById}))`;
      const exists = await tx.request.findFirst({
        where: { submittedById, idempotencyKey: key, ...scope(r) },
        include,
      });
      if (exists) {
        if (exists.payloadHash !== payloadHash) fail(409);
        return exists;
      }
      const valid = await validate(tx, data);
      const info = await lawyerInfo(tx, submittedById, lawyer);
      const { lawyerId } = info;
      const sameLawyer = lawyerId ? { lawyerId } : info;
      const fingerprint = hash(
        JSON.stringify([sameLawyer, data.departmentId, data.caseNumber]),
      );
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(1,hashtext(${fingerprint}))`;
      if (
        await tx.request.findFirst({
          where: {
            ...valid,
            ...sameLawyer,
            status: { not: "CANCELLED" },
            createdAt: { gt: new Date(Date.now() - 60000) },
          },
        })
      )
        fail(409);
      const [n] = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT nextval('request_reference') AS n`;
      const referenceNumber =
        "REQ-" + local().year + "-" + String(n.n).padStart(6, "0");
      const item = await tx.request.create({
        data: {
          ...valid,
          ...info,
          submittedById,
          referenceNumber,
          idempotencyKey: key,
          payloadHash,
        },
        include,
      });
      await tx.requestHistory.create({
        data: {
          actorId: submittedById,
          requestId: item.id,
          newStatus: "SUBMITTED",
        },
      });
      if (lawyerId) await notice(tx, lawyerId, item.id, "SUBMITTED");
      await audit(
        tx,
        r,
        lawyer ? "CLERK_SUBMIT" : "SUBMIT",
        "Request",
        item.id,
        { source: lawyer?.kind ?? "self" },
      );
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
      if (current.lawyerId) await notice(tx, current.lawyerId, key, "EDIT");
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
      if (
        current.lawyerId &&
        (action !== "remark" || (visible && policy.shareRemarks))
      )
        await notice(tx, current.lawyerId, key, newStatus);
      await audit(tx, r, action.toUpperCase(), "Request", key, {
        previousStatus,
        newStatus,
      });
      return { status: newStatus, version: version + 1 };
    });
  }
}
