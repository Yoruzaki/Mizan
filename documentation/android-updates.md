# Android updates during the pilot

Install منصة المحامي 1.2.5, build 8, from https://mohami40.com/downloads/Mizan-Pilot.apk. Android keeps the application data when a compatible update is installed over the current app. This build uses mohami40.com; users must sign in again after the server address changes.

The former Mizan hostname has been retired at the operator's request. Builds that still use that hostname cannot check for updates; install build 8 from the direct link above.

The app checks for a newer build when it opens and when it returns to the foreground after 30 minutes. A banner offers the download. The profile screen also provides a manual check and release notes. Failed automatic checks leave the app usable. Notifications arrive while the app is open or resumes.

Download opens the phone browser. Open the downloaded APK and approve Android’s installation prompt. Android may request permission to install apps from that browser. The update takes effect after installation and reopening منصة المحامي.

## Publish from this Windows pilot server

1. Increase the version and build number in `mobile-app/pubspec.yaml`. Every update needs a higher build number.
2. Build a **release** APK with the existing pilot certificate and online API address. Set `UPLOAD_STORE`, `UPLOAD_PASSWORD`, `UPLOAD_ALIAS`, and `UPLOAD_KEY_PASSWORD` in the local PowerShell session. Do not commit the keystore or its passwords. The universal APK is required for the single public download link; ABI-specific APKs can be offered as separate downloads.

```powershell
Set-Location mobile-app
flutter build apk --release --dart-define=API_URL=https://mohami40.com/api/v1/
Set-Location ..
pwsh -File scripts/publish-android.ps1 -ApkPath mobile-app/build/app/outputs/flutter-apk/app-release.apk -NotesAr "تحسينات التطبيق" -NotesFr "Améliorations de l’application"
```

The command verifies the application ID, increasing build number and matching signing certificate, replaces the hosted APK, and announces its version through the backend. It serializes concurrent command invocations and restores the previous APK if the database publication fails. The command uses this PC’s existing pilot configuration. Existing pilot installations use a debug certificate; a release-mode APK signed with that same certificate can update them, but Google Play will not accept that certificate for publishing.

## Administrator controls

Open Settings → Mises à jour Android to edit the published version, build number, download URL and Arabic/French notes. The fields must match the APK actually hosted at the URL. Save with “Annoncer cette mise à jour” enabled to offer the update, or disable it to pause announcements. The dashboard supports an APK hosted at another approved HTTPS URL. Upload the file there before announcing it.

The download URL for printed access sheets is configured separately in the general Settings section. Keep both links aligned when moving the download to a new server.

The metadata endpoint `/api/v1/settings/android-release` is publicly readable so updates can be checked before login. It exposes only release metadata. Publishing through the API requires an administrator session and creates an audit event.

A separate production upload key now exists under `%LOCALAPPDATA%\Mohami\signing` for Google Play AAB builds. Keep its keystore and private credentials backed up and outside Git. Keep the application ID. Google Play cannot directly update the pilot installations when the app signing certificate differs; moving those users to Play requires a one-time reinstall and sign-in. The Windows publishing command is specific to the current PC deployment and must continue to use the pilot certificate.
