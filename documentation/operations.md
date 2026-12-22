# Operations and launch gates

## Approval before production
This tool coordinates administrative work. The organization must obtain documented approval of its scope, processing grounds, applicable formalities, provider contracts, hosting and backup locations, any transfers, account verification, retention, rights handling, incident response and access reviews before live processing. Have Algerian counsel and the designated privacy lead review [Law 18-07 as amended by Law 25-11, official gazette no. 48, page 14](https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025048.pdf#page=14) and current regulatory requirements. Software tests do not establish compliance. APPROVAL_ID is an operator assertion referencing the signed decision. Keep judicial acceptance outside this workflow.

Set bilingual organization names, approved logo, support channel, default province, active catalogues, department rules, actions, report columns and signing area. Set data review days after classification. Retention is a review threshold. It never automatically deletes judicial history. Use in-app notices only. Require a new review before adding Firebase or another processor. Keep client devices managed, encrypted and screen locked. Disable browser and mobile diagnostics that could transmit case content.

## Production deployment
Use an approved Ubuntu LTS host. Start performance trials at 2–4 vCPU, 4–8 GB RAM and 50–80 GB encrypted SSD. Restrict SSH, allow only 80/443 publicly, keep the PostgreSQL service on the internal network. Restrict outbound destinations. Use separate development and production servers, secrets and backup vaults. Install trusted Docker Engine and Compose with !override support. Keep line endings LF on shell scripts.

1. Create a restricted deployment directory, copy the tracked project only and set umask 077. Populate .env from .env.example using the organization's secret manager. Generate independent random hex secrets with `openssl rand -hex 32` for POSTGRES_PASSWORD, APP_PASSWORD, MFA_KEY and BACKUP_KEY. Use `openssl rand -hex 48` for JWT_SECRET. POSTGRES_PASSWORD is for database administration. APP_PASSWORD is the isolated application login. Keep a recoverable copy of MFA_KEY for encrypted TOTP enrollment and each backup key version offline. JWT rotation requires renewed authentication. Set BACKUP_DAYS to the approved positive retention and ORIGIN to the exact https browser origin. Supply APPROVAL_ID only after real approval.
2. Obtain a trusted certificate through an approved CA and mount fullchain.pem and privkey.pem under secrets/tls, readable only by the gateway administrator. Renew before expiry and reload Nginx after checking configuration. Verify redirect, TLS chain, HSTS, cookie flags and CSP from a managed client. Do not enable the production stack on a development volume.
3. From the project directory, use the following command prefix in a private operator shell. Run config with --quiet to keep secrets out of logs.

```sh
dc() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }
dc config --quiet
dc build --pull
dc up -d
dc ps
dc exec gateway nginx -t
dc exec api node dist/bootstrap.js
```

Bootstrap refuses a nonempty User table. Run once in a private, non-recorded terminal. Give the sole initial administrator their temporary password and TOTP secret through separate secure channels. Verify time synchronization, enroll an authenticator and change the password. Create an independently controlled second administrator. Never run seed or tests on this host. Restrict Docker and database ownership to authorized operators. The application database account owns migrated objects. For a hardened installation separate the migration owner and grant runtime DML only, with insert/select only on audit records, before admitting real data.

4. Verify /api/v1/health, migrations, first-login flow, assignment isolation, preview and both report directions. Chromium runs with its sandbox enabled. Test user namespaces, shared memory, installed fonts and sandbox support on the approved runtime. Do not disable sandboxing to resolve a startup failure. Restrict browser network egress. Verify backups, restore and audit health. Run concurrent submissions, reassignments and multi-page PDF tests on the target server under realistic demand. Observe CPU, memory, DB pool, storage, 429s, latency and request timeouts. Limit monitor data to operational counters, correlation IDs, status and route templates.
5. For updates, back up and restore-test the existing database, review SQL and test against a sanitized staging copy. The API command runs prisma migrate deploy before startup. Use a maintenance window for incompatible changes. Roll back with an approved compatible image or restore a verified backup into a separate instance. Never reset a live database.

## Recovery
The backup container runs pg_dump in custom format at startup and then every 24 hours after completion. It writes an authenticated AES-256-GCM archive with a fresh IV, atomically publishes the completed file and prunes matching archives older than BACKUP_DAYS. Monitor job failures and newest completed file age. Copy encrypted files to an approved isolated vault and store decryption keys separately. Keep backups private. Never serve the backup volume. Include approval records, external keys and TLS recovery in the continuity plan. Test restore at intervals and after upgrades.

For a manual backup, run `dc exec backup node /scripts/archive.cjs backup /backups/20261222T120000Z.dump.enc` with a fresh UTC filename. To restore, use a separate restricted PostgreSQL 16 environment with pg_dump, pg_restore, createdb and Node. Provide PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and the matching BACKUP_KEY through protected environment injection. The restore operator needs CREATEDB. The normal backup account lacks that permission.

```sh
node scripts/archive.cjs restore /vault/20261222T120000Z.dump.enc restore_drill
psql -d restore_drill -c 'SELECT count(*) FROM "Request"'
```

Restore verifies the authentication tag, creates a new restore_* database and restores in a single transaction. Keep the archive read-only during verification. Check counts, latest references, relations, TOTP decryption, audit immutability, migrations and PDF output before authorized cutover. Revoke restored sessions before reopening service. Quarantine and dispose of failed drill copies under policy.

## Retention and deletion
The authorized records officer reviews retentionDays against record creation dates, legal holds, reports, revisions, notifications, audit obligations and backup expiry. Obtain dual sign-off with an exact scope and ticket. Freeze the affected workflow. Rehearse the approved anonymization or deletion on a restricted copy. A database custodian must prepare a reviewed transaction with explicit IDs, FK-safe order, checks of expected counts, independent approval and an append-only audit entry containing only actor, ticket and counts. Never bypass integrity constraints or erase audit evidence through ordinary interfaces. Verify exports and replicas, record backup expiry and reapply the approved dispositions upon recovery. No automated purge or public delete route exists. Final disposal rules require institutional instructions.

## Android
Use Flutter stable compatible with pubspec.lock, Android SDK, JDK 21 and Gradle. Run flutter doctor, flutter pub get, flutter analyze and flutter test. For a physical device, supply a reachable authorized HTTPS API base URL ending in /api/v1/. Debug emulator cleartext is limited to the debug manifest. The release client refuses ordinary HTTP. Prepare upload credentials outside source control via UPLOAD_STORE (absolute keystore path), UPLOAD_PASSWORD, UPLOAD_ALIAS and UPLOAD_KEY_PASSWORD. Keep the upload key in managed custody. With the approved URL injected as API_URL run the following.

```sh
flutter build appbundle --release --dart-define=API_URL="$API_URL"
```

Verify the AAB signature and package ID dz.khenchela.legal_requests, increment version and build number, check current target SDK requirements and run on representative devices. Prepare approved Arabic and French listings, screenshots using fictional data, privacy policy, data safety disclosure, support channel, reviewer demo access and internal testing. Test upgrades, lost device revocation, interruption during submission, accessibility and font scaling. Publish only after sign-off. iOS scaffolding requires a separate macOS, signing and keychain validation cycle.

## Troubleshooting
- **Login fails** — verify exact origin, account state, web versus mobile role, unused authenticator code and time sync. Wait out the rate window. Use admin reset for lost passwords. Do not change encrypted MFA material outside an approved recovery procedure.
- **No departments** — verify parent activation, current clerk assignments, department-type links and user role. Re-query after a change.
- **Conflict** — reload the current version. For an uncertain submission, retry the original request with the same key and inspect history before creating another one.
- **PDF failure** — verify CHROME, user namespace support, Arabic fonts and memory. Narrow ranges over 5000 items.
- **Import rejected** — export the template again, validate text columns and duplicate policy, and refresh the preview after mapping changes. If the connection failed, review batch history before retrying.
- **Maintenance** — administrators can sign in to turn maintenance off. Verify the database health check separately. Use request correlation IDs for diagnosis. Never send case data, credentials or tokens to support logs.

## Running a retention review
In backend, set REVIEW_ADMIN_ID to the active administrator UUID, REVIEW_TICKET to the approved review identifier and run npm run retention from a protected operator session. The command checks the configured threshold against the last modification date and records the ticket and count. Its output contains internal UUIDs only. Handle this list as restricted operational material. This command performs no deletion.
