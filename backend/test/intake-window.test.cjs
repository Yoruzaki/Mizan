const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DateTime } = require("luxon");
const { intakeWindow, lawyerDateIssue } = require("../dist/modules/requests/requests");

test("lawyer intake targets tomorrow in Algeria without an automatic time cutoff", () => {
  const before = intakeWindow(DateTime.fromISO("2026-12-29T14:29:59", { zone: "Africa/Algiers" }));
  const after = intakeWindow(DateTime.fromISO("2026-12-29T23:59:59", { zone: "Africa/Algiers" }));
  assert.equal(before.targetDate, "2026-12-30");
  assert.equal(after.targetDate, "2026-12-30");
  assert.equal(intakeWindow(DateTime.fromISO("2026-12-31T10:00:00", { zone: "Africa/Algiers" })).targetDate, "2027-01-01");
});
test("lawyers can submit from tomorrow onward; clerk closure applies only to tomorrow", () => {
  assert.equal(lawyerDateIssue(null, "2026-12-30", false), "HEARING_FROM_TOMORROW");
  assert.equal(lawyerDateIssue("2026-12-29", "2026-12-30", false), "HEARING_FROM_TOMORROW");
  assert.equal(lawyerDateIssue("2026-12-30", "2026-12-30", false), null);
  assert.equal(lawyerDateIssue("2026-12-31", "2026-12-30", false), null);
  assert.equal(lawyerDateIssue("2026-12-30", "2026-12-30", true), "INTAKE_CLOSED");
  assert.equal(lawyerDateIssue("2026-12-31", "2026-12-30", true), null);
});
