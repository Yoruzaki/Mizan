import { Controller, Req, Get, Post, Patch, Param } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id, str, roles, audit, fail } from "../../core";
const schema = z.object({
  code: str,
  nameAr: str,
  nameFr: str,
  isActive: z.boolean().default(true),
  provinceId: id,
  address: str.nullish(),
});
@Controller("courts")
export class Courts {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    const assigned = {
      clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
    };
    return db.court.findMany({
      where:
        r.user.role === "ADMIN"
          ? {}
          : r.user.role === "CLERK"
            ? { departmentcourt: { some: assigned } }
            : { isActive: true, province: { isActive: true } },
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
      if (key) {
        const old = await tx.court.findUniqueOrThrow({ where: { id: key } });
        if (
          old.provinceId !== data.provinceId &&
          (await tx.request.count({ where: { department: { courtId: key } } }))
        )
          fail(409);
      }
      const row = key
        ? await tx.court.update({ where: { id: key }, data })
        : await tx.court.create({ data });

      await audit(tx, r, key ? "UPDATE" : "CREATE", "Court", row.id, {
        active: data.isActive,
      });
      return row;
    });
  }
}
