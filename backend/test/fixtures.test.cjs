const { test } = require("node:test");
const assert = require("node:assert/strict");
const { db } = require("../dist/core");

test("fictional pilot seed has bilingual Algerian profiles and intended roles", async () => {
  const roles = await db.user.groupBy({ by: ["role"], _count: true });
  assert.deepEqual(
    Object.fromEntries(roles.map((r) => [r.role, r._count])),
    { ADMIN: 1, LAWYER: 10, CLERK: 2 },
  );
  const profiles = await db.lawyerProfile.findMany();
  assert.equal(profiles.length, 10);
  assert.ok(profiles.every((p) =>
    p.firstNameAr && p.lastNameAr && p.firstNameFr && p.lastNameFr &&
    p.registrationNumber.startsWith("PILOT-KH-"),
  ));
  assert.equal(await db.request.count(), 20);
  assert.equal(await db.court.count(), 6);
  assert.equal(await db.department.count(), 6);
  assert.ok((await db.court.findMany()).every((c) => c.nameAr && c.nameFr));
  await db.$disconnect();
});
