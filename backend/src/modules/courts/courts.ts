import { Controller, Req, Get, Post, Patch, Param } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id, str, roles, audit, fail, khenchelaId, provinceCode, createCourtIntake } from "../../core";
const schema = z.object({
  code: str,
  nameAr: str,
  nameFr: str,
  isActive: z.boolean().default(true),
  provinceId: id.optional(),
  address: str.nullish(),
});
@Controller("courts")
export class Courts {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    const assigned = {
      clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
    };
    return db.court.findMany({
      where: {
        province: {code: provinceCode, isActive: true},
        ...(r.user.role === "CLERK" && {departmentcourt: {some: assigned}}),
        ...(r.user.role === "LAWYER" && {isActive: true}),
      },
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
    const input = schema.parse(r.body);
    return db.$transaction(async (tx) => {
      const provinceId = await khenchelaId(tx);
      if (input.provinceId && input.provinceId !== provinceId) fail(400);
      const data = {...input, provinceId};
      const row = key
        ? await tx.court.update({ where: { id: key, provinceId }, data })
        : await tx.court.create({ data });

      if (!key) await createCourtIntake(tx, row.id);
      await audit(tx, r, key ? "UPDATE" : "CREATE", "Court", row.id, {
        active: data.isActive,
      });
      return row;
    });
  }
}
