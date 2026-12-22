import { Controller, Get, Req, Patch, Param } from "@nestjs/common";
import { Actor, db, page, roles, id } from "../../core";
@Controller("notifications")
@roles("LAWYER", "CLERK", "ADMIN")
export class Notifications {
  @Get() async list(@Req() r: Actor) {
    const where = { userId: r.user.id };
    const [items, total, unread] = await db.$transaction([
      db.notification.findMany({
        where,
        ...page(r.query),
        orderBy: { createdAt: "desc" },
      }),
      db.notification.count({ where }),
      db.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, total, unread };
  }
  @Patch(":id") read(@Req() r: Actor, @Param("id") key: string) {
    return db.notification.update({
      where: { id: id.parse(key), userId: r.user.id },
      data: { readAt: new Date() },
    });
  }
}
