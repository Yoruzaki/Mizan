import { LifecycleService } from "./modules/requests/lifecycle.service";
import { Users } from "./modules/users/users";
import { Lawyers } from "./modules/lawyers/lawyers";
import { Clerks } from "./modules/clerks/clerks";
import { Provinces } from "./modules/provinces/provinces";
import { Courts } from "./modules/courts/courts";
import { Departments } from "./modules/departments/departments";
import { RequestTypes } from "./modules/request-types/request-types";
import { Audit } from "./modules/audit/audit";
import { Settings } from "./modules/settings/settings";
import { Imports } from "./modules/imports/imports";
import { Requests } from "./modules/requests/requests";
import { Statistics } from "./modules/statistics/statistics";
import { Notifications } from "./modules/notifications/notifications";
import { Reports } from "./modules/reports/reports";
import "reflect-metadata";
import {
  Module,
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Controller,
  Type,
} from "@nestjs/common";
import { NestFactory, APP_GUARD } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { randomUUID } from "crypto";
import { ZodError } from "zod";
import { Response, NextFunction } from "express";
import { Access, Auth } from "./modules/auth/auth";
import { Health } from "./modules/health/health";
import { Actor, db, pilot, prod } from "./core";
import { pilotGateway } from "./pilot";
@Catch()
class Errors implements ExceptionFilter {
  catch(e: unknown, ctx: ArgumentsHost) {
    const h = ctx.switchToHttp(),
      r = h.getRequest<Actor>();
    const code = (e as { code?: string })?.code;
    const status =
      e instanceof HttpException
        ? e.getStatus()
        : e instanceof ZodError
          ? 400
          : code === "P2025"
            ? 404
            : ["P2002", "P2034", "P2003", "P2010"].includes(code || "")
              ? 409
              : 500;
    const messages: Record<number, string[]> = {
      401: [
        "بيانات الدخول غير صحيحة أو انتهت الجلسة",
        "Identifiants incorrects ou session expirée",
      ],
      403: ["غير مصرح", "Accès refusé"],
      404: ["غير موجود", "Introuvable"],
      409: [
        "تعارض في البيانات، يرجى التحديث",
        "Conflit, actualisez les données",
      ],
      429: ["محاولات كثيرة، حاول لاحقا", "Trop de tentatives"],
      503: ["صيانة مؤقتة", "Maintenance en cours"],
      500: ["خطأ داخلي", "Erreur interne"],
    };
    const special = e instanceof HttpException ? e.message : "";
    const [ar, fr] = ({
      INTAKE_CLOSED: ["أُغلق استقبال طلبات الغد لهذه المحكمة", "Le dépôt pour demain est clôturé pour ce tribunal"],
      HEARING_FROM_TOMORROW: ["يجب أن يكون تاريخ الجلسة غدًا أو بعده", "La date d’audience doit être demain ou plus tard"],
    } as Record<string, string[]>)[special] ?? messages[status] ?? [
      "تحقق من البيانات والشروط",
      "Vérifiez les champs et les conditions",
    ];
    h.getResponse<Response>()
      .status(status)
      .json({
        ar,
        fr,
        correlationId: r.cid,
        fields:
          e instanceof ZodError
            ? e.issues.map((i) => i.path.join("."))
            : undefined,
      });
  }
}
function feature(controller: Type) {
  @Module({
    controllers: [controller],
    providers: controller === Requests ? [LifecycleService] : [],
  })
  class Feature {}
  return Feature;
}
@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 240 }]),
    ...[
      Auth,
      Health,
      Users,
      Lawyers,
      Clerks,
      Provinces,
      Courts,
      Departments,
      RequestTypes,
      Audit,
      Settings,
      Imports,
      Requests,
      Statistics,
      Notifications,
      Reports,
    ].map(feature),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: Access },
  ],
})
class App {}
async function start() {
  const { ORIGIN, JWT_SECRET, MFA_KEY } = process.env;
  if (
    !ORIGIN ||
    !JWT_SECRET ||
    JWT_SECRET.length < 48 ||
    !MFA_KEY?.match(/^[0-9a-f]{64}$/i) ||
    (prod && (!process.env.APPROVAL_ID || !ORIGIN.startsWith("https://")))
  )
    throw Error("Check environment");
  const app = await NestFactory.create(App, { logger: ["warn", "error"] });
  if (prod || pilot) app.getHttpAdapter().getInstance().set("trust proxy", 1);
  app.setGlobalPrefix("api/v1");
  app.use(
    helmet({ contentSecurityPolicy: { directives: { frameSrc: ["'self'", "blob:"], objectSrc: ["blob:"] } } }),
    ...(pilot ? [pilotGateway(ORIGIN)] : []),
    cookieParser(),
    (r: Actor, res: Response, next: NextFunction) => {
      r.cid = randomUUID();
      res.set({ "Cache-Control": "no-store", "X-Request-Id": r.cid });
      res.on("finish", () =>
        console.log(
          JSON.stringify({
            id: r.cid,
            method: r.method,
            route: r.route?.path,
            status: res.statusCode,
          }),
        ),
      );
      if (
        (r.headers.origin && r.headers.origin !== ORIGIN) ||
        (!["GET", "HEAD"].includes(r.method) &&
          r.headers["x-legal-client"] !== "1")
      )
        return res.sendStatus(403);
      next();
    },
  );
  app.useGlobalFilters(new Errors());
  if (!prod && !pilot)
    SwaggerModule.setup(
      "docs",
      app,
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle("Khenchela")
          .setVersion("1")
          .addBearerAuth()
          .build(),
      ),
    );
  app.enableShutdownHooks();
  await db.$connect();
  await app.listen(
    Number(process.env.PORT || 3100),
    process.env.BIND || "127.0.0.1",
  );
}
start();
