import { Controller, Req, Get, Patch, Post } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, roles, policy, audit, settings, str } from "../../core";
@Controller("settings")
export class Settings {
  @roles("PUBLIC") @Get("android-release") async androidRelease() {
    const row = await db.systemSetting.findUnique({where: {key: "androidRelease"}});
    return row?.value ?? { enabled: false };
  }
  @Patch("android-release") async publishAndroid(@Req() r: Actor) {
    const value = z.object({
      enabled: z.boolean(),
      build: z.number().int().positive().max(2100000000),
      version: z.string().regex(/^\d+\.\d+\.\d+$/),
      url: z.url({protocol: /^https$/}).max(1000).refine(value => {
        const url = new URL(value);
        return !url.username && !url.password;
      }),
      notesAr: z.string().max(1500).default(""),
      notesFr: z.string().max(1500).default(""),
    }).strict().parse(r.body);
    await db.$transaction(async tx => {
      await tx.systemSetting.upsert({where: {key: "androidRelease"}, create: {key: "androidRelease", value}, update: {value}});
      await audit(tx, r, "ANDROID_RELEASE", "SystemSetting", "androidRelease", {build: value.build, enabled: value.enabled});
    });
    return value;
  }
  @roles("ADMIN", "CLERK", "LAWYER") @Get() async read() {
    return settings();
  }
  @Patch() async write(@Req() r: Actor) {
    const value = policy.parse(r.body),
      key = "policy";
    await db.$transaction(async (tx) => {
      const old = await settings(tx);
      value.defaultProvince = old.defaultProvince;
      await tx.systemSetting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      });
      if (old.maintenance !== value.maintenance)
        await tx.notification.createMany({
          data: (await tx.user.findMany({ where: {deletedAt: null}, select: { id: true } })).map(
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
      where: { isActive: true, deletedAt: null },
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
