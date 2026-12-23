import { Controller, Req, Get, Post, Patch, Param } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id, str, roles, audit, fail, provinceCode } from "../../core";
const schema = z.object({
  code: str,
  nameAr: str,
  nameFr: str,
  isActive: z.boolean().default(true),
  courtId: id,
  deadline: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullish(),
  hearingRequired: z.boolean().default(false),
  typeIds: z.array(id).default([]),
});
@Controller("departments")
export class Departments {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    const assigned = {
      clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
    };
    return db.department.findMany({
      where: {
        court: {province: {code: provinceCode}, ...(r.user.role === "LAWYER" && {isActive: true})},
        ...(r.user.role === "CLERK" && assigned),
        ...(r.user.role === "LAWYER" && {isActive: true}),
      },
      orderBy: { code: "asc" },
      include: {
        departmentRequestTypedepartment: { where: { isActive: true } },
      },
    });
  }
  @Post() create(@Req() r: Actor) {
    return this.save(r);
  }
  @Patch(":id") update(@Req() r: Actor, @Param("id") key: string) {
    return this.save(r, id.parse(key));
  }
  save(r: Actor, key?: string) {
    const { typeIds, ...data } = schema.parse(r.body);
    return db.$transaction(async (tx) => {
      await tx.court.findFirstOrThrow({where: {id: data.courtId, province: {code: provinceCode}}});
      if (key) {
        const old = await tx.department.findUniqueOrThrow({
          where: { id: key },
        });
        if (
          old.courtId !== data.courtId &&
          (await tx.request.count({ where: { departmentId: key } }))
        )
          fail(409);
      }
      const row = key
        ? await tx.department.update({ where: { id: key }, data })
        : await tx.department.create({ data });
      await tx.departmentRequestType.updateMany({
        where: { departmentId: row.id },
        data: { isActive: false },
      });
      for (const typeId of typeIds) {
        const pair = { departmentId: row.id, typeId };
        await tx.departmentRequestType.upsert({
          where: { departmentId_typeId: pair },
          create: pair,
          update: { isActive: true },
        });
      }
      await audit(tx, r, key ? "UPDATE" : "CREATE", "Department", row.id, {
        active: data.isActive,
      });
      return row;
    });
  }
}
