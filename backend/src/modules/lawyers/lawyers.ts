import { Controller, Get, Req, Res } from "@nestjs/common";
import { Response } from "express";
import { Workbook } from "exceljs";
import { listUsers, userWhere } from "../users/users";
import { Actor, audit, db, safe } from "../../core";
@Controller("lawyers")
export class Lawyers {
  @Get() list(@Req() r: Actor) {
    return listUsers(r, "LAWYER");
  }
  @Get("excel") async excel(@Req() r: Actor, @Res() res: Response) {
    const rows = await db.user.findMany({
      where: { ...userWhere(r), role: "LAWYER" },
      select: safe,
    });
    const book = new Workbook(),
      sheet = book.addWorksheet("Avocats");
    sheet.addRow([
      "registration_number",
      "first_name_ar",
      "last_name_ar",
      "first_name_fr",
      "last_name_fr",
      "phone",
      "email",
      "username",
    ]);
    rows.forEach((u) =>
      sheet.addRow([
        u.profile?.registrationNumber,
        u.firstName,
        u.lastName,
        u.profile?.firstNameFr,
        u.profile?.lastNameFr,
        u.phone,
        u.email,
        u.username,
      ]),
    );
    await audit(db, r, "EXPORT", "User", undefined, { total: rows.length });
    res
      .attachment("avocats.xlsx")
      .send(Buffer.from(await book.xlsx.writeBuffer()));
  }
}
