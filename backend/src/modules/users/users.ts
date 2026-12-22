import { Controller, Get, Post, Patch, Req, Param } from "@nestjs/common";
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
  password,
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
  await tx.user.findUniqueOrThrow({ where: { id: clerkId, role: "CLERK" } });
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
    ? await tx.user.update({ where: { id: userId, role }, data })
    : await tx.user.create({
        data: { ...data, role, passwordHash: passwordHash!, mfa },
      });
  if (role === "LAWYER") {
    const profile = {
      registrationNumber: registrationNumber!,
      firstNameAr: data.firstName,
      lastNameAr: data.lastName,
      firstNameFr,
      lastNameFr,
      provinceId,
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
      temp = secret(),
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
      u = await db.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      id: await db.$transaction(
        (tx) => save(tx, r, person.parse(r.body), u.role, userId),
        { isolationLevel: "Serializable" },
      ),
    };
  }
  @Post(":id/reset") async reset(@Param("id") key: string, @Req() r: Actor) {
    const temporary = secret(),
      userId = id.parse(key);
    await db.$transaction([
      db.user.update({
        where: { id: userId },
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
        where: { id: { in: ids }, role: "LAWYER" },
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
