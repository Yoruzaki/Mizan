const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("crypto"),
  { TOTP } = require("otpauth");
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
        current: a.temporary,
        next: randomUUID(),
      });
  }
  await login(admin, accounts[0]);
  const create = async (role, i, departmentIds = []) => {
    const username = "test" + suffix + i;
    return {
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
  };
  const a = await create("LAWYER", 1);
  const provinceId = (await admin.get("provinces"))[0].id;
  const org = { nameAr: "اختبار", nameFr: "Essai", code: suffix };
  const courtId = (await admin.post("courts", { ...org, provinceId })).id;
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
  const staff = await create("CLERK", 2, [d1]);
  await login(clerk, staff);
  await login(blocked, await create("CLERK", 3, [d2]));
  await login(law, a, true);
  await login(other, await create("LAWYER", 4), true);
  const payload = {
    departmentId: d1,
    typeId,
    caseNumber: "0001/26",
    concernedPersonName: "Fictif",
  };
  const idempotency = randomUUID();
  const item = await law.submit(payload, idempotency),
    path = "requests/" + item.id;
  assert.equal((await law.submit(payload, idempotency)).id, item.id);
  await law.submit(payload, randomUUID(), 409);
  await law.submit({ ...payload, lawyerId: a.id }, randomUUID(), 400);
  await law.submit({ ...payload, caseNumber: "other" }, idempotency, 409);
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
  await admin.post("users/bulk", { ids: [a.id], isActive: false });
  await law.get("auth/me", 401);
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
  assert.equal(
    (await admin.post("lawyers/import", file)).credentials.length,
    1,
  );
  assert.ok(
    (await admin.get("audit-logs")).items.some(
      (e) => e.action === "REPORT_PDF",
    ),
  );
});
