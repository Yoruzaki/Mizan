import { Controller, Req, Get, Post, Patch, Param } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id, str, roles, audit, fail } from "../../core";
const schema = z.object({
  code: str,
  nameAr: str,
  nameFr: str,
  isActive: z.boolean().default(true),
});
@Controller("provinces")
export class Provinces {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    const assigned = {
      clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
    };
    return db.province.findMany({
      where:
        r.user.role === "ADMIN"
          ? {}
          : r.user.role === "CLERK"
            ? {
                courtprovince: {
                  some: { departmentcourt: { some: assigned } },
                },
              }
            : { isActive: true },
      orderBy: { code: "asc" },
    });
  }
  @Post() create(@Req() r: Actor) {
    return this.save(r);
  }
  @Patch(":id") update(@Req() r: Actor, @Param("id") key: string) {
    return this.save(r, id.parse(key));
  }
  save(r: Actor, key?: string) {
    const data = schema.parse(r.body);
    return db.$transaction(async (tx) => {
      const row = key
        ? await tx.province.update({ where: { id: key }, data })
        : await tx.province.create({ data });

      await audit(tx, r, key ? "UPDATE" : "CREATE", "Province", row.id, {
        active: data.isActive,
      });
      return row;
    });
  }
}
