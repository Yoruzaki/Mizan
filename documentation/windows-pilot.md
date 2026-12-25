# Temporary Mizan pilot on Windows

The pilot now contains a lawyer contact directory imported at the operator's request from a partially recovered local workbook. It has 353 active lawyer accounts and no requests as of the replacement. Anyone with the URL can see the login screen, but there is no public sign-up. Give each lawyer only their own private invitation sheet and deactivate access when testing ends. Administrator OTP stays enabled. Do not enter real judicial cases until hosting, retention and processing have been approved.

## Local services

The current pilot is published at https://mohami40.com. Download its Android build from https://mohami40.com/downloads/Mizan-Pilot.apk. The previous hostname, https://mizan.auresnix.com, remains available for already-installed Android clients during migration. The Android download is a debug build. Build artifacts, the private invitation PDFs and credentials are excluded from Git.

The pilot court catalog follows the [Khenchela court council's venue list](https://cour-khenchela.mjustice.dz/): five courts and the Aïn Touila branch. The [council description](https://cour-khenchela.mjustice.dz/%D8%A7%D9%84%D8%AA%D8%B9%D8%B1%D9%8A%D9%81_%D8%A8%D8%A7%D9%84%D9%85%D8%AC%D9%84%D8%B3) also mentions the Babar branch as awaiting installation; it is present but inactive, so lawyers cannot select it. The Court of Assizes page is not modeled as a separate intake venue. Confirm the authorized operational list before handling real requests.

On the current pilot PC, the `Mizan Pilot Online` scheduled task starts the database, both hostname-specific API processes and tunnel when the pilot's Windows user signs in. If that task is unavailable, open Start-Mizan-Online.cmd from this repository. The PC must be on and signed in for the mobile app to connect. The app requires an internet connection and a pilot account. Local development accounts and sessions belong to a separate database.

Use PowerShell 7 in the repository root. The pilot uses Node, PostgreSQL 16 and Chrome on this PC. It reads the compiled files from `backend/dist` and `admin-web/dist`. Stop the pilot before replacing either build. The separate pilot database listens on 127.0.0.1 port 55439. The legacy and new hostname-specific APIs listen on 127.0.0.1 ports 3186 and 3187 respectively. Keep the PC awake and connected while testers use it.

Run each command in its own process as shown. The first preparation creates a private PostgreSQL cluster, runs migrations and creates starter accounts. Subsequent preparations apply pending migrations. A missing account file on a populated installation requires recovery, not reseeding. Never rerun the seed on the current directory.

```powershell
pwsh -NoProfile -File scripts/pilot.ps1 Prepare
pwsh -NoProfile -File scripts/pilot.ps1 Start -Domain pilot.invalid
node scripts/check-pilot.cjs pilot.invalid
pwsh -NoProfile -File scripts/pilot.ps1 Status
pwsh -NoProfile -File scripts/pilot.ps1 Stop
```

`pilot.invalid` is reserved here for internal checks before a tunnel is configured. The test requests stay on loopback and simulate the proxy headers. Run the additional `--initial` check only on freshly generated accounts before changing any passwords. It signs in locally with two test accounts, signs out and verifies that a password alone cannot sign in as administrator.

The operator directory `%LOCALAPPDATA%\MizanPilot` contains the private database, keys, run logs and `accounts.local`. Keep this directory out of source control, web assets, shared drives and support messages. The accounts file contains initial temporary credentials, including the administrator enrollment secret. Enroll the administrator privately and give testers only their own credentials. The first login requires a password change. Keep the enrollment secret separate from the password and remove obsolete initial credentials after enrollment. Preserve the account file as an empty JSON array once all temporary credentials have been retired.

## Connecting an approved hostname

Use a separate named tunnel for this pilot. Do not edit the configuration of other tunnels. Route the legacy hostname to `http://127.0.0.1:3186` and mohami40.com to `http://127.0.0.1:3187`. Each application process expects its configured host, the visitor protocol in `X-Forwarded-Proto` and the client address in `CF-Connecting-IP`. Leave the database, the development API, the Vite server and local admin trial offline. Never forward their ports.

For Cloudflare, follow the [locally managed tunnel guide](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/create-local-tunnel/) with an independent tunnel UUID and credentials. Place the pilot configuration in `%LOCALAPPDATA%\MizanPilot\tunnel.yml`. Use the actual hostname and credential path in place of the examples.

```yaml
tunnel: YOUR-PILOT-UUID
credentials-file: 'C:\path\to\YOUR-PILOT-UUID.json'
ingress:
  - hostname: mizan.auresnix.com
    service: http://127.0.0.1:3186
  - hostname: mohami40.com
    service: http://127.0.0.1:3187
  - service: http_status:404
```

Validate the ingress and confirm there is no conflicting DNS record before creating the route. With this file present, Start launches the dedicated connector. Stop shuts it down before stopping the pilot API and database. Status reports local processes only. After reboot or sign-out check Status before restarting.

The mohami40.com registrar is Squarespace (purchased through Google Workspace). Its nameservers are `desi.ns.cloudflare.com` and `milan.ns.cloudflare.com`. In Cloudflare, the apex and `www` use proxied CNAME records to the dedicated tunnel; an enabled redirect sends `www` to the apex. The Google Workspace MX, SPF and DKIM records remain DNS-only, as does `_domainconnect` for Squarespace. Cloudflare DNSSEC is enabled and the matching DS record was added at Squarespace; allow time for DNSSEC validation to complete. Cloudflare redirects HTTP to HTTPS and requires at least TLS 1.2. Public HTTPS, API health, Android download and mail DNS checks passed with a resolver using Cloudflare's nameservers. Other resolvers may still show the former Squarespace parking page during propagation.

Squarespace currently requires verification of the domain registration email within 15 days of purchase to prevent suspension. The domain owner must open the verification message and complete that step. The DNS switch does not complete this registration requirement.

```powershell
pwsh -NoProfile -File scripts/pilot.ps1 Start -Domain mizan.auresnix.com -NewDomain mohami40.com
node scripts/check-pilot.cjs mizan.auresnix.com 3186
node scripts/check-pilot.cjs mohami40.com 3187
```

Verify the public HTTPS certificate and health endpoint, dashboard assets, authentication, denial of anonymous access to private resources and the absence of a local trial. Then build the phone client with `--dart-define=API_URL=https://pilot.example.com/api/v1/` and check it over mobile data with USB disconnected. Changing the server address requires a new build and a new sign-in. No access tokens belong in the APK.

## Retirement or migration

Stop the connector and retire the pilot DNS record and tunnel when testing ends. Remove the `Mizan Pilot Online` scheduled task when retiring this PC. Use the [deployment and backup guide](operations.md) for approved infrastructure. Create a fresh production database and new keys. Do not promote pilot credentials or trial settings to production. This temporary pilot does not configure an automated backup service. A local pre-replacement database backup is stored in the restricted pilot operator directory; arrange approved encrypted backups before using the directory operationally.
