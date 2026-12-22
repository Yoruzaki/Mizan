# Verification record
Local Windows development run, 22 December 2026. All data used for application tests was fictional. This is a development baseline, not a certification.

| Check | Observed result |
| --- | --- |
| PostgreSQL 16 | Initial migration deployed to a new local cluster and fresh isolated test schemas |
| Backend | TypeScript build and both Node integration scenarios passed |
| Administrator and clerk web | Production build and two Playwright scenarios in installed Chrome passed |
| Flutter | Dart analysis clean, four tests passed using an intercepted Dio transport |
| Android | Debug APK and unsigned release AAB compiled. Release build used https://example.invalid/api/v1/ to avoid any external data processing. It cannot be published or used with a live server. |
| PDF | Rendered Arabic and French A4 reports of 65 fictional requests, three pages each. Inspected table direction, repeated headers, mixed-court columns and footer numbering. |
| Excel and CSV | XLSX import of 500 rows, CSV duplicate preview and skip, XLSX export and distinct credential assertions passed |
| Backups | Encrypted pg_dump restored through archive.cjs into a separate fresh database. Source and restored Request counts both 65. Drill database removed. |
| Supply chain | npm audit reported zero known vulnerabilities in each Node project at time of run. Re-scan lockfiles, images and Flutter dependencies before deployment. |
| Compose | Docker Compose CLI 2.39.4 parsed development and merged production configuration. No Docker engine or Linux container runtime available. |

## Workload
From backend run `npm run load` with development settings and an isolated PostgreSQL instance. A new schema receives the seed and 500 extra fictional lawyers from one XLSX workbook. The import confirmation call including Argon2id hashing took 55.52 seconds. The preview is separate. Then 16 concurrent loops issued 160 authenticated requests over local HTTP from a single administrator session. 128 page requests of up to 25 records and 32 statistics queries against the small seeded request table all succeeded. Observed median 103 ms, p95 418 ms and 113 requests per second. This short test covers neither 500 simultaneous sessions nor sustained write pressure. Concurrent local Android build tasks were active.

## Coverage
- Authentication checks include rejection, first-login replacement, administrator TOTP, rotation, revoked refresh rejection, logout and deactivation.
- Workflow exercises creation of a lawyer, court, departments, two clerks, submission, duplicate retry, conflicting keys, attempted identity override, role and direct resource isolation, optimistic revision control, cancellation, invalid transition, acknowledgment, lawyer status, forwarding, processing, PDF and Excel, reassignment and audit access.
- Web tests cover Arabic login, management dialogs, assignment checkboxes, filtering, PDF download, narrow viewport, French switching, invalidation, clerk routing, daily default and a direct forbidden call.
- Flutter tests cover Arabic and French direction, credential storage and expiration, required fields, failed transport, stable retry key, confirmed receipt, history and navigation from a notification.

## Outstanding acceptance
Provision a clean staging system and approve operational policies. Run Docker builds, actual Linux Chromium sandbox and font checks, proxy and TLS tests, automated backup rotation, failure recovery, independent privacy and security review, extended load and concurrency testing, live Android device tests against staging, and authorized signing. iOS build and distribution remain future work. No public deployment, app store submission or external notification service has been enabled.

## Local workspace
The prepared development cluster uses loopback port 55437. If the workstation restarts, run the following in PowerShell from the project directory, only if this local cluster is stopped.

```powershell
& "C:/Program Files/PostgreSQL/16/bin/pg_ctl.exe" start -D .pg/data -l .pg/server.log -o "-p 55437 -h 127.0.0.1"
```

Start the API and Vite from their respective directories as in the README. To stop this database after closing the local services use pg_ctl stop -D .pg/data. Do not share the .pg directory, backend/.env or accounts.local. They are excluded from source control.
