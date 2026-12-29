import "dotenv/config";
import { PrismaClient, Prisma, Role, User } from "@prisma/client";
import { SetMetadata, HttpException } from "@nestjs/common";
import { Request } from "express";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomInt,
  createHash,
} from "crypto";
import { DateTime } from "luxon";
import { z } from "zod";
import argon from "argon2";
export const db = new PrismaClient(),
  prod = process.env.NODE_ENV === "production",
  pilot = process.env.NODE_ENV === "pilot";
export type Tx = Prisma.TransactionClient;
export type Actor = Request & { user: User; sid: string; cid: string };
export const roles = (...roles: (Role | "PUBLIC" | "PASSWORD")[]) =>
  SetMetadata("roles", roles);
export function fail(status = 400, message = "INVALID"): never {
  throw new HttpException(message, status);
}
export const id = z.uuid(),
  str = z.string().trim().min(1).max(160),
  text = z.string().trim().max(1500),
  lang = z.enum(["ar", "fr"]),
  phone = z.string().trim().max(40).nullish(),
  email = z.email().max(180).nullish();
export const paging = z.object({
  page: z.coerce.number().int().positive().max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export function page(q: unknown) {
  const { page, limit } = paging.parse(q);
  return { skip: (page - 1) * limit, take: limit };
}
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export const password = (v: string) =>
  argon.hash(v, {
    type: argon.argon2id,
    memoryCost: 32768,
    timeCost: 3,
    parallelism: 1,
  });
export const secret = () => randomBytes(18).toString("base64url");
export const temporaryPassword = () =>
  Array.from({ length: 8 }, () => randomInt(10).toString()).join("");
export function seal(value: string) {
  const iv = randomBytes(12),
    c = createCipheriv(
      "aes-256-gcm",
      Buffer.from(process.env.MFA_KEY!, "hex"),
      iv,
    );
  return Buffer.concat([
    iv,
    c.update(value),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
export function unseal(value: string) {
  const b = Buffer.from(value, "base64"),
    d = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(process.env.MFA_KEY!, "hex"),
      b.subarray(0, 12),
    );
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString();
}
export const local = () => DateTime.now().setZone("Africa/Algiers");
export const identity = { id: true, firstName: true, lastName: true };
export const safe = {
  ...identity,
  role: true,
  username: true,
  phone: true,
  email: true,
  lang: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  lastLoginAt: true,
  profile: true,
  clerkAssignmentclerk: { select: { departmentId: true } },
};
export function audit(
  tx: Tx,
  r: Actor,
  action: string,
  entityType: string,
  entityId?: string,
  metadata?: Prisma.InputJsonObject,
) {
  return tx.auditLog.create({
    data: {
      action,
      actorId: r.user?.id,
      entityType,
      entityId,
      metadata,
      requestCorrelationId: r.cid,
    },
  });
}
export const policy = z
  .object({
    maintenance: z.boolean().default(false),
    allowEdit: z.boolean().default(false),
    allowCancel: z.boolean().default(false),
    lawyerNextDayOnly: z.boolean().default(true),
    lawyerCutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("14:30"),
    clerkIntake: z.boolean().default(process.env.NODE_ENV==="development"),
    acknowledge: z.boolean().default(false),
    forward: z.boolean().default(false),
    process: z.boolean().default(false),
    remark: z.boolean().default(false),
    shareRemarks: z.boolean().default(false),
    orgAr: str.default("إدارة الطلبات"),
    orgFr: str.default("Gestion des demandes"),
    support: z.string().max(150).default(""),
    appDownloadUrl: z.url({protocol: /^https$/}).max(1000).refine(value => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password;
    }).default("https://mohami40.com/downloads/Mizan-Pilot.apk"),
    defaultProvince: id.nullish(),
    retentionDays: z.number().int().positive().nullish(),
    landscape: z.boolean().default(false),
    signature: z.boolean().default(true),
    logo: z
      .string()
      .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/)
      .max(100000)
      .nullish(),
    columns: z
      .array(
        z.enum([
          "number",
          "reference",
          "case",
          "lawyer",
          "person",
          "type",
          "hearing",
          "remark",
          "court",
          "department",
        ]),
      )
      .min(1)
      .max(10)
      .default(["number", "case", "lawyer", "person", "type", "hearing"]),
  })
  .strict();
export const provinceCode = "40";
export const courtIntakeCode = (courtId: string) => "GENERAL-" + courtId;
export async function createCourtIntake(tx: Tx, courtId: string) {
  const types = await tx.requestType.findMany({select: {id: true}});
  return tx.department.create({data: {
    courtId, code: courtIntakeCode(courtId), nameAr: "الطلبات العامة", nameFr: "Demandes générales",
    departmentRequestTypedepartment: {create: types.map(t => ({typeId: t.id}))},
  }});
}
export async function khenchelaId(tx: Tx = db) {
  const row = await tx.province.findUniqueOrThrow({where: {code: provinceCode}, select: {id: true}});
  return row.id;
}
export async function settings(tx: Tx = db) {
  const [row, defaultProvince] = await Promise.all([
    tx.systemSetting.findUnique({where: {key: "policy"}}), khenchelaId(tx),
  ]);
  return {...policy.parse(row?.value ?? {}), defaultProvince};
}
export const scope = (r: Actor): Prisma.RequestWhereInput =>
  r.user.role === "ADMIN"
    ? {}
    : r.user.role === "LAWYER"
      ? { lawyerId: r.user.id }
      : {
          department: {
            clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
          },
        };
export function clean(data: unknown) {
  return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonObject;
}
