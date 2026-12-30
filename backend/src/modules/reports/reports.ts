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
          "الطرف",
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
    const cols =
      format === "excel"
        ? keys.filter((k) => k !== "department")
        : ["case", "lawyer", "person"];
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
    const mixedTypes =
      format !== "excel" &&
      rows.some((x) => x.type.code === "REPORT") &&
      rows.some((x) => x.type.code === "PLEADING") &&
      rows.every((x) => x.type.code === "REPORT" || x.type.code === "PLEADING");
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
    } else if (format === "preview") {
      const direction = ar ? "rtl" : "ltr";
      const table = (lines: (string | number)[][]) =>
        "<table><thead><tr>" +
        header.map((h) => "<th>" + esc(h) + "</th>").join("") +
        "</tr></thead><tbody>" +
        lines
          .map(
            (row) =>
              "<tr>" +
              row.map((v) => "<td>" + esc(v) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</tbody></table>";
      const body = mixedTypes
        ? '<div class="pair">' +
          [
            ["REPORT", ar ? "طلبات التأجيل" : "Demandes de report"],
            ["PLEADING", ar ? "طلبات المرافعة" : "Demandes de plaidoirie"],
          ]
            .map(
              ([code, title], i) =>
                '<section style="grid-column:' +
                (i === 0 ? 1 : 2) +
                ';grid-row:1" dir="' +
                direction +
                '"><h3>' +
                esc(title) +
                "</h3>" +
                table(data.filter((_, n) => rows[n].type.code === code)) +
                "</section>",
            )
            .join("") +
          "</div>"
        : '<div class="flow">' + table(data) + "</div>";
      bytes = Buffer.from(
        '<!doctype html><html lang="' +
          (ar ? "ar" : "fr") +
          '" dir="' +
          direction +
          '"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; img-src data:"><title>' +
          esc(ref) +
          "</title><style>@page{size:A4 " +
          (p.landscape ? "landscape" : "portrait") +
          ";margin:12mm 10mm}*{box-sizing:border-box}body{color:#14283f;font:12px Arial,sans-serif;margin:0}main{min-height:" +
          (p.landscape ? "180" : "270") +
          "mm;display:flex;flex-direction:column}header{text-align:center;margin-bottom:5mm}h2,h3{margin:2mm 0}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #8995a2;padding:6px;overflow-wrap:anywhere}td{unicode-bidi:plaintext}th{background:#edf1f5}thead{display:table-header-group}tr{break-inside:avoid}.pair{display:grid;grid-template-columns:1fr 1fr;gap:6mm;direction:ltr}.flow{column-count:2;column-gap:6mm}footer{margin-top:auto;padding-top:8mm;text-align:end;break-inside:avoid}small{display:block;text-align:center;margin-top:6mm}img{height:40px}</style></head><body><main><header>" +
          (p.logo ? '<img src="' + esc(p.logo) + '">' : "") +
          "<h2>" +
          esc(ar ? p.orgAr : p.orgFr) +
          "</h2>" +
          esc(
            [...new Set(rows.map((x) => name(x.department.court)))].join(" / "),
          ) +
          "<h3>" +
          (ar
            ? "قائمة التأجيلات والمرافعات"
            : "Liste des reports et plaidoiries") +
          "</h3>" +
          esc(dateLabel) +
          "</header>" +
          body +
          "<footer>" +
          (p.signature ? (ar ? "الإمضاء" : "Signature") : "") +
          "<small>" +
          (ar ? "المجموع" : "Total") +
          " " +
          rows.length +
          " · " +
          esc(r.user.firstName + " " + r.user.lastName) +
          " · " +
          esc(ref) +
          "</small></footer></main></body></html>",
      );
    } else {
      const browser = await puppeteer.launch({
        executablePath: process.env.CHROME,
        headless: true,
        // Docker's pilot runtime blocks Chromium namespaces. Reports render only
        // escaped, server-generated HTML, with page JavaScript disabled below.
        args: process.env.PILOT_CONTAINER === "1" ? ["--no-sandbox"] : [],
      });
      try {
        const tab = await browser.newPage();
        await tab.setJavaScriptEnabled(false);
        const title = ar
          ? "قائمة التأجيلات والمرافعات"
          : "Liste des reports et plaidoiries";
        const courts = [
          ...new Set(rows.map((x) => name(x.department.court))),
        ].join(" / ");
        const direction = ar ? "rtl" : "ltr";
        const table = (lines: (string | number)[][]) =>
          `<table><thead><tr>${header.map((h) => "<th>" + esc(h) + "</th>").join("")}</tr></thead><tbody>${lines.map((row) => "<tr>" + row.map((x) => "<td>" + esc(x) + "</td>").join("") + "</tr>").join("")}</tbody></table>`;
        const source = mixedTypes
          ? (
              [
                ["REPORT", ar ? "طلبات التأجيل" : "Demandes de report"],
                ["PLEADING", ar ? "طلبات المرافعة" : "Demandes de plaidoirie"],
              ] as const
            )
              .map(([code, heading]) => {
                const group = data.filter((_, i) => rows[i].type.code === code);
                return `<div class="source-group" dir="${direction}"><h3>${esc(heading)} (${group.length})</h3>${table(group)}</div>`;
              })
              .join("")
          : table(data);
        await tab.setContent(`<!doctype html><html dir="${direction}" lang="${ar ? "ar" : "fr"}"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>
 body{text-align:center;color:#14283f;font:12px Arial,'Noto Sans Arabic',sans-serif}h2,h3{margin:6px}img{height:50px}table{margin:16px auto;border-collapse:collapse;width:100%}td,th{padding:7px;border:1px solid #8995a2;overflow-wrap:anywhere}th{background:#edf1f5}thead{display:table-header-group}tr{break-inside:avoid}td{unicode-bidi:plaintext}footer{text-align:end;height:75px;break-inside:avoid}</style>
 ${p.logo ? '<img src="' + p.logo + '">' : ""}<h2>${esc(ar ? p.orgAr : p.orgFr)}</h2>${esc(courts)}<h3>${title}</h3>
 ${q.by === "hearing" ? (ar ? "الجلسة" : "Audience") : ar ? "الإرسال" : "Envoi"} · <bdi>${dateLabel}</bdi> · ${ar ? "تاريخ الإصدار" : "Généré le"} ${local().toFormat("dd/MM/yyyy HH:mm")}
 ${source}${p.signature ? "<footer>" + (ar ? "الإمضاء" : "Signature") + "</footer>" : ""}</html>`);
        await tab.evaluate(
          async ({
            landscape,
            mixed,
          }: {
            landscape: boolean;
            mixed: boolean;
          }) => {
            const doc = (globalThis as any).document;
            await doc.fonts.ready;
            const groups = mixed
              ? (Array.from(doc.querySelectorAll(".source-group")) as any[])
              : [];
            const source = mixed ? groups[0] : doc.querySelector("table");
            const signature = doc.querySelector("footer");
            const heading = doc.createElement("div");
            while (doc.body.firstChild && doc.body.firstChild !== source) {
              heading.append(doc.body.firstChild);
            }
            if (mixed) groups.forEach((group) => group.remove());
            else source.remove();
            signature?.remove();
            const style = doc.createElement("style");
            style.textContent = `body{margin:0}.report-page{position:relative;break-after:page;page-break-after:always}.report-page:last-child{break-after:auto;page-break-after:auto}.report-page>footer{position:absolute;bottom:0;inset-inline:0;margin:0;height:75px}.table-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));direction:${mixed ? "ltr" : doc.documentElement.dir};gap:6mm;align-items:start;margin-top:4mm}.report-column{min-width:0;text-align:center}table{margin:0;width:100%;table-layout:fixed}`;
            doc.head.append(style);
            const height = ((landscape ? 172 : 260) * 96) / 25.4;
            doc.body.style.width = ((landscape ? 277 : 190) * 96) / 25.4 + "px";
            if (mixed) {
              const pages: { page: any; tables: any[] }[] = [];
              const newPage = () => {
                const page = doc.createElement("section");
                page.className = "report-page";
                page.style.height = height + "px";
                page.append(heading.cloneNode(true));
                const pair = doc.createElement("div");
                pair.className = "table-pair";
                page.append(pair);
                const tables = groups.map((group, i) => {
                  const column = doc.createElement("div");
                  column.className = "report-column";
                  column.style.gridColumn = i === 0 ? "1" : "2";
                  column.style.gridRow = "1";
                  column.style.direction = doc.documentElement.dir;
                  column.append(group.querySelector("h3").cloneNode(true));
                  const original = group.querySelector("table");
                  const table = original.cloneNode(false);
                  table.append(original.tHead.cloneNode(true));
                  table.append(doc.createElement("tbody"));
                  column.append(table);
                  pair.append(column);
                  return table;
                });
                doc.body.append(page);
                pages.push({ page, tables });
              };
              const at = (index: number) => {
                while (pages.length <= index) newPage();
                return pages[index];
              };
              groups.forEach((group, side) => {
                const pending = Array.from(
                  group.querySelector("table").tBodies[0].rows,
                ) as any[];
                let pageIndex = 0;
                for (const row of pending) {
                  let target = at(pageIndex);
                  let body = target.tables[side].tBodies[0];
                  body.append(row);
                  const bottom =
                    target.page.getBoundingClientRect().top +
                    height -
                    (signature ? 85 : 1);
                  if (
                    target.tables[side].getBoundingClientRect().bottom >
                      bottom &&
                    body.rows.length > 1
                  ) {
                    row.remove();
                    target = at(++pageIndex);
                    body = target.tables[side].tBodies[0];
                    body.append(row);
                  }
                }
              });
              if (signature) pages[pages.length - 1].page.append(signature);
              return;
            }
            const pending = Array.from(source.tBodies[0].rows) as any[];
            let page: any,
              pair: any,
              table: any,
              column = 0;
            const newTable = () => {
              table = source.cloneNode(false);
              table.append(source.tHead.cloneNode(true));
              table.append(doc.createElement("tbody"));
              pair.append(table);
            };
            const newPage = () => {
              page = doc.createElement("section");
              page.className = "report-page";
              page.style.height = height + "px";
              page.append(heading.cloneNode(true));
              pair = doc.createElement("div");
              pair.className = "table-pair";
              page.append(pair);
              doc.body.append(page);
              column = 0;
              newTable();
            };
            newPage();
            for (const row of pending) {
              table.tBodies[0].append(row);
              const bottom =
                page.getBoundingClientRect().top +
                height -
                (signature ? 85 : 1);
              if (
                table.getBoundingClientRect().bottom > bottom &&
                table.tBodies[0].rows.length > 1
              ) {
                row.remove();
                if (column === 0) {
                  column = 1;
                  newTable();
                } else newPage();
                table.tBodies[0].append(row);
              }
            }
            if (signature) page.append(signature);
          },
          { landscape: p.landscape, mixed: mixedTypes },
        );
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
    res
      .attachment(
        ref +
          (format === "excel"
            ? ".xlsx"
            : format === "preview"
              ? ".html"
              : ".pdf"),
      )
      .send(bytes);
  }
}
