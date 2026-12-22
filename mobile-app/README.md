# ميزان · Lawyer client
Run flutter pub get and flutter test. Use flutter run on an Android emulator with the local API listening on port 3100. Override API_URL with a full base URL including /api/v1/ and the final slash. The production client requires HTTPS.

## Android phone connected by USB

For the local fictional demo, leave the API on 127.0.0.1 port 3100. The default 10.0.2.2 address belongs to the emulator. To rebuild the USB APK from this directory in PowerShell, run

```powershell
flutter build apk --debug --dart-define=API_URL=http://127.0.0.1:3100/api/v1/
if ($LASTEXITCODE -eq 0) {
  Copy-Item -LiteralPath build/app/outputs/flutter-apk/app-debug.apk -Destination build/app/outputs/flutter-apk/Mizan-USB.apk
}
```

1. Enable [USB debugging](https://developer.android.com/studio/run/device) on the phone. Connect it to this trusted PC with a data cable and accept the authorization prompt.
2. Double-click Connect-Mizan-USB.cmd in the parent directory. Choose Y the first time to install the USB build. This replaces the emulator build. Approve installation if prompted.
3. Sign in with a demo lawyer account. Keep the cable connected and the PC awake. Run the helper again after reconnecting and choose N if the USB build is already installed.
4. To diagnose connectivity, open http://127.0.0.1:3100/api/v1/health in the phone browser. Expect ok true and maintenance false. If this fails, run the helper again and check the backend on the PC. If this works but the app cannot connect, choose Y to reinstall the USB build.

The helper uses [ADB reverse](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) for port 3100. No public server or LAN firewall exception is needed. Disconnect and turn off debugging after testing. For remote use, rebuild against the organization's approved HTTPS service.

See [operations](../documentation/operations.md) for release signing and [verification](../documentation/verification.md) for test scope. This application uses in-app notifications. It sends no case information to an external push or analytics service. Never replace the demo endpoint with a live endpoint without institutional approval.
