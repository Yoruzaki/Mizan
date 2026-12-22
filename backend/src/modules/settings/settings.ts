import { Controller, Req, Get, Patch, Post } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, roles, policy, audit, settings, str } from "../../core";
@Controller("settings")
export class Settings {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() async read() {
    return settings();
  }
  @Patch() async write(@Req() r: Actor) {
    const value = policy.parse(r.body),
      key = "policy";
    await db.$transaction(async (tx) => {
      const old = await settings(tx);
      await tx.systemSetting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      });
      if (old.maintenance !== value.maintenance)
        await tx.notification.createMany({
          data: (await tx.user.findMany({ select: { id: true } })).map(
            ({ id }) => ({
              userId: id,
              title: value.maintenance ? "صيانة" : "انتهت الصيانة",
              message: value.maintenance ? "Maintenance" : "Service disponible",
              notificationType: "MAINTENANCE",
            }),
          ),
        });
      await audit(tx, r, "SETTINGS", "SystemSetting", key);
    });
    return value;
  }
  @Post("announcement") async announce(@Req() r: Actor) {
    const { ar, fr } = z.object({ ar: str, fr: str }).parse(r.body);
    const users = await db.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    const [result] = await db.$transaction([
      db.notification.createMany({
        data: users.map(({ id }) => ({
          userId: id,
          title: ar,
          message: fr,
          notificationType: "ANNOUNCEMENT",
        })),
      }),
      audit(db, r, "ANNOUNCEMENT", "Notification"),
    ]);
    return result;
  }
}
