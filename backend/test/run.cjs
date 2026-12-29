const { execFileSync } = require("child_process"),
  { db } = require("../dist/core");
async function run() {
  const url = new URL(process.env.DATABASE_URL);
  if (
    process.env.NODE_ENV !== "development" ||
    !["127.0.0.1", "localhost", "db"].includes(url.hostname)
  )
    throw Error("Local test DB only");
  const schema = "test_" + Date.now();
  url.searchParams.set("schema", schema);
  process.env.DATABASE_URL = url.href;
  process.env.ACCOUNTS = schema + ".local";
  const node = (...args) =>
    execFileSync(process.execPath, args, { stdio: "inherit" });
  try {
    node("node_modules/prisma/build/index.js", "migrate", "deploy");
    node("dist/seed.js");
    if (!process.argv.includes("--load")) node("--test", "test/fixtures.test.cjs", "test/intake-window.test.cjs");
    node(
      "--test",
      "--test-concurrency=1",
      ...(process.argv.includes("--load")
        ? ["test/load.cjs"]
        : ["test/auth.test.cjs", "test/flow.test.cjs"]),
    );
  } finally {
    await db.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
    );
    require("fs").rmSync(process.env.ACCOUNTS, { force: true });
    await db.$disconnect();
  }
}
run();
