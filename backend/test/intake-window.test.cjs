const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DateTime } = require("luxon");
const { intakeWindow } = require("../dist/modules/requests/requests");

test("next-day intake closes at 14:30 in Algeria", () => {
  const before = intakeWindow(DateTime.fromISO("2026-12-29T14:29:59", { zone: "Africa/Algiers" }), "14:30");
  const at = intakeWindow(DateTime.fromISO("2026-12-29T14:30:00", { zone: "Africa/Algiers" }), "14:30");
  assert.equal(before.targetDate, "2026-12-30");
  assert.equal(before.autoClosed, false);
  assert.equal(at.autoClosed, true);
  assert.equal(intakeWindow(DateTime.fromISO("2026-12-31T10:00:00", { zone: "Africa/Algiers" }), "14:30").targetDate, "2027-01-01");
});
