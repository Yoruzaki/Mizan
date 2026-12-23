import { Controller, Req, Get, Post, Patch, Param } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id, str, roles, audit, fail } from "../../core";
const schema = z.object({
  code: str,
  nameAr: str,
  nameFr: str,
  isActive: z.boolean().default(true),
  configuration: z
    .object({
      reason: z.boolean().optional(),
      requireReason: z.boolean().optional(),
      requireNotes: z.boolean().optional(),
      requireHearing: z.boolean().optional(),
    })
    .default({}),
});
@Controller("request-types")
export class RequestTypes {
  @roles("ADMIN", "CLERK", "LAWYER") @Get() list(@Req() r: Actor) {
    const assigned = {
      clerkAssignmentdepartment: { some: { clerkId: r.user.id } },
    };
    return db.requestType.findMany({
      where:
        r.user.role === "ADMIN"
          ? {}
          : r.user.role === "CLERK"
            ? { departmentRequestTypetype: { some: { department: assigned } } }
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
        ? await tx.requestType.update({ where: { id: key }, data })
        : await tx.requestType.create({ data });

      if (!key) {
        const departments = await tx.department.findMany({where: {code: {startsWith: "GENERAL-"}}, select: {id: true}});
        await tx.departmentRequestType.createMany({
          data: departments.map(d => ({departmentId: d.id, typeId: row.id})),
          skipDuplicates: true,
        });
      }
      await audit(tx, r, key ? "UPDATE" : "CREATE", "RequestType", row.id, {
        active: data.isActive,
      });
      return row;
    });
  }
}
