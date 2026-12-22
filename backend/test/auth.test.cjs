const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { start, client, accounts } = require("./client.cjs");
for (const mode of ["development", "production"]) {
  test("local trial in " + mode, async (t) => {
    await start(t, {
      NODE_ENV: mode,
      MIZAN_LOCAL_ADMIN_TRIAL: "1",
      ORIGIN:
        mode === "production"
          ? "https://example.invalid"
          : "http://localhost:5173",
      APPROVAL_ID: "test-only",
    });
    const c = client();
    const { username, temporary } = accounts[0];
    await c.post("auth/login", { username, password: "invalid" }, 401);
    const enabled =
      mode === "development" &&
      new URL(process.env.DATABASE_URL).hostname === "127.0.0.1";
    assert.equal(
      Boolean((await c.get("auth/login-options")).demoAdminUntil),
      enabled,
    );
    const result = await c.post(
      "auth/login",
      { username, password: temporary },
      enabled ? 201 : 401,
    );
    if (enabled) {
      assert.equal(result.user.mustChangePassword, true);
      await c.get("users", 403);
      await c.post("auth/logout", {});
    }
  });
}
test("rotation, login errors and revocation", async (t) => {
  await start(t);
  const c = client(),
    a = accounts[9];
  await c.post(
    "auth/login",
    { username: a.username, password: "incorrect", mobile: true },
    401,
  );
  const s = await c.post("auth/login", {
    username: a.username,
    password: a.temporary,
    mobile: true,
  });
  await c.get("auth/me");
  await c.post("auth/refresh", { refresh: s.refresh });
  await c.post("auth/refresh", { refresh: s.refresh }, 401);
  await c.post("auth/logout", {});
  await c.get("auth/me", 401);
});
