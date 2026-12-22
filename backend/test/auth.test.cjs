const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { start, client, accounts } = require("./client.cjs");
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
