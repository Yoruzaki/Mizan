import { Controller, Get, Req } from "@nestjs/common";
import { Actor, db, identity, page, id } from "../../core";
@Controller("audit-logs")
export class Audit {
  @Get() async list(@Req() r: Actor) {
    const where = { actorId: id.optional().parse(r.query.actorId) };
    const [items, total] = await db.$transaction([
      db.auditLog.findMany({
        where,
        ...page(r.query),
        include: { actor: { select: identity } },
        orderBy: { createdAt: "desc" },
      }),
      db.auditLog.count({ where }),
    ]);
    return { items, total };
  }
}
