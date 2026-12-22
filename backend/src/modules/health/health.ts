import { Controller, Get } from "@nestjs/common";
import { db, roles, settings } from "../../core";
@Controller("health")
@roles("PUBLIC")
export class Health {
  @Get() async check() {
    const { maintenance, support } = await settings();
    return { ok: true, maintenance, support };
  }
}
