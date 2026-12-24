import { Controller, Get, Post, Patch, Delete, Req, Param } from "@nestjs/common";
import { Prisma, Role } from "@prisma/client";
import { Secret } from "otpauth";
import { z } from "zod";
import {
  Actor,
  Tx,
  db,
  roles,
  lang,
  str,
  email,
  phone,
  id,
  page,
  safe,
  fail,
  secret,
  temporaryPassword,
  password,
  khenchelaId,
  seal,
  audit,
} from "../../core";
export const identifier = str.toLowerCase().regex(/^[\p{L}\p{N}._\/-]+$/u);
export const person = z.object({
  username: identifier,
  firstName: str,
  lastName: str,
  email,
  phone,
  registrationNumber: identifier.optional(),
  firstNameFr: str.nullish(),
  lastNameFr: str.nullish(),
  provinceId: id.nullish(),
  departmentIds: z.array(id).max(200).default([]),
  isActive: z.boolean().default(true),
});
export type Person = z.infer<typeof person>;
export async function assign(tx: Tx, r: Actor, clerkId: string, ids: string[]) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${clerkId}::uuid FOR UPDATE`;
  await tx.user.findUniqueOrThrow({ where: { id: clerkId, role: "CLERK", deletedAt: null } });
  await tx.clerkAssignment.deleteMany({ where: { clerkId } });
  await tx.clerkAssignment.createMany({
    data: ids.map((departmentId) => ({
      departmentId,
      clerkId,
      assignedById: r.user.id,
    })),
  });
  await audit(tx, r, "ASSIGN", "User", clerkId, { ids });
}
export async function save(
  tx: Tx,
  r: Actor,
  b: Person,
  role: Role,
  userId?: string,
  passwordHash?: string,
  mfa?: string,
) {
  const {
    registrationNumber,
    firstNameFr,
    lastNameFr,
    provinceId,
    departmentIds,
    ...data
  } = b;
  if (userId === r.user.id && !data.isActive) fail();
  const keys = [data.username];
  if (role === "LAWYER") keys.push(identifier.parse(registrationNumber));
  if (
    await tx.user.findFirst({
      where: {
        ...(userId && { id: { not: userId } }),
        OR: [
          { username: { in: keys } },
          { profile: { registrationNumber: { in: keys } } },
        ],
      },
    })
  )
    fail(409);
  const u = userId
    ? await tx.user.update({ where: { id: userId, role, deletedAt: null }, data })
    : await tx.user.create({
        data: { ...data, role, passwordHash: passwordHash!, mfa },
      });
  if (role === "LAWYER") {
    const fixedProvince = await khenchelaId(tx);
    if (provinceId && provinceId !== fixedProvince) fail(400);
    const profile = {
      registrationNumber: registrationNumber!,
      firstNameAr: data.firstName,
      lastNameAr: data.lastName,
      firstNameFr,
      lastNameFr,
      provinceId: fixedProvince,
    };
    await tx.lawyerProfile.upsert({
      where: { userId: u.id },
      create: { userId: u.id, ...profile },
      update: profile,
    });
  }
  if (role === "CLERK") await assign(tx, r, u.id, departmentIds);
  if (!data.isActive)
    await tx.refreshSession.updateMany({
      where: { userId: u.id },
      data: { revokedAt: new Date() },
    });
  await audit(tx, r, userId ? "USER_UPDATED" : "USER_CREATED", "User", u.id, {
    role,
    active: data.isActive,
  });
  return u.id;
}
export function userWhere(r: Actor): Prisma.UserWhereInput {
  const q = z
    .object({
      role: z.enum(Role).optional(),
      q: str.optional(),
      active: z.enum(["true", "false"]).optional(),
    })
    .parse(r.query);
  const term = { contains: q.q, mode: "insensitive" as const };
  return {
    deletedAt: null,
    role: q.role,
    isActive: q.active === undefined ? undefined : q.active === "true",
    ...(q.q && {
      OR: [
        { username: term },
        { firstName: term },
        { lastName: term },
        { phone: term },
        { profile: { registrationNumber: term } },
        { profile: { firstNameFr: term } },
        { profile: { lastNameFr: term } },
      ],
    }),
  };
}
export async function listUsers(r: Actor, role?: Role) {
  const where = { ...userWhere(r), ...(role && { role }) };
  const [items, total] = await db.$transaction([
    db.user.findMany({
      where,
      select: safe,
      ...page(r.query),
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    db.user.count({ where }),
  ]);
  return { items, total };
}
@Controller("users")
export class Users {
  @Post("invitations") async invitations(@Req() r: Actor) {
    const {ids} = z.object({ids: z.array(id).min(1).max(1000)}).strict().parse(r.body);
    const selected = [...new Set(ids)];
    return db.$transaction(async tx => {
      const users = await tx.user.findMany({
        where: {id: {in: selected}, role: "LAWYER", deletedAt: null, isActive: true},
        select: {username:true,firstName:true,lastName:true,profile:{select:{registrationNumber:true}}},
        orderBy: [{lastName:"asc"},{id:"asc"}],
      });
      if (users.length !== selected.length) fail(409);
      await audit(tx,r,"INVITATIONS_PREPARED","User",undefined,{count:users.length});
      return users.map(u=>({username:u.username,firstName:u.firstName,lastName:u.lastName,registrationNumber:u.profile?.registrationNumber}));
    });
  }
  @Delete(":id") async remove(@Req() r: Actor, @Param("id") key: string) {
    const userId = id.parse(key);
    if (userId === r.user.id) fail(409);
    return db.$transaction(async tx => {
      // Serialize administrator removal so concurrent requests cannot remove each other.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "role" = 'ADMIN' ORDER BY "id" FOR UPDATE`;
      await tx.user.findUniqueOrThrow({where: {id: r.user.id, role: "ADMIN", isActive: true, deletedAt: null}});
      const user = await tx.user.findUniqueOrThrow({where: {id: userId}});
      if (user.deletedAt) return {id: userId};
      const now = new Date();
      await tx.user.update({where: {id: userId}, data: {deletedAt: now, isActive: false}});
      await tx.refreshSession.updateMany({where: {userId, revokedAt: null}, data: {revokedAt: now}});
      await tx.clerkAssignment.deleteMany({where: {clerkId: userId}});
      await audit(tx, r, "USER_DELETED", "User", userId, {role: user.role});
      return {id: userId};
    });
  }
  @Get() list(@Req() r: Actor) {
    return listUsers(r);
  }
  @roles("LAWYER", "CLERK", "ADMIN") @Patch("me") async profile(
    @Req() r: Actor,
  ) {
    const data = z
      .object({ phone, email, lang: lang.optional() })
      .strict()
      .parse(r.body);
    const [u] = await db.$transaction([
      db.user.update({ where: { id: r.user.id }, data, select: safe }),
      audit(db, r, "PROFILE", "User", r.user.id),
    ]);
    return u;
  }
  @Post() async create(@Req() r: Actor) {
    const role = z.enum(Role).parse(r.body.role),
      temp = role === "ADMIN" ? secret() : temporaryPassword(),
      otp = role === "ADMIN" ? new Secret().base32 : undefined,
      b = person.parse(r.body),
      digest = await password(temp);
    const id = await db.$transaction(
      (tx) =>
        save(tx, r, b, role, undefined, digest, otp ? seal(otp) : undefined),
      { isolationLevel: "Serializable" },
    );
    return { id, temporary: temp, otp };
  }
  @Patch(":id") async edit(@Param("id") key: string, @Req() r: Actor) {
    const userId = id.parse(key),
      u = await db.user.findUniqueOrThrow({ where: { id: userId, deletedAt: null } });
    return {
      id: await db.$transaction(
        (tx) => save(tx, r, person.parse(r.body), u.role, userId),
        { isolationLevel: "Serializable" },
      ),
    };
  }
  @Post(":id/reset") async reset(@Param("id") key: string, @Req() r: Actor) {
    const userId = id.parse(key),
      target = await db.user.findUniqueOrThrow({ where: { id: userId, deletedAt: null }, select: { role: true } }),
      temporary = target.role === "ADMIN" ? secret() : temporaryPassword();
    await db.$transaction([
      db.user.update({
        where: { id: userId, deletedAt: null },
        data: {
          passwordHash: await password(temporary),
          mustChangePassword: true,
        },
      }),
      db.refreshSession.updateMany({
        where: { userId },
        data: { revokedAt: new Date() },
      }),
      audit(db, r, "PASSWORD_RESET", "User", userId),
    ]);
    return { temporary };
  }
  @Post("bulk") async bulk(@Req() r: Actor) {
    const { ids, isActive } = z
      .object({ ids: z.array(id).min(1).max(1000), isActive: z.boolean() })
      .parse(r.body);
    return db.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: { in: ids }, role: "LAWYER", deletedAt: null },
        data: { isActive },
      });
      if (result.count !== ids.length) fail();
      if (!isActive)
        await tx.refreshSession.updateMany({
          where: { userId: { in: ids } },
          data: { revokedAt: new Date() },
        });
      await audit(
        tx,
        r,
        isActive ? "ACTIVATE" : "DEACTIVATE",
        "User",
        undefined,
        { ids },
      );
      return result;
    });
  }
}
