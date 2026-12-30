const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("crypto"),
  { TOTP } = require("otpauth"),
  { DateTime } = require("luxon");
const { client, start, accounts } = require("./client.cjs");
test("administration, isolation, processing, import and audit", async (t) => {
  await start(t);
  const admin = client(),
    law = client(),
    other = client(),
    clerk = client(),
    blocked = client(),
    suffix = randomUUID().slice(0, 8);
  async function login(c, a, mobile = false) {
    const user = (
      await c.post("auth/login", {
        username: a.username,
        password: a.temporary,
        otp: a.otp ? new TOTP({ secret: a.otp }).generate() : undefined,
        mobile,
      })
    ).user;
    if (user.mustChangePassword)
      await c.post("auth/change-password", {
        next: a.otp
          ? randomUUID()
          : randomUUID().replaceAll("-", "").slice(0, 8),
      });
  }
  await login(admin, accounts[0]);
  const mixedPdf = await admin.post("reports/pdf", { lang: "ar" });
  assert.equal(mixedPdf.subarray(0, 4).toString(), "%PDF");
  const mixedPreview = (await admin.post("reports/preview", { lang: "ar" })).toString();
  assert.ok(mixedPreview.includes("قائمة التأجيلات والمرافعات"));
  assert.ok(mixedPreview.includes('grid-column:1;grid-row:1'));
  if (process.env.MIZAN_PDF_INSPECT)
    require("fs").writeFileSync(process.env.MIZAN_PDF_INSPECT, mixedPdf);
  assert.deepEqual(await client().get("settings/android-release"), {
    enabled: false,
  });
  const release = {
    enabled: true,
    build: 3,
    version: "1.2.0",
    url: "https://example.invalid/app.apk",
    notesAr: "تحديث",
    notesFr: "Mise à jour",
  };
  await client().patch("settings/android-release", release, 401);
  await admin.patch(
    "settings/android-release",
    { ...release, url: "http://example.invalid/app.apk" },
    400,
  );
  await admin.patch("settings/android-release", { ...release, build: 0 }, 400);
  await admin.patch("settings/android-release", release);
  assert.deepEqual(await client().get("settings/android-release"), release);
  await admin.patch("settings/android-release", { ...release, enabled: false });

  const create = async (role, i, departmentIds = []) => {
    const username = "test" + suffix + i;
    const created = {
      username,
      ...(await admin.post("users", {
        username,
        role,
        firstName: "اختبار",
        lastName: "Spécimen",
        registrationNumber: "r" + username,
        departmentIds,
      })),
    };
    assert.match(created.temporary, role === "ADMIN" ? /^.{24}$/ : /^\d{8}$/);
    return created;
  };
  const a = await create("LAWYER", 1);
  const provinceId = (await admin.get("provinces"))[0].id;
  const org = { nameAr: "اختبار", nameFr: "Essai", code: suffix };
  const court = await admin.post("courts", org);
  const courtId = court.id;
  assert.equal(court.provinceId, provinceId);
  const general = (await admin.get("departments")).find(
    (d) => d.courtId === courtId && d.code === "GENERAL-" + courtId,
  );
  assert.ok(general);
  assert.ok(general.departmentRequestTypedepartment.length >= 2);
  assert.equal((await admin.get("settings")).defaultProvince, provinceId);
  assert.equal(
    (await admin.get("users?q=" + a.username)).items[0].profile.provinceId,
    provinceId,
  );
  await admin.post("courts", { ...org, provinceId: randomUUID() }, 400);
  const typeId = (await admin.get("request-types")).find(
    (x) => x.code === "REPORT",
  ).id;
  const departments = await Promise.all(
    [0, 1].map((i) =>
      admin.post("departments", {
        ...org,
        code: suffix + i,
        courtId,
        typeIds: [typeId],
      }),
    ),
  );
  const [d1, d2] = departments.map((d) => d.id);
  const secondCourt = await admin.post("courts", {
    ...org,
    code: suffix + "b",
    provinceId,
  });
  const outside = await admin.post("departments", {
    ...org,
    code: suffix + "out",
    courtId: secondCourt.id,
    typeIds: [typeId],
  });
  const staff = await create("CLERK", 2, [d1]);
  await login(clerk, staff);
  await clerk.patch("settings/android-release", release, 403);
  await login(blocked, await create("CLERK", 3, [d2]));
  await login(law, a, true);
  const pendingBranch = (await admin.get("courts")).find(
    (court) => court.code === "C6",
  );
  assert.equal(pendingBranch?.nameAr, "فرع بابار");
  assert.equal(pendingBranch.isActive, false);
  assert.ok(
    !(await law.get("courts")).some((court) => court.id === pendingBranch.id),
  );
  await login(other, await create("LAWYER", 4), true);
  const generalClerk = client();
  await login(generalClerk, await create("CLERK", 5, [d1, d2, general.id]));
  const payload = {
    departmentId: d1,
    typeId,
    caseNumber: "0001/26",
    concernedPersonName: "Fictif",
    hearingDate: (await law.get("requests/intake-status")).targetDate,
  };
  await law.submit({ ...payload, hearingDate: "2000-01-01" }, randomUUID(), 400);
  await law.submit({ ...payload, hearingDate: DateTime.now().setZone("Africa/Algiers").toISODate() }, randomUUID(), 400);
  const futureDate = new Date(Date.parse(payload.hearingDate + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  const futureRequest = await law.submit({ ...payload, caseNumber: "future-0001", hearingDate: futureDate }, randomUUID());
  assert.equal(futureRequest.caseNumber, "future-0001");
  const idempotency = randomUUID();
  const generalRequest = await law.submit(
    { ...payload, departmentId: general.id, caseNumber: "GENERAL-0001" },
    randomUUID(),
  );
  assert.equal(
    (await generalClerk.get("requests/" + generalRequest.id)).id,
    generalRequest.id,
  );
  await blocked.post("requests/bulk-acknowledge", { ids: [generalRequest.id] }, 404);
  await blocked.post("requests/intake-close", { courtId: secondCourt.id }, 403);
  assert.equal((await generalClerk.post("requests/bulk-acknowledge", { ids: [generalRequest.id] })).received, 1);
  assert.equal((await law.get("requests/" + generalRequest.id)).status, "RECEIVED");
  await clerk.get("requests/" + generalRequest.id, 404);
  const item = await law.submit(payload, idempotency),
    path = "requests/" + item.id;
  assert.equal((await law.submit(payload, idempotency)).id, item.id);
  await law.submit(payload, randomUUID(), 409);
  await law.submit({ ...payload, lawyerId: a.id }, randomUUID(), 400);
  await law.submit({ ...payload, caseNumber: "other" }, idempotency, 409);
  const outsideRequest = await law.submit(
    { ...payload, departmentId: outside.id },
    randomUUID(),
  );
  const outsidePath = "requests/" + outsideRequest.id;
  assert.deepEqual(
    (await clerk.get("courts")).map((c) => c.id),
    [courtId],
  );
  assert.deepEqual(
    (await clerk.get("departments")).map((d) => d.id),
    [d1],
  );
  assert.equal(
    (await clerk.get("requests?courtId=" + secondCourt.id)).total,
    0,
  );
  assert.equal(
    (await clerk.get("requests?q=" + outsideRequest.referenceNumber)).total,
    0,
  );
  assert.deepEqual(
    (await clerk.get("statistics")).departments.map((d) => d.departmentId),
    [d1],
  );
  const tomorrowRequests = await clerk.get(
    `requests?by=hearing&from=${payload.hearingDate}&to=${payload.hearingDate}`,
  );
  assert.ok(tomorrowRequests.items.some((request) => request.id === item.id));
  assert.ok(!tomorrowRequests.items.some((request) => request.id === futureRequest.id));
  assert.equal(
    (await clerk.get("statistics")).tomorrow.reduce((total, group) => total + group._count, 0),
    tomorrowRequests.total,
  );
  await clerk.get(outsidePath, 404);
  await clerk.get(outsidePath + "/history", 404);
  await clerk.post(
    "reports/excel",
    { lang: "fr", ids: [item.id, outsideRequest.id] },
    400,
  );
  await blocked.post(path + "/acknowledge", { version: 1 }, 404);
  await clerk.get("users", 403);
  await other.get("audit-logs", 403);
  await clerk.get("lawyers/excel", 403);
  const guest = {
    ...payload,
    caseNumber: "0020/26",
    lawyer: {
      kind: "external",
      fullName: "محام تجريبي",
      country: "Tunisie",
      bar: "Barreau fictif",
    },
  };
  const token = randomUUID();
  await blocked.submit(guest, token, 403);
  await law.submit(guest, token, 400);
  await clerk.submit({ ...guest, lawyerId: a.id }, token, 400);
  const guestRequest = await clerk.submit(guest, token);
  assert.equal(guestRequest.lawyerId, null);
  assert.equal(guestRequest.submittedById, staff.id);
  assert.equal(guestRequest.externalCountry, "Tunisie");
  assert.equal((await clerk.submit(guest, token)).id, guestRequest.id);
  await clerk.submit(guest, randomUUID(), 409);
  const guestPath = "requests/" + guestRequest.id;
  await law.get(guestPath, 404);
  await blocked.get(guestPath, 404);
  assert.equal((await admin.get(guestPath + "/history"))[0].actorId, staff.id);
  await clerk.post(guestPath + "/acknowledge", { version: 1 });
  const registrationNumber = "r" + a.username;
  const lookup = { departmentId: d1, registrationNumber };
  await blocked.post("requests/intake/lookup", lookup, 403);
  const professional = await clerk.post("requests/intake/lookup", lookup);
  const registered = await clerk.submit(
    {
      ...payload,
      caseNumber: "0021/26",
      lawyer: { kind: "registered", registrationNumber },
    },
    randomUUID(),
  );
  assert.equal(
    (await law.get("requests/" + registered.id)).lawyerNameSnapshot,
    professional.fullName,
  );
  await other.get("requests/" + registered.id, 404);
  assert.ok(
    (await law.get("notifications")).items.some(
      (n) => n.relatedRequestId === registered.id,
    ),
  );
  const ownUnread = (await law.get("notifications?limit=1")).unread;
  const otherUnread = (await other.get("notifications")).unread;
  assert.ok(ownUnread > 0);
  await other.patch("notifications/read-all", {});
  assert.equal((await law.get("notifications?limit=1")).unread, ownUnread);
  assert.equal((await other.get("notifications")).unread, 0);
  assert.equal(otherUnread >= 0, true);
  assert.equal((await law.patch("notifications/read-all", {})).read, ownUnread);
  assert.equal((await law.get("notifications?limit=1")).unread, 0);
  assert.equal((await law.patch("notifications/read-all", {})).read, 0);
  const settings = await admin.get("settings");
  await admin.patch("settings", { ...settings, clerkIntake: false });
  await clerk.submit(guest, token, 403);
  await admin.patch("settings", settings);
  const edited = await law.submit(
    { ...payload, caseNumber: "0002/26" },
    randomUUID(),
  );
  const editPath = "requests/" + edited.id;
  await law.patch(editPath, {
    ...payload,
    caseNumber: "0003/26",
    version: 1,
    changeReason: "Correction",
  });
  await law.patch(
    editPath,
    { ...payload, caseNumber: "0004/26", version: 1, changeReason: "Conflict" },
    409,
  );
  assert.equal(
    (await law.get(editPath)).requestRevisionrequest[0].previousValues
      .caseNumber,
    "0002/26",
  );
  await law.post(editPath + "/cancel", { version: 2 }, 400);
  await law.post(editPath + "/cancel", { version: 2, changeReason: "Retrait" });
  await clerk.post(editPath + "/acknowledge", { version: 3 }, 409);
  await other.get(path, 404);
  await blocked.get(path, 404);
  await blocked.get(path + "/history", 404);
  await blocked.post("reports/pdf", { ids: [item.id], lang: "ar" }, 400);
  assert.equal((await clerk.get(path)).caseNumber, "0001/26");
  await clerk.post(path + "/process", { version: 1 }, 409);
  await clerk.post(path + "/acknowledge", { version: 1 });
  assert.equal((await law.get(path)).status, "RECEIVED");
  await law.post(path + "/cancel", { version: 2, changeReason: "test" }, 409);
  const from = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Africa/Algiers",
  });
  const printPreview = (
    await clerk.post("reports/preview", { from, to: from, lang: "fr" })
  ).toString();
  assert.ok(printPreview.startsWith("<!doctype html>"));
  assert.ok(printPreview.includes("0001/26"));
  await blocked.post("reports/preview", { ids: [item.id], lang: "fr" }, 400);
  for (const lang of ["ar", "fr"])
    assert.equal(
      (await clerk.post("reports/pdf", { from, to: from, lang }))
        .slice(0, 4)
        .toString(),
      "%PDF",
    );
  assert.equal(
    (await clerk.post("reports/excel", { lang: "fr" })).slice(0, 2).toString(),
    "PK",
  );
  await clerk.post(path + "/forward", { version: 2 });
  await clerk.post(path + "/process", { version: 3 });
  assert.equal((await law.get(path)).status, "PROCESSED");
  await admin.post("clerks/" + staff.id + "/assignments", {
    departmentIds: [d2],
  });
  await clerk.get(path, 404);
  await clerk.submit(guest, token, 403);
  await admin.post("clerks/" + staff.id + "/assignments", {
    departmentIds: [outside.id],
  });
  assert.equal((await clerk.get(outsidePath)).id, outsideRequest.id);
  assert.deepEqual(
    (await clerk.get("courts")).map((c) => c.id),
    [secondCourt.id],
  );
  assert.equal((await clerk.get("reports")).length, 0);
  await admin.post("clerks/" + staff.id + "/assignments", {
    departmentIds: [],
  });
  for (const key of ["courts", "departments", "reports"])
    assert.deepEqual(await clerk.get(key), []);
  assert.equal((await clerk.get("requests")).total, 0);
  await clerk.get(outsidePath, 404);
  assert.equal((await generalClerk.post("requests/intake-close", { courtId })).closedByClerk, true);
  assert.equal((await law.get("requests/intake-status?courtId=" + courtId)).closed, true);
  await law.submit({ ...payload, caseNumber: "after-close" }, randomUUID(), 409);
  const afterClose = await law.submit({ ...payload, caseNumber: "future-after-close", hearingDate: futureDate }, randomUUID());
  assert.equal(afterClose.caseNumber, "future-after-close");
  await admin.post("users/bulk", { ids: [a.id], isActive: false });
  await law.get("auth/me", 401);
  await clerk.delete("users/" + a.id, 403);
  await client().delete("users/" + a.id, 401);
  const me = await admin.get("auth/me");
  await admin.delete("users/" + me.id, 409);
  const beforeDeletion = await admin.get("statistics");
  await admin.delete("users/" + a.id);
  await admin.delete("users/" + a.id);
  assert.equal((await admin.get("users?q=" + a.username)).total, 0);
  assert.equal((await admin.get("lawyers?q=" + a.username)).total, 0);
  assert.equal(
    (await admin.get("statistics")).admin[0],
    beforeDeletion.admin[0] - 1,
  );
  assert.equal((await admin.get(path)).lawyerId, a.id);
  await admin.post("users/" + a.id + "/reset", {}, 404);
  await admin.post("users/bulk", { ids: [a.id], isActive: true }, 400);
  await admin.patch(
    "users/" + a.id,
    {
      username: a.username,
      firstName: "س",
      lastName: "م",
      registrationNumber: "r" + a.username,
    },
    404,
  );
  await admin.delete("users/" + staff.id);
  await clerk.get("auth/me", 401);
  await admin.post(
    "clerks/" + staff.id + "/assignments",
    { departmentIds: [d1] },
    404,
  );
  const fresh = await create("LAWYER", 6);
  await client().post("users/invitations", { ids: [fresh.id] }, 401);
  await generalClerk.post("users/invitations", { ids: [fresh.id] }, 403);
  const invitations = await admin.post("users/invitations", {
    ids: [fresh.id],
  });
  assert.equal(invitations[0].username, fresh.username);
  assert.equal(invitations[0].temporary, undefined);
  await admin.post("users/invitations", { ids: [staff.id] }, 409);
  await admin.delete("users/" + fresh.id);
  await admin.post("users/invitations", { ids: [fresh.id] }, 409);
  await client().post(
    "auth/login",
    { username: fresh.username, password: fresh.temporary, mobile: true },
    401,
  );
  const secondAdmin = await create("ADMIN", 7);
  await admin.delete("users/" + secondAdmin.id);
  assert.equal((await admin.get("users?q=" + secondAdmin.username)).total, 0);
  assert.equal((await admin.get("auth/me")).id, me.id);
  assert.equal(
    (await admin.get("audit-logs?actorId=" + me.id)).items.filter(
      (e) => e.action === "USER_DELETED",
    ).length,
    4,
  );
  const file = new FormData(),
    csv =
      "registration_number,first_name_ar,last_name_ar,username\n" +
      suffix +
      ",س,م,a" +
      suffix +
      "\n" +
      suffix +
      ",س,م,b" +
      suffix;
  file.append("file", new Blob([csv]), "test.csv");
  const preview = await admin.post("lawyers/import", file);
  assert.equal(preview.preview[1].status, "duplicate");
  file.append("confirm", preview.digest);
  file.append("policy", "skip");
  const imported = await admin.post("lawyers/import", file);
  assert.equal(imported.credentials.length, 1);
  assert.match(imported.credentials[0].temporary, /^\d{8}$/);
  const book = new (require("exceljs").Workbook)();
  await book.xlsx.load(await admin.get("lawyers/import/template?format=xlsx"));
  book.worksheets[0].addRow([
    "000" + suffix,
    "سارة",
    "تجريبية",
    "",
    "",
    "",
    "",
    "excel" + suffix,
  ]);
  const excel = new FormData();
  excel.append(
    "file",
    new Blob([await book.xlsx.writeBuffer()]),
    "avocats.xlsx",
  );
  const checked = await admin.post("lawyers/import", excel);
  assert.equal(checked.preview[0].status, "valid");
  excel.append("confirm", checked.digest);
  const [sheet] = (await admin.post("lawyers/import", excel)).credentials;
  assert.equal(sheet.registrationNumber, "000" + suffix);
  assert.equal(sheet.firstName, "سارة");
  assert.ok(sheet.temporary);
  assert.ok(
    (await admin.get("audit-logs")).items.some(
      (e) => e.action === "REPORT_PDF",
    ),
  );
});
