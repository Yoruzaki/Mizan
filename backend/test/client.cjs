const assert = require("node:assert/strict");
const accounts = JSON.parse(
  require("fs").readFileSync(process.env.ACCOUNTS, "utf8"),
);
const base = "http://127.0.0.1:3199/api/v1/";
async function start(t, overrides = {}) {
  const server = require("child_process").spawn(
    process.execPath,
    ["dist/main.js"],
    { env: { ...process.env, PORT: "3199", ...overrides } },
  );
  server.stderr.pipe(process.stderr);
  server.stdout.resume();
  t.after(async () => {
    if (server.exitCode !== null) return;
    const exited = require("node:events").once(server, "exit");
    server.kill();
    await exited;
  });
  for (let i = 0; i < 100; i++) {
    if ((await fetch(base + "health").catch(() => null))?.ok) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error("Startup failed");
}
function client() {
  let auth = {};
  async function call(method, path, body, status, key) {
    const form = body instanceof FormData;
    const res = await fetch(base + path, {
      method,
      headers: {
        ...auth,
        ...(key && { "idempotency-key": key }),
        "x-legal-client": "1",
        ...(!form && { "content-type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
    });
    assert.equal(
      status ? res.status === status : res.ok,
      true,
      method + " " + path + " " + res.status,
    );
    if (res.headers.getSetCookie().length)
      auth = {
        cookie: res.headers
          .getSetCookie()
          .map((x) => x.split(";")[0])
          .join("; "),
      };
    if (!res.headers.get("content-type")?.includes("json"))
      return Buffer.from(await res.arrayBuffer());
    const data = await res.json();
    if (data.access) auth = { authorization: "Bearer " + data.access };
    return data;
  }
  return {
    delete: (p, s) => call("DELETE", p, undefined, s),
    submit: (b, k, s) => call("POST", "requests", b, s, k),
    post: (p, b, s) => call("POST", p, b, s),
    get: (p, s) => call("GET", p, undefined, s),
    patch: (p, b, s) => call("PATCH", p, b, s),
  };
}
module.exports = { client, accounts, start };
