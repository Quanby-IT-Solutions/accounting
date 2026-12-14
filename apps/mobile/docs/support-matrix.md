# Support matrix

Agreed in PRD D13 and recorded here by FND-2 (guide §9 stage A).

| Platform | Minimum                | Enforced by                                                                               | Why this floor                                                                       |
| -------- | ---------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Android  | **Android 9 (API 28)** | `minSdk = 28` in `android/app/build.gradle.kts`                                           | Hardware-backed Android Keystore for the SQLCipher key and the session cookie store. |
| iOS      | **iOS 15**             | `IPHONEOS_DEPLOYMENT_TARGET = 15.0` (Xcode project) and `platform :ios, '15.0'` (Podfile) | Current Keychain behaviour for the cookie store and local keys.                      |

Devices below the floor can't install the app from the stores. Nothing is promised for them.

## Toolchain

| Item                         | Version                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| Flutter                      | stable channel; Dart SDK `^3.9.2` (`pubspec.yaml`)         |
| Android target / compile SDK | Flutter's current `targetSdkVersion` / `compileSdkVersion` |

## Test devices

Every acceptance criterion passes on **Android and iOS** against the sandbox (PRD). Use at least:

| Run               | Device                                                                                |
| ----------------- | ------------------------------------------------------------------------------------- |
| Floor             | Android 9 (API 28) emulator; iOS 15 simulator                                         |
| Current           | The latest Android emulator image; the latest iPhone simulator                        |
| Performance (PRD) | A mid-range Android phone over 4G: dashboard and invoice register first page in ≤ 2 s |

## Changing the floor

Raising either minimum drops users who can no longer update, so it needs a PRD decision (D13) first. Then change the build setting, this file, and the store listings together.
