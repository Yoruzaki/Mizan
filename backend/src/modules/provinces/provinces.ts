import { Controller, Get, Req } from "@nestjs/common";
import { Actor, db, roles, provinceCode } from "../../core";

@Controller("provinces")
export class Provinces {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    return db.province.findMany({
      where: {
        code: provinceCode,
        ...(r.user.role === "CLERK" && {
          courtprovince: { some: { departmentcourt: { some: {
            clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
          } } } },
        }),
      },
    });
  }
}
