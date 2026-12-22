import { db, settings, local } from "./core";
import { randomUUID } from "crypto";
import { z } from "zod";

// Operator-only. Identify records for human review without exporting case content.
async function review() {
  const actorId = z.uuid().parse(process.env.REVIEW_ADMIN_ID);
  const ticket = z
    .string()
    .regex(/^[a-zA-Z0-9._-]{3,80}$/)
    .parse(process.env.REVIEW_TICKET);
  const admin = await db.user.findFirst({
    where: { id: actorId, isActive: true, role: "ADMIN" },
  });
  const { retentionDays } = await settings();
  if (!admin || !retentionDays)
    throw Error("Active administrator and approved review days required");
  const cutoff = local()
    .startOf("day")
    .minus({ days: retentionDays })
    .toJSDate();
  const where = { updatedAt: { lt: cutoff } };
  const total = await db.request.count({ where });
  await db.auditLog.create({
    data: {
      actorId,
      requestCorrelationId: randomUUID(),
      entityType: "Request",
      action: "RETENTION_REVIEW",
      metadata: { ticket, total, retentionDays },
    },
  });
  let cursor: string | undefined;
  for (;;) {
    const batch: { id: string }[] = await db.request.findMany({
      select: { id: true },
      where: { ...where, id: cursor ? { gt: cursor } : undefined },
      orderBy: { id: "asc" },
      take: 250,
    });
    if (!batch.length) break;
    for (const { id } of batch) process.stdout.write(id + "\n");
    cursor = batch.at(-1)!.id;
  }
}
review().finally(() => db.$disconnect());
