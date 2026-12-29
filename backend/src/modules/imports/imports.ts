import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { Workbook } from "exceljs";
import { parse } from "csv-parse/sync";
import { fromBuffer, Entry } from "yauzl";
import { z } from "zod";
import {
  Actor,
  db,
  fail,
  str,
  temporaryPassword,
  password,
  audit,
  page,
  clean,
  hash,
} from "../../core";
import { person, Person, save } from "../users/users";
const fields = [
  "registration_number",
  "first_name_ar",
  "last_name_ar",
  "first_name_fr",
  "last_name_fr",
  "phone",
  "email",
  "username",
];
async function read(file: Express.Multer.File) {
  if (!file || !file.buffer.length) fail();
  if (/\.csv$/i.test(file.originalname))
    return parse(
      new TextDecoder("utf-8", { fatal: true }).decode(file.buffer),
      { bom: true, skip_empty_lines: true, trim: true, relax_column_count: true, max_record_size: 5000 },
    ) as string[][];
  if (!/\.xlsx$/i.test(file.originalname)) fail();
  await new Promise<void>((resolve, reject) =>
    fromBuffer(file.buffer, { lazyEntries: true }, (err, zip) => {
      if (err || zip.entryCount > 300) return reject();
      let size = 0;
      zip
        .on("error", reject)
        .on("end", resolve)
        .on("entry", (e: Entry) => {
          size += e.uncompressedSize;
          if (
            size > 12000000 ||
            /vbaProject|externalLinks|\.bin$/i.test(e.fileName)
          ) {
            zip.close();
            reject();
          } else zip.readEntry();
        });
      zip.readEntry();
    }),
  );
  const book = new Workbook();
  await book.xlsx.load(file.buffer as never);
  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount > 1001 || sheet.columnCount > 40) fail();
  const rows: string[][] = [];
  sheet.eachRow((row) =>
    rows.push(
      Array.from({ length: sheet.columnCount }, (_, i) => {
        const c = row.getCell(i + 1);
        if (c.formula || c.hyperlink) fail();
        return c.text.trim();
      }),
    ),
  );
  return rows;
}
@Controller("lawyers/import")
export class Imports {
  @Get() async list(@Req() r: Actor) {
    return db.importBatch.findMany({
      ...page(r.query),
      orderBy: { createdAt: "desc" },
    });
  }
  @Get("template") async template(@Req() r: Actor, @Res() res: Response) {
    if (r.query.format === "csv")
      return res
        .attachment("import.csv")
        .send("\ufeff" + fields.join(",") + "\n");
    const w = new Workbook();
    const sheet = w.addWorksheet("Avocats", { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = fields.map(key => ({header: key, key, width: 25, style: {numFmt: "@"}}));
    const header = sheet.getRow(1);
    header.height = 30;
    header.eachCell(cell => {
      cell.font = {bold: true, color: {argb: "FFFFFFFF"}};
      cell.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF14283F"}};
      cell.alignment = {vertical: "middle", horizontal: "center"};
    });
    const guide = w.addWorksheet("Guide");
    guide.getColumn(1).width = 90;
    for (const text of [
      "أدخل محامياً واحداً في كل سطر في ورقة Avocats واترك عناوين الأعمدة كما هي.",
      "Une ligne par avocat dans Avocats. Conservez les en-têtes.",
      "Champs obligatoires / الحقول المطلوبة",
      "registration_number · first_name_ar · last_name_ar · username",
      "Le matricule et l’identifiant doivent être uniques. / رقم التسجيل واسم المستخدم فريدان.",
    ]) guide.addRow([text]);
    res.attachment("import.xlsx").send(Buffer.from(await w.xlsx.writeBuffer()));
  }
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2097152, files: 1, fields: 5 },
    }),
  )
  async run(@Req() r: Actor, @UploadedFile() file: Express.Multer.File) {
    const [columns, ...rows] = await read(file).catch(() => fail());
    if (
      !rows.length ||
      rows.length > 1000 ||
      columns.length > 40 ||
      new Set(columns).size !== columns.length ||
      columns.some((x) => !x)
    )
      fail();
    let mapping: Record<string, string>;
    try {
      mapping = z.record(str, str).parse(JSON.parse(r.body.mapping || "{}"));
    } catch {
      fail();
    }
    const used = new Set(
      (
        await db.user.findMany({
          select: {
            username: true,
            profile: { select: { registrationNumber: true } },
          },
        })
      ).flatMap((x) => [x.username, x.profile?.registrationNumber]),
    );
    const seen = new Set<string>(),
      valid: { row: number; data: Person }[] = [];
    const preview = rows.map((cells, i) => {
      const [
        registrationNumber,
        firstName,
        lastName,
        fr,
        lr,
        phone,
        email,
        username,
      ] = fields.map((f) => cells[columns.indexOf(mapping[f] || f)]?.trim());
      const v = person.safeParse({
        registrationNumber: registrationNumber || "",
        firstName,
        lastName,
        firstNameFr: fr || null,
        lastNameFr: lr || null,
        phone: phone || null,
        email: email || null,
        username,
      });
      const row = i + 2,
        keys = [username?.toLowerCase(), registrationNumber?.toLowerCase()];
      const status =
        !v.success || cells.length > columns.length
          ? "invalid"
          : keys.some((k) => used.has(k))
            ? "existing"
            : keys.some((k) => seen.has(k))
              ? "duplicate"
              : "valid";
      if (v.success && status === "valid") {
        valid.push({ row, data: v.data });
        keys.forEach((k) => seen.add(k));
      }
      return {
        row,
        username,
        registrationNumber,
        firstName,
        lastName,
        status,
        errors: v.error?.issues.map((x) => x.path.join(".")),
      };
    });
    const digest = hash(
      hash(file.buffer.toString("base64")) +
        JSON.stringify({ mapping, preview }),
    );
    if (!r.body.confirm) return { columns, fields, preview, digest };
    if (
      r.body.confirm !== digest ||
      !valid.length ||
      (r.body.policy !== "skip" && valid.length !== rows.length)
    )
      fail(409);
    const credentials: {
      row: number;
      data: Person;
      temporary: string;
      digest: string;
    }[] = [];
    for (const item of valid) {
      const temporary = temporaryPassword();
      credentials.push({
        ...item,
        temporary,
        digest: await password(temporary),
      });
    }
    return db.$transaction(
      async (tx) => {
        for (const item of credentials)
          await save(tx, r, item.data, "LAWYER", undefined, item.digest);
        const batch = await tx.importBatch.create({
          data: {
            originalFilename: file.originalname.slice(0, 200),
            importedById: r.user.id,
            totalRecords: rows.length,
            successfulRecords: valid.length,
            failedRecords: rows.length - valid.length,
            report: clean({
              rows: preview.map(({ row, status, errors }) => ({
                row,
                status,
                errors,
              })),
            }),
          },
        });
        await audit(tx, r, "IMPORT", "ImportBatch", batch.id, {
          count: valid.length,
        });
        return {
          batch,
          credentials: credentials.map(({ data, temporary }) => ({
            username: data.username,
            temporary,
            firstName: data.firstName,
            lastName: data.lastName,
            registrationNumber: data.registrationNumber,
          })),
        };
      },
      { timeout: 90000, isolationLevel: "Serializable" },
    );
  }
}
