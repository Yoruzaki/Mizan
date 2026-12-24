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
  assert.equal(await db.court.count(), 7);
  assert.equal(await db.court.count({ where: { isActive: true } }), 6);
  assert.equal(await db.department.count(), 7);
  const courts = await db.court.findMany({ orderBy: { code: "asc" } });
  assert.deepEqual(courts.map((c) => c.nameAr), [
    "محكمة خنشلة", "محكمة ششار", "محكمة قايس", "محكمة أولاد رشاش",
    "محكمة بوحمامة", "فرع عين الطويلة", "فرع بابار",
  ]);
  assert.ok(courts.every((c) => c.nameFr));
  assert.equal(courts[6].isActive, false);
  await db.$disconnect();
});
