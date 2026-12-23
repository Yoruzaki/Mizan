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
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      db.notification.count({ where }),
      db.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, total, unread };
  }
  @Patch("read-all") async readAll(@Req() r: Actor) {
    const result = await db.notification.updateMany({
      where: { userId: r.user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { read: result.count };
  }
  @Patch(":id") read(@Req() r: Actor, @Param("id") key: string) {
    return db.notification.update({
      where: { id: id.parse(key), userId: r.user.id },
      data: { readAt: new Date() },
    });
  }
}
