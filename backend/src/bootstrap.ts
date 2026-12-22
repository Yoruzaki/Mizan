import { Secret } from "otpauth";
import { db, seal, password, secret } from "./core";
export async function bootstrap() {
  if (await db.user.count()) throw Error("Requires an empty installation");
  const otp = new Secret().base32,
    temporary = secret();
  const user = await db.user.create({
    data: {
      role: "ADMIN",
      username: "admin",
      firstName: "مدير",
      lastName: "النظام",
      passwordHash: await password(temporary),
      mfa: seal(otp),
    },
  });
  return { username: user.username, temporary, otp };
}
if (require.main === module)
  bootstrap()
    .then(console.log)
    .finally(() => db.$disconnect());
