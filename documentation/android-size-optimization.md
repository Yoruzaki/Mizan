# Android package size, release 1.2.6 (build 9)

## Measured packages

All sizes below are decimal MB (1 MB = 1,000,000 bytes). The baseline is the previously distributed `Mizan-Pilot.apk` (build 8), measured locally. The optimized files are in `mobile-app/build/app/outputs/` and are build outputs, not Git files.

| Package | Bytes | MB | Reduction from baseline |
| --- | ---: | ---: | ---: |
| Baseline debug APK | 170,846,253 | 170.85 | — |
| Release APK, universal | 53,106,501 | 53.11 | 68.9% |
| Release APK, ARM64 | 18,561,978 | 18.56 | 89.1% |
| Release APK, ARMv7 | 16,181,940 | 16.18 | 90.5% |
| Release AAB, all architectures | 51,700,973 | 51.70 | 69.7% |

The APKs are signed with the original pilot certificate so they can update existing direct-install users. The AAB is signed with a new production upload certificate, stored outside Git under `%LOCALAPPDATA%\Mohami\signing`. The bundle signature was verified with `jarsigner`. Its certificate SHA-256 is `21:E7:BC:87:9A:A2:0F:45:AD:80:D7:D4:5A:D1:0C:9A:4A:41:D2:0F:ED:70:B1:7D:4B:6F:19:45:B0:E6:3C:19`. Back up the keystore and its private credential file securely before relying on them for Play releases. Do not upload these private files to Git or a public folder. A Play installation will have a different app signing certificate from the pilot APK, so plan a one-time reinstall for users moving from the pilot to Play.

## Why the old APK was large

ZIP inspection of the old debug APK found a 33.25 MiB compressed `kernel_blob.bin`, three Flutter engine libraries totalling about 104.55 MiB, a 14.96 MiB Vulkan validation library, and 4.35 MiB of compressed Android bytecode. The universal release APK uses smaller release engine libraries and AOT `libapp.so`; the debug snapshot and Vulkan validation library are absent. Its main bytecode file is about 0.27 MiB compressed.

Release builds enable R8 code minification and Android resource shrinking. Flutter tree shook Material icons from 1,645,184 to 7,560 bytes and Cupertino icons from 257,628 to 848 bytes. The Cupertino package remains because the UI library needs its glyphs. Only referenced brand images and required font/license files are declared as Flutter assets. The largest included image is `court.png` at 142,070 bytes; lossy changes would provide negligible package savings.

Flutter's ARM64 code-size profile attributes about 2 MiB of decompressed Dart AOT symbols to `package:flutter` and 1 MiB to `package:material_ui`. The next largest package is `timezone` at about 268 KiB; the app's own Dart code is about 136 KiB. These are symbol-size estimates within `libapp.so`, not additional APK files. Flutter's release engine and compiled AOT library dominate the remaining package, so removing small app assets or plugins would yield little benefit and could remove needed functionality. The detailed local profile is at `%USERPROFILE%\.flutter-devtools\apk-code-size-analysis_01.json`.

## Compatibility and checks

The package ID remains `dz.khenchela.legal_requests`. Both old and new APKs have minimum Android SDK 24. The optimized APKs have build code 9 and the same signing certificate as the old APK, so they are eligible to update compatible pilot installations. Split APKs and the universal APK share build code 9; this keeps the in-app update comparison correct. The APKs are non-debuggable release builds. The production API URL was supplied at build time via `API_URL=https://mohami40.com/api/v1/`.

`flutter analyze` passed. `flutter test` passed all 16 tests, covering secure session handling, login, request validation and submission, history, notification pages and read-all, update checks, Arabic/French layouts, and narrow-screen navigation. The signed x86_64 release APK installed and opened its Arabic login screen on an Android emulator. An in-place upgrade from the original debug APK succeeded on that emulator, with no connection error on launch. Backend and admin-web production builds passed. Real-account authentication, native document handling, and clerk printing still require the running test environment; these are not proven by package inspection or the emulator smoke test.

## Rebuild

Set `UPLOAD_STORE` (absolute keystore path), `UPLOAD_PASSWORD`, `UPLOAD_ALIAS`, and `UPLOAD_KEY_PASSWORD` outside Git before building. Use the **pilot** keystore for both APK commands, then switch those variables to the **Play upload** keystore for the AAB command. Back up the Dart symbol files securely for crash symbolication.

```powershell
cd mobile-app
flutter pub get
flutter analyze
flutter test
flutter build apk --release --split-per-abi --split-debug-info=build/symbols/1.2.6+9 --dart-define=API_URL=https://mohami40.com/api/v1/
flutter build apk --release --split-debug-info=build/symbols/1.2.6+9 --dart-define=API_URL=https://mohami40.com/api/v1/
# Switch UPLOAD_* to the production Play upload key before this command.
flutter build appbundle --release --split-debug-info=build/symbols/1.2.6+9 --dart-define=API_URL=https://mohami40.com/api/v1/
```

The universal APK suits the single direct-download URL. ARM64 and ARMv7 APKs are smaller choices when the download site can select the correct architecture. Never publish one split APK as the only download for all phones. The AAB contains all supported architectures; Google Play delivers device-specific splits after a valid production upload.
