# منصة المحامي · Plateforme de l’avocat
Bilingual administrative request coordination for Khenchela. A receipt records administrative handling only. No judicial decision or official electronic filing is implied. Use fictional data until institutional approval and deployment verification.

| Component | Implementation |
| --- | --- |
| admin-web | React, Vite, TypeScript, React Router, TanStack Query, Tailwind, shadcn/ui with Radix, Lucide, Hook Form and Zod |
| mobile-app | Flutter, Dart, Riverpod, Dio, GoRouter, secure storage, Android with iOS project scaffold |
| backend | NestJS modular REST monolith, Prisma 6, PostgreSQL 16, Argon2id, JWT, TOTP, Zod, Swagger, ExcelJS and Puppeteer |
| infrastructure | Ubuntu LTS target, Docker Compose, Nginx TLS gateway and encrypted PostgreSQL archives |

```mermaid
flowchart LR
  A[Admin and clerk browsers] -->|HTTPS| G[Nginx]
  L[Lawyer mobile app] -->|HTTPS| G
  G --> W[React static server]
  G -->|/api/v1| N[NestJS API]
  N -->|Prisma| D[(Private PostgreSQL)]
  N --> P[Local Chromium]
  D --> B[Encrypted backup volume]
```

## Local setup
Run from this directory. Use a dedicated empty database. Install Node 24 LTS or compatible newer Node, npm, Chrome or Chromium, PostgreSQL 16, Flutter with Dart 3.14, JDK 21 and Android SDK. The local Windows build used Node 26.13.1 and Flutter 3.50.2. Use a separate OS account and local-only database listener.

1. Copy `backend/.env.example` to `backend/.env` and supply local values. Generate each key independently with `node -p "require('crypto').randomBytes(48).toString('hex')"`, changing 48 to 32 for MFA_KEY. Use a URL-safe database password. Set CHROME to an installed browser executable. Use the exact browser origin without a trailing slash.
2. In `backend` run `npm ci`, `npx prisma generate`, `npx prisma migrate deploy`, `npm run build`, then `npm run seed` once. Seed requires an empty development database on loopback or the Compose db host. Start with `npm start`. Development API docs are at [Swagger](http://127.0.0.1:3100/docs).
3. In `admin-web` run `npm ci` and `npm run dev`. Open [localhost on port 5173](http://localhost:5173). Use this exact host. The proxy reaches port 3100. Use `npm run build` for the optimized bundle.
4. Read the generated **local only** `backend/accounts.local` once. Use admin and its temporary password. Add the Base32 otp secret to an approved authenticator as a six-digit, 30-second TOTP. Enter the current code, then replace the temporary password with at least 8 characters. Every login needs a new code. The seed includes lawyer1–lawyer10 and clerk1–clerk4. New lawyer and clerk temporary passwords are eight random digits and expire on replacement. Secure and destroy the handoff file after distribution. Never copy it to production.
5. From `mobile-app` run `flutter pub get` and `flutter run` on an Android emulator. The debug default uses 10.0.2.2 port 3100. See [operations](documentation/operations.md) for devices and release preparation.

## Compose development
Use Docker Engine with Compose v2.24.4+ supporting !override. Copy .env.example to .env and populate the secrets per the operations guide. Run `docker compose up -d --build`. After health checks, run `docker compose exec -e ACCOUNTS=/tmp/accounts.local api node dist/seed.js` once. Read that file only inside a private terminal and remove it after handoff. Open http://localhost:8080 and use /docs for development API discovery. Point emulator builds to http://10.0.2.2:8080/api/v1/ when reachable. Database ports remain private.

## Verification
Run `npm run build && npm test` in backend against a local development database with schema creation rights. The test harness migrates and seeds a disposable schema, starts a loopback server on 3199 and drops only its generated test schema. `npm run load` runs the separate 500-row import and read benchmark. Start the local dev API and Vite with seeded data before `npm test` in admin-web. Playwright uses installed Chrome and creates then disables a fictional test admin in that development DB. Run `flutter analyze` and `flutter test` in mobile-app. Run `npm audit` in both Node projects after dependency changes.

- [Decisions awaiting approval](documentation/decisions.md)
- [Data model and API reference](documentation/reference.md)
- [Deployment, privacy, backups and Android](documentation/operations.md)
- [Measured verification and limits](documentation/verification.md)

