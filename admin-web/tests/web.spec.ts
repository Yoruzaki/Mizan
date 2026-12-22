import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const load = createRequire(resolve("../backend/package.json"));
load("dotenv").config({ path: "../backend/.env" });
const { db, secret, password, seal } = load("./dist/core");
const { Secret, TOTP } = load("otpauth");
test("Arabic login, administration, filters, report and mobile navigation", async ({
  page,
}) => {
  if (process.env.NODE_ENV !== "development") throw Error("dev only");
  const username = "ui" + Date.now(),
    pass = secret(),
    otp = new Secret().base32;
  const u = await db.user.create({
    data: {
      username,
      firstName: "اختبار",
      lastName: "تجريبي",
      role: "ADMIN",
      mfa: seal(otp),
      passwordHash: await password(pass),
      mustChangePassword: false,
    },
  });
  try {
    await page.goto("/");
    const options = await (
      await page.request.get("/api/v1/auth/login-options")
    ).json();
    if (options.demoAdminUntil) {
      await page.locator("[name=username]").fill("admin");
      await expect(page.locator("[name=otp]")).toHaveCount(0);
    }
    await page.locator("[name=username]").fill(username);
    await expect(page.locator("[name=otp]")).toBeVisible();
    await page.screenshot({ path: "test-results/login.png" });
    await page.locator("[name=password]").fill(pass);
    await page.locator("[name=otp]").fill(new TOTP({ secret: otp }).generate());
    await page.getByRole("button", { name: "دخول", exact: true }).click();
    await expect(page.getByText("طلبات آخر سبعة أيام")).toBeVisible({
      timeout: 12000,
    });
    await page.screenshot({ path: "test-results/overview.png" });
    for (const k of ["lawyers", "clerks", "courts"]) {
      await page.locator('a[href="/admin/' + k + '"]').click();
      await page.locator("tbody button").first().click();
      await expect(page.locator("dialog")).toBeVisible();
      if (k === "clerks")
        expect(
          await page.locator("dialog input[type=checkbox]").count(),
        ).toBeGreaterThan(1);
      await page.keyboard.press("Escape");
    }
    await page.goto("/admin/requests");
    await page.getByRole("searchbox").fill("DEMO-1001");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "PDF" }).click();
    expect((await download).suggestedFilename()).toContain(".pdf");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".hamb").click();
    await expect(page.locator("aside")).toBeVisible();
    await page.locator(".shade").click({ position: { x: 15, y: 20 } });
    await page.locator(".lang").click();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await db.user.update({ where: { id: u.id }, data: { isActive: false } });
    await page.reload();
    await expect(page.locator("[name=username]")).toBeVisible();
  } finally {
    await db.user.update({ where: { id: u.id }, data: { isActive: false } });
    await db.$disconnect();
  }
});

test("clerk daily list, administrative route protection and scoped detail", async ({
  page,
}) => {
  if (process.env.NODE_ENV !== "development") throw Error("dev only");
  const account = "clerk-ui-" + Date.now(),
    pass = secret();
  const admin = await db.user.findUniqueOrThrow({
    where: { username: "admin" },
  });
  const department = await db.department.findUniqueOrThrow({
    where: { code: "D00" },
  });
  const u = await db.user.create({
    data: {
      username: account,
      firstName: "Greffe",
      lastName: "Essai",
      role: "CLERK",
      mustChangePassword: false,
      passwordHash: await password(pass),
      clerkAssignmentclerk: {
        create: { departmentId: department.id, assignedById: admin.id },
      },
    },
  });
  try {
    await page.goto("/admin/lawyers");
    await page.locator("[name=username]").fill(account);
    await page.locator("[name=password]").fill(pass);
    await page.getByRole("button", { name: "دخول", exact: true }).click();
    await expect(page).toHaveURL(/clerk\/overview/);
    await expect(page.locator("a[href='/admin/lawyers']")).toHaveCount(0);
    await page.locator("a[href='/clerk/daily']").click();
    await expect(page.locator('input[type="date"]').first()).toHaveValue(
      new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Algiers" }),
    );
    await page.locator("a[href='/clerk/requests']").click();
    await page.getByText("DEMO-1000", { exact: true }).click();
    await expect(page.locator("dialog")).toContainText("000/26");
    await page.keyboard.press("Escape");
    await expect(page.getByText("DEMO-1001", { exact: true })).toHaveCount(0);
    expect((await page.request.get("/api/v1/users")).status()).toBe(403);
    const newRequest = page.getByRole("button", { name: "تسجيل طلب لمحامٍ" });
    await newRequest.click();
    const dialog = page.locator("dialog");
    await dialog.locator("[name=fullName]").fill("محام تجريبي");
    await dialog.locator("[name=country]").fill("Tunisie");
    await dialog.locator("[name=courtId]").selectOption(department.courtId);
    await dialog.locator("[name=departmentId]").selectOption(department.id);
    await dialog.locator("[name=typeId]").selectOption({ index: 1 });
    const code = "TEST-" + Date.now();
    await dialog.locator("[name=caseNumber]").fill(code);
    await dialog.locator("[name=concernedPersonName]").fill("اختبار");
    await dialog.getByRole("button", { name: "مراجعة الطلب" }).click();
    await expect(dialog).toContainText("Tunisie");
    await dialog.getByRole("button", { name: "تأكيد التسجيل" }).click();
    await expect(dialog.locator("h2")).toContainText("REQ-");
    await expect(dialog).toContainText(code);
    await expect(dialog).toContainText("محامٍ دون حساب");
    await page.keyboard.press("Escape");
    await newRequest.click();
    await dialog.locator("[name=identity]").selectOption("registered");
    await dialog.locator("[name=registrationNumber]").fill("demo-0");
    await dialog.locator("[name=courtId]").selectOption(department.courtId);
    await dialog.locator("[name=departmentId]").selectOption(department.id);
    await dialog.locator("[name=typeId]").selectOption({ index: 1 });
    await dialog.locator("[name=caseNumber]").fill(code + "-2");
    await dialog.locator("[name=concernedPersonName]").fill("اختبار");
    await dialog.getByRole("button", { name: "مراجعة الطلب" }).click();
    await expect(dialog).toContainText("حساب مسجل");
    await expect(dialog).toContainText("ليان");
  } finally {
    await db.clerkAssignment.deleteMany({ where: { clerkId: u.id } });
    await db.user.update({ where: { id: u.id }, data: { isActive: false } });
    await db.$disconnect();
  }
});
