import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Throttle } from "@nestjs/throttler";
import { Response } from "express";
import { randomUUID } from "crypto";
import { TOTP } from "otpauth";
import argon from "argon2";
import { z } from "zod";
import {
  Actor,
  db,
  roles,
  str,
  audit,
  fail,
  pilot,
  prod,
  settings,
  hash,
  secret,
  unseal,
  password,
  safe,
} from "../../core";
const jwt = new JwtService({
  secret: process.env.JWT_SECRET,
  signOptions: { expiresIn: "10m", algorithm: "HS256" },
});
// Local demonstration only. The process flag is deliberately absent from env files.
const trialEnds =
  process.env.NODE_ENV === "development" &&
  process.env.MIZAN_LOCAL_ADMIN_TRIAL === "1" &&
  (process.env.BIND || "127.0.0.1") === "127.0.0.1" &&
  process.env.ORIGIN === "http://localhost:5173" &&
  new URL(process.env.DATABASE_URL!).hostname === "127.0.0.1"
    ? Date.now() + 24 * 60 * 60 * 1000
    : 0;
const login = z.object({
  username: str.toLowerCase(),
  password: z.string().min(1).max(200),
  otp: z.string().max(6).optional(),
  mobile: z.boolean().default(false),
  remember: z.boolean().default(false),
});
@Injectable()
export class Access implements CanActivate {
  constructor(private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const r = ctx.switchToHttp().getRequest<Actor>();
    const allowed = this.reflector.getAllAndOverride<string[]>("roles", [
      ctx.getHandler(),
      ctx.getClass(),
    ]) ?? ["ADMIN"];
    if (allowed.includes("PUBLIC")) return true;
    try {
      r.sid = jwt.verify(
        r.headers.authorization?.replace(/^Bearer /, "") || r.cookies.access,
        { algorithms: ["HS256"] },
      ).sid;
    } catch {
      fail(401);
    }
    const s = await db.refreshSession.findFirst({
      where: {
        id: r.sid,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { isActive: true, deletedAt: null },
      },
      include: { user: true },
    });
    if (!s) fail(401);
    r.user = s.user;
    if (
      !allowed.includes("PASSWORD") &&
      (!allowed.includes(r.user.role) || r.user.mustChangePassword)
    )
      fail(403);
    if (
      r.user.role !== "ADMIN" &&
      (await settings()).maintenance &&
      !allowed.includes("PASSWORD")
    )
      fail(503, "MAINTENANCE");
    return true;
  }
}
const opts = {
  httpOnly: true,
  secure: prod || pilot,
  sameSite: "strict" as const,
  path: "/api/v1",
};
@Controller("auth")
export class Auth {
  @roles("PUBLIC")
  @Get("login-options")
  options(@Req() r: Actor) {
    return {
      demoAdminUntil:
        r.socket.remoteAddress === "127.0.0.1" && Date.now() < trialEnds
          ? trialEnds
          : null,
    };
  }
  @roles("PUBLIC")
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Post("login")
  async login(
    @Req() r: Actor,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const b = login.parse(body),
      key = hash(b.username);
    const until = new Date(Date.now() + 900000);
    await db.loginAttempt.deleteMany({
      where: { key, until: { lt: new Date() } },
    });
    const tries = await db.loginAttempt.upsert({
      where: { key },
      create: { key, count: 1, until },
      update: { count: { increment: 1 } },
    });
    const u = await db.user.findFirst({
      where: {
        OR: [
          { username: b.username },
          { profile: { registrationNumber: b.username } },
        ],
      },
    });
    if (u) r.user = u;
    const denied = async () => {
      await audit(db, r, "LOGIN_FAILED", "User", u?.id);
      fail(401);
    };
    if (tries.count > 8) return denied();
    const ok = u
      ? await argon.verify(u.passwordHash, b.password)
      : await password(b.password).then(() => false);
    if (!u?.isActive || u.deletedAt || !ok || b.mobile !== (u.role === "LAWYER"))
      return denied();
    const trial =
      u.role === "ADMIN" &&
      u.username === "admin" &&
      r.socket.remoteAddress === "127.0.0.1" &&
      Date.now() < trialEnds;
    if (u.role === "ADMIN" && !trial) {
      if (!u.mfa || !b.otp) return denied();
      const otp = new TOTP({ secret: unseal(u.mfa) });
      const delta = otp.validate({ token: b.otp, window: 1 });
      if (delta === null) return denied();
      const counter = BigInt(Math.floor(Date.now() / 30000) + delta);
      if (
        !(
          await db.user.updateMany({
            where: {
              id: u.id,
              OR: [{ lastOtp: null }, { lastOtp: { lt: counter } }],
            },
            data: { lastOtp: counter },
          })
        ).count
      )
        return denied();
    } else if (u.role !== "ADMIN" && (await settings()).maintenance)
      fail(503, "MAINTENANCE");
    const sid = randomUUID(),
      token = secret() + secret(),
      expiresAt = new Date(
        trial
          ? trialEnds
          : Date.now() + (b.remember ? 30 * 86400 : 28800) * 1000,
      );
    const user = await db.$transaction(async (tx) => {
      const data = await tx.user.update({
        where: { id: u.id, isActive: true, passwordHash: u.passwordHash },
        data: { lastLoginAt: new Date() },
        select: safe,
      });
      await tx.loginAttempt.deleteMany({ where: { key } });
      await tx.refreshSession.create({
        data: {
          id: sid,
          userId: u.id,
          expiresAt,
          device:
            (b.mobile ? "mobile" : "web") +
            (b.remember ? " persistent" : "") +
            " " +
            (r.headers["user-agent"] || "").slice(0, 120),
          tokenHash: hash(token),
        },
      });
      await audit(tx, r, "LOGIN", "User", u.id, { localTrial: trial });
      return data;
    });
    return this.issue(
      res,
      sid,
      token,
      user,
      b.mobile,
      b.remember ? expiresAt : undefined,
    );
  }
  issue(
    res: Response,
    sid: string,
    refresh: string,
    user: unknown,
    mobile: boolean,
    expires?: Date,
  ) {
    const access = jwt.sign({ sid });
    if (mobile) return { access, refresh, user };
    res
      .cookie("access", access, { ...opts, maxAge: 600000 })
      .cookie("refresh", refresh, { ...opts, expires });
    return { user };
  }
  @roles("PUBLIC")
  @Post("refresh")
  async rotate(@Req() r: Actor, @Res({ passthrough: true }) res: Response) {
    const raw = r.cookies.refresh || r.body?.refresh;
    if (typeof raw !== "string" || raw.length !== 48) fail(401);
    const mobile = !r.cookies.refresh,
      tokenHash = hash(raw);
    const s = await db.refreshSession.findUnique({
      where: { tokenHash },
      include: { user: { select: safe } },
    });
    if (!s?.user.isActive || mobile !== s.device.startsWith("mobile"))
      fail(401);
    const token = secret() + secret();
    if (
      !(
        await db.refreshSession.updateMany({
          where: { tokenHash, expiresAt: { gt: new Date() }, revokedAt: null },
          data: { tokenHash: hash(token) },
        })
      ).count
    )
      fail(401);
    return this.issue(
      res,
      s.id,
      token,
      s.user,
      mobile,
      s.device.startsWith("web persistent ") ? s.expiresAt : undefined,
    );
  }
  @roles("PASSWORD") @Get("me") me(@Req() r: Actor) {
    return db.user.findUnique({ where: { id: r.user.id }, select: safe });
  }
  @roles("PASSWORD")
  @Post("logout")
  async logout(@Req() r: Actor, @Res({ passthrough: true }) res: Response) {
    const all = r.body?.all === true;
    await db.refreshSession.updateMany({
      where: { userId: r.user.id, ...(!all && { id: r.sid }), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.clearCookie("access", opts).clearCookie("refresh", opts);
    await audit(db, r, all ? "LOGOUT_ALL" : "LOGOUT", "User", r.user.id);
    return { ok: true };
  }
  @roles("PASSWORD")
  @Post("change-password")
  async change(@Req() r: Actor) {
    const { current, next } = z
      .object({
        current: z.string().max(200).optional(),
        next: z.string().min(8).max(200),
      })
      .parse(r.body);
    if (
      (await argon.verify(r.user.passwordHash, next)) ||
      (!r.user.mustChangePassword &&
        (!current || !(await argon.verify(r.user.passwordHash, current))))
    )
      fail(400);
    const passwordHash = await password(next);
    await db.$transaction([
      db.user.update({
        where: { id: r.user.id, passwordHash: r.user.passwordHash },
        data: { passwordHash, mustChangePassword: false },
      }),
      db.refreshSession.updateMany({
        where: { userId: r.user.id, id: { not: r.sid } },
        data: { revokedAt: new Date() },
      }),
      audit(db, r, "PASSWORD_CHANGED", "User", r.user.id),
    ]);
    return this.me(r);
  }
}
