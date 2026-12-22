import { Controller, Get, Post, Req, Res, Param } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Response } from "express";
import { Workbook } from "exceljs";
import puppeteer from "puppeteer";
import { z } from "zod";
import { randomUUID } from "crypto";
import {
  Actor,
  db,
  roles,
  audit,
  scope,
  page,
  settings,
  fail,
  local,
  clean,
  lang,
} from "../../core";
import { where, filters, include } from "../requests/requests";
const esc = (s: unknown) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
@Controller("reports")
@roles("ADMIN", "CLERK")
export class Reports {
  @Get() list(@Req() r: Actor) {
    return db.reportBatch.findMany({
      where:
        r.user.role === "ADMIN"
          ? {}
          : {
              generatedById: r.user.id,
              reportBatchRequestreportBatch: { every: { request: scope(r) } },
            },
      ...page(r.query),
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, reportReference: true, _count: true },
    });
  }
  @Post(":format")
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  async run(
    @Req() r: Actor,
    @Param("format") fmt: string,
    @Res() res: Response,
  ) {
    const format = z.enum(["pdf", "excel", "preview"]).parse(fmt),
      q = filters.parse(r.body),
      p = await settings(),
      ar = lang.parse(r.body.lang) === "ar";
    const rows = await db.request.findMany({
      where: where(r, q),
      include: {
        ...include,
        requestHistoryrequest: {
          where: { remark: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      take: 5001,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (
      !rows.length ||
      rows.length > 5000 ||
      (q.ids && rows.length !== q.ids.length)
    )
      fail();
    const ref = "RPT-" + randomUUID().slice(0, 13).toUpperCase(),
      name = (v: { nameAr: string; nameFr: string }) =>
        ar ? v.nameAr : v.nameFr;
    const titles = ar
      ? [
          "رقم",
          "المرجع",
          "رقم القضية",
          "المحامي",
          "المعني",
          "الطلب",
          "الجلسة",
          "الملاحظات",
          "المحكمة",
          "القسم",
        ]
      : [
          "N°",
          "Référence",
          "Affaire",
          "Avocat",
          "Personne",
          "Demande",
          "Audience",
          "Observations",
          "Tribunal",
          "Section",
        ];
    const keys = [
      "number",
      "reference",
      "case",
      "lawyer",
      "person",
      "type",
      "hearing",
      "remark",
      "court",
      "department",
    ];
    const cols = format === "excel" ? keys : [...new Set(p.columns)];
    if (
      new Set(rows.map((x) => x.department.courtId)).size > 1 &&
      !cols.includes("court")
    )
      cols.push("court");
    if (
      new Set(rows.map((x) => x.departmentId)).size > 1 &&
      !cols.includes("department")
    )
      cols.push("department");
    const dateLabel =
      q.from || q.to
        ? [q.from || "…", q.to || "…"].join(" — ")
        : ar
          ? "كل التواريخ"
          : "Toutes dates";
    const header = cols.map((k) => titles[keys.indexOf(k)]);
    const data = rows.map((x, i) => {
      const values = [
        i + 1,
        x.referenceNumber,
        x.caseNumber,
        x.lawyerNameSnapshot,
        x.concernedPersonName,
        name(x.type),
        x.hearingDate?.toISOString().slice(0, 10) || "",
        x.requestHistoryrequest[0]?.remark || "",
        name(x.department.court),
        name(x.department),
      ];
      return cols.map((k) => values[keys.indexOf(k)]);
    });
    let bytes: Buffer;
    if (format === "excel") {
      const book = new Workbook(),
        sheet = book.addWorksheet("Demandes", { views: [{ rightToLeft: ar }] });
      sheet.addRow([
        ...header,
        ar ? "الإرسال" : "Envoi",
        ar ? "الحالة" : "Statut",
      ]);
      data.forEach((row, i) =>
        sheet.addRow([
          ...row,
          rows[i].createdAt.toLocaleString("fr-FR", {
            timeZone: "Africa/Algiers",
          }),
          rows[i].status,
        ]),
      );
      sheet.columns.forEach((c) => (c.width = 23));
      bytes = Buffer.from(await book.xlsx.writeBuffer());
    } else {
      const browser = await puppeteer.launch({
        executablePath: process.env.CHROME,
        headless: true,
      });
      try {
        const tab = await browser.newPage();
        await tab.setJavaScriptEnabled(false);
        const title = ar
          ? "قائمة الطلبات الإدارية"
          : "Liste des demandes administratives";
        const courts = [
          ...new Set(
            rows.map(
              (x) => name(x.department.court) + " · " + name(x.department),
            ),
          ),
        ].join(" / ");
        const direction = ar ? "rtl" : "ltr";
        await tab.setContent(`<!doctype html><html dir="${direction}" lang="${ar ? "ar" : "fr"}"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>
 body{text-align:center;color:#14283f;font:12px Arial,'Noto Sans Arabic',sans-serif}h2,h3{margin:6px}img{height:50px}table{margin:16px auto;border-collapse:collapse;width:100%}td,th{padding:7px;border:1px solid #8995a2;overflow-wrap:anywhere}th{background:#edf1f5}thead{display:table-header-group}tr{break-inside:avoid}td{unicode-bidi:plaintext}footer{text-align:end;height:75px;break-inside:avoid}</style>
 ${p.logo ? '<img src="' + p.logo + '">' : ""}<h2>${esc(ar ? p.orgAr : p.orgFr)}</h2>${esc(courts)}<h3>${title}</h3>
 ${q.by === "hearing" ? (ar ? "الجلسة" : "Audience") : ar ? "الإرسال" : "Envoi"} · <bdi>${dateLabel}</bdi> · ${ar ? "تاريخ الإصدار" : "Généré le"} ${local().toFormat("dd/MM/yyyy HH:mm")}
 <table><thead><tr>${header.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${data.map((row) => "<tr>" + row.map((x) => "<td>" + esc(x) + "</td>").join("") + "</tr>").join("")}</tbody></table>${p.signature ? "<footer>" + (ar ? "الإمضاء" : "Signature") + "</footer>" : ""}</html>`);
        bytes = Buffer.from(
          await tab.pdf({
            format: "A4",
            landscape: p.landscape,
            printBackground: true,
            margin: {
              top: "12mm",
              bottom: "20mm",
              left: "10mm",
              right: "10mm",
            },
            displayHeaderFooter: true,
            headerTemplate: "<span></span>",
            footerTemplate: `<div dir="${direction}" style="font:10px sans-serif;width:100%;text-align:center">${ar ? "المجموع" : "Total"} ${rows.length} · ${esc(r.user.firstName + " " + r.user.lastName)} · ${ref} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
          }),
        );
      } finally {
        await browser.close();
      }
    }
    const ids = rows.map((x) => x.id);
    await db.$transaction(async (tx) => {
      if (
        (await tx.request.count({
          where: { ...scope(r), id: { in: ids } },
        })) !== ids.length
      )
        fail(403);
      const batch = await tx.reportBatch.create({
        data: {
          reportReference: ref,
          generatedById: r.user.id,
          departmentId: q.departmentId,
          filterParameters: clean({
            ...q,
            q: undefined,
            ids: undefined,
            format,
          }),
        },
      });
      await tx.reportBatchRequest.createMany({
        data: ids.map((requestId) => ({ requestId, reportBatchId: batch.id })),
      });
      await audit(
        tx,
        r,
        "REPORT_" + format.toUpperCase(),
        "ReportBatch",
        batch.id,
        { count: rows.length },
      );
    });
    res.attachment(ref + (format === "excel" ? ".xlsx" : ".pdf")).send(bytes);
  }
}
