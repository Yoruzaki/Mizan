import { Controller, Get, Req } from "@nestjs/common";
import { Actor, db, roles, scope, local } from "../../core";
@Controller("statistics")
@roles("ADMIN", "LAWYER", "CLERK")
export class Statistics {
  @Get() async stats(@Req() r: Actor) {
    const where = scope(r),
      start = local().startOf("day"),
      today = { ...where, createdAt: { gte: start.toJSDate() } },
      hearingTomorrow = {
        ...where,
        hearingDate: {
          gte: new Date(`${start.plus({ days: 1 }).toISODate()}T00:00:00.000Z`),
          lt: new Date(`${start.plus({ days: 2 }).toISODate()}T00:00:00.000Z`),
        },
      };
    const [status, types, daily, tomorrow, departments, series, admin] =
      await Promise.all([
        db.request.groupBy({ by: ["status"], where, _count: true }),
        db.request.groupBy({ by: ["typeId"], where, _count: true }),
        db.request.groupBy({ by: ["typeId"], where: today, _count: true }),
        r.user.role === "CLERK"
          ? db.request.groupBy({ by: ["typeId"], where: hearingTomorrow, _count: true })
          : Promise.resolve([]),
        db.request.groupBy({ by: ["departmentId"], where, _count: true }),
        Promise.all(
          Array.from({ length: 7 }, async (_, i) => {
            const day = start.minus({ days: 6 - i });
            return {
              date: day.toISODate(),
              count: await db.request.count({
                where: {
                  ...where,
                  createdAt: {
                    gte: day.toJSDate(),
                    lt: day.plus({ days: 1 }).toJSDate(),
                  },
                },
              }),
            };
          }),
        ),
        r.user.role === "ADMIN"
          ? Promise.all([
              db.user.count({ where: { deletedAt: null, role: "LAWYER" } }),
              db.user.count({ where: { deletedAt: null, role: "LAWYER", isActive: true } }),
              db.user.count({ where: { deletedAt: null, role: "CLERK" } }),
              db.court.count({ where: { isActive: true } }),
              db.department.count(),
            ])
          : null,
      ]);
    return { status, types, daily, tomorrow, departments, series, admin };
  }
}
