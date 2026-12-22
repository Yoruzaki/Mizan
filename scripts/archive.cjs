// PostgreSQL custom archive with authenticated encryption. Never restore unauthenticated bytes.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { once } = require("node:events");
process.umask(0o077);
const [mode, file, target] = process.argv.slice(2);
const key = Buffer.from(process.env.BACKUP_KEY || "", "hex");
if (key.length !== 32 || !file)
  throw Error("Expected 32-byte BACKUP_KEY and archive path");
async function backup() {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const tmp = file + ".partial";
  fs.writeFileSync(tmp, iv, { flag: "wx" });
  const dump = spawn("pg_dump", ["-Fc", "--no-owner", "--no-privileges"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [, [status]] = await Promise.all([
    pipeline(dump.stdout, cipher, fs.createWriteStream(tmp, { flags: "a" })),
    once(dump, "close"),
  ]);
  if (status !== 0) throw Error("Dump failed");
  fs.appendFileSync(tmp, cipher.getAuthTag());
  fs.linkSync(tmp, file);
  fs.unlinkSync(tmp);
}
async function restore() {
  if (!/^restore_[a-z0-9_]+$/.test(target) || target === process.env.PGDATABASE)
    throw Error("Provide a new restore_* database");
  const size = fs.statSync(file).size;
  if (size < 29) throw Error("Invalid archive");
  const iv = Buffer.alloc(12),
    tag = Buffer.alloc(16),
    fd = fs.openSync(file, "r");
  fs.readSync(fd, iv, 0, 12, 0);
  fs.readSync(fd, tag, 0, 16, size - 16);
  fs.closeSync(fd);
  const verify = () => {
    const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
    d.setAuthTag(tag);
    return d;
  };
  const input = () => fs.createReadStream(file, { start: 12, end: size - 17 });
  const { Writable } = require("node:stream");
  await pipeline(
    input(),
    verify(),
    new Writable({
      write(chunk, encoding, next) {
        next();
      },
    }),
  );
  execFileSync("createdb", [target]);
  const child = spawn(
    "pg_restore",
    [
      "--exit-on-error",
      "--single-transaction",
      "--no-owner",
      "--no-privileges",
      "-d",
      target,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const [, [status]] = await Promise.all([
    pipeline(input(), verify(), child.stdin),
    once(child, "close"),
  ]);
  if (status !== 0) throw Error("Restore failed");
}
async function main() {
  if (mode === "backup") return backup();
  if (mode === "restore") return restore();
  throw Error("Use backup or restore");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
