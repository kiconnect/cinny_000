# KI-Connect als App (Android und iPhone)

Cinny wird mit Capacitor als App verpackt. Der fertige Bau liegt in der App; sie lädt die Oberfläche nicht
von einer Webadresse. Android und iPhone packen denselben Bau ein.

|                  |                                                           |
| ---------------- | --------------------------------------------------------- |
| Kennung, Name    | `at.kiconnect.app`, „KI-Connect“                          |
| Einstellungen    | `capacitor.config.ts`                                     |
| Android-Projekt  | `android/`                                                |
| iPhone-Projekt   | `ios/` (Swift-Pakete, kein CocoaPods)                     |
| App-eigener Code | `src/app/kiconnect/native/`, `src/app/kiconnect/account/` |

## Was in der App anders ist als im Browser

- **Bauziel:** `KICONNECT_TARGET=app` schaltet den Hash-Router ein und baut nach `dist-app-<dev|prod>`. Ohne
  Hash-Router findet die eingepackte Seite Adressen wie `/login/dev.kiconnect.at` nicht.
- **Anmeldung und Abmeldung** laufen im Browserfenster des Geräts, damit Passkeys wie gewohnt funktionieren.
  Zurück in die App führt `at.kiconnect.app://login?loginToken=…` (Android: Intent-Filter im Manifest,
  iPhone: `CFBundleURLTypes` in `Info.plist`).
- **Aufrufe ans Portal** gehen in der App über `CapacitorHttp`, weil das Portal als Herkunft nur die
  Web-Adresse von Cinny zulässt.
- **Benachrichtigungen:** Web-Push gibt es in der App nicht. Geräte-Push (APNs, FCM) fehlt noch.

## Bauen

Die Capacitor-Befehle brauchen Node 24 oder neuer.

```sh
# 1. Oberfläche für die App bauen (dev; für prod KICONNECT_APP_ENV=prod und die prod-Umgebung)
KICONNECT_TARGET=app NODE_OPTIONS=--max_old_space_size=4096 npm run build

# 2. Bau in die App-Projekte übernehmen
npx cap sync

# 3a. Android (JDK 21, Android-SDK; Pfad in android/local.properties)
cd android && ./gradlew assembleDebug

# 3b. iPhone (am Mac mit Xcode), hier für den Simulator
cd ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

`npx cap sync` schreibt den Bau nach `android/app/src/main/assets/public` und `ios/App/App/public`. Beide
Ordner stehen nicht im Repository.

## Rezeptanforderung und Konto löschen

- Das Formular der Rezeptanforderung ist fest eingebaut; der Bot kann Schritte, Felder und Texte als
  Beschreibung mitschicken. Siehe `src/app/features/room/MEDICATION_FORM.md`.
- „Konto löschen“ (Einstellungen, nur Patienten) stellt einen Antrag an
  `POST <portalUrl>/api/user/account-deletion-request` und merkt den Stand in den Kontodaten
  `io.kiconnect.account_deletion_request`.
