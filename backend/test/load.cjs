const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("crypto"),
  { TOTP } = require("otpauth");
const { Workbook } = require("exceljs");
const { client, start, accounts } = require("./client.cjs");
test("500 XLSX records and concurrent authenticated reads", async (t) => {
  await start(t);
  const a = accounts[0],
    admin = client();
  await admin.post("auth/login", {
    username: a.username,
    password: a.temporary,
    otp: new TOTP({ secret: a.otp }).generate(),
  });
  await admin.post("auth/change-password", {
    current: a.temporary,
    next: randomUUID(),
  });
  const w = new Workbook(),
    s = w.addWorksheet("Avocats");
  s.addRow([
    "registration_number",
    "first_name_ar",
    "last_name_ar",
    "username",
  ]);
  for (let i = 1; i <= 500; i++)
    s.addRow(["load-" + i, "اختبار", "تجريبي " + i, "test" + i]);
  const data = new FormData();
  data.append("file", new Blob([await w.xlsx.writeBuffer()]), "load.xlsx");
  const preview = await admin.post("lawyers/import", data);
  data.append("confirm", preview.digest);
  const startTime = performance.now();
  const result = await admin.post("lawyers/import", data);
  assert.equal(result.credentials.length, 500);
  assert.equal(new Set(result.credentials.map((x) => x.temporary)).size, 500);
  const elapsed = performance.now() - startTime;
  const times = [],
    now = performance.now();
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let i = 0; i < 10; i++) {
        const before = performance.now();
        await admin.get(i % 5 ? "requests?limit=25" : "statistics");
        times.push(performance.now() - before);
      }
    }),
  );
  times.sort((a, b) => a - b);
  console.log({
    elapsed,
    success: times.length,
    p50: times[79],
    p95: times[151],
    rps: (times.length * 1000) / (performance.now() - now),
  });
});
