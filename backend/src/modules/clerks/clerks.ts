import { Controller, Get, Req, Param, Post } from "@nestjs/common";
import { z } from "zod";
import { Actor, db, id } from "../../core";
import { assign, listUsers } from "../users/users";
@Controller("clerks")
export class Clerks {
  @Get() list(@Req() r: Actor) {
    return listUsers(r, "CLERK");
  }
  @Post(":id/assignments") async change(
    @Req() r: Actor,
    @Param("id") key: string,
  ) {
    await db.$transaction((tx) =>
      assign(
        tx,
        r,
        id.parse(key),
        z.array(id).max(200).parse(r.body.departmentIds),
      ),
    );
    return { ok: true };
  }
}
