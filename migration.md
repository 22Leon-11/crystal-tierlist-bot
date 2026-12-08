# Chat-Übergabe: Crystal Tierlist Discord-Bot

Diese Datei ist eine kurze Übergabe für einen neuen Codex-Chat. Projektordner:

`C:\Users\leonf\Documents\VPrac\Bots\Tierlist\Crystal`

## Arbeitsregeln

- Erst Dateien und aktuellen Stand lesen, dann Änderungen machen. Der Projektstand kann sich seit dieser Übergabe verändert haben.
- Bestehende Command-Architektur beibehalten: Commands liegen einzeln in `commands/` und werden von `commands/index.js` automatisch geladen.
- Nutzertexte und Embed-Texte in `config/messages.yml` und `config/embeds.yml` pflegen.
- Keine Tokens oder Geheimnisse in Chat-Ausgaben, Logs, Doku oder Commits kopieren.
- Keine Commands ausführen, die den Bot bei Discord anmelden, Slash Commands remote überschreiben oder Nachrichten/Kanäle auf Discord verändern, sofern der Nutzer das nicht ausdrücklich verlangt.
- Der Nutzer bevorzugt konkrete Änderungen am Projekt und kurze Antworten auf Deutsch.

## Projektübersicht

- Discord.js v14, CommonJS, Node.js.
- `index.js` lädt `.env` als gemeinsame Konfiguration und jede `.env.<profil>` als eigene Tierlist-Konfiguration. Der Bot soll mehrere Guilds gleichzeitig mit einem Prozess bedienen.
- `config/constants.js` exportiert `loadConstants(env)` und baut pro Profil die Guild-, Channel- und Rollen-Konfiguration.
- Für jedes Profil gibt es eigene Queues, Guild-gebundene Interaction-Handler und eigene persistente Daten: Crystal nutzt `data.json`, andere Profile beispielsweise `data.mace.json`.
- Slash Commands werden pro Profil-Guild registriert. Button-Interactions werden anhand der Guild dem passenden Profil zugeordnet.
- `verification/api.js` bedient profilbezogene Verify- und Recent-Tests-Endpunkte und verwendet jeweils die Datenbank des Profils.
- `storage/database.js` verwaltet die API-freundlichen Userprofile inklusive `userId`, Minecraft-Name, Tier, Kurz-Tier, Region, letztem Server und Test-Zeit.
- `config/texts.js` lädt YAML aus `config/messages.yml` und `config/embeds.yml`.

## Konfiguration

- `.env`: gemeinsame Zugangsdaten (Discord Bot-Token und Verify API Token). Werte sind derzeit eingetragen; niemals ausgeben.
- `.env.crystal`: Crystal-Guild, deren Channels und Rollen.
- `.env.mace`: Mace-Guild, deren Channels und Rollen.
- Beide Profile haben Kommentare zu Variablen und Rollen-Zweck. Die Rollensets sind unterschiedlich; nicht annehmen, dass leere optionale Rollen-IDs Fehler bedeuten.
- `GAME_MODE` identifiziert das Profil in API-Antworten.
- Start erfolgt über `node index.js` oder `npm start`; es sollen alle gültigen `.env.<profil>`-Dateien geladen werden. Nicht mehr pro Start nur ein Profil auswählen.
- API-Token und Server-ID-Werte niemals in die Migration kopieren.

## Vorhandene Commands

`add`, `addtester`, `cdreset`, `close`, `evalpass`, `highcdreset`, `ignchange`, `ignreset`, `leave`, `leavewaitlist`, `next`, `remove`, `removetester`, `signups`, `skip`, `staffonly`, `start`, `stop`, `unverify`, `uuid`.

Der zuletzt angefragte `/tourney`-Bracket-Command wurde auf Wunsch wieder vollständig entfernt (Command, Helper, Handler-Hook und Texte). Nicht erneut hinzufügen, außer der Nutzer fragt danach.

## Kürzliche Features und Kontext

- `/signups open|close`: ändert Signup-Channel-Rechte in der jeweiligen Guild und aktualisiert das Status-Embed. Keine Sticky-Nachricht. Embed-Titel/-Texte sind in `config/embeds.yml` gepflegt.
- `/staffonly <role>`: Auswahl `staff`, `srstaff`, `mod`, `srmod`, `regulator`, `overseer`, `admin`; soll Channel-Overwrites auf `@everyone` plus Staff-Hierarchie begrenzen. `@everyone` darf sehen, Verlauf lesen und reagieren. Gewählte Rolle und höhere Rollen dürfen schreiben und Nachrichten verwalten.
- `/uuid <username>`: Mojang-Abfrage und Embed mit Username, UUID und UUID ohne Bindestriche. Die Werte werden als kopierbare Discord-Codeblöcke angezeigt, wie beim bestehenden Verify-Ablauf.
- Account Verification nutzt `assets/server-address.png`, einen zufälligen `/verify`-Code und eine Ablaufzeit.
- `/unverify` entfernt Minecraft-Verifizierung und Waitlist-Zugriff.
- Enter Waitlist bestimmt die Region aus Discord-Rollen.

## API-Routen

Der aktuelle `verification/api.js`-Stand unterstützt profileigene Routen:

- `POST /api/<profil>/verify`
- `GET /api/<profil>/recent-tests`
- `GET /api/<profil>/queue` oder `GET /api/<profil>/queue?region=EU` liefert aktuellen Queue-Status, Queue-Plätze, Tester, Anzahl und Kapazität.
- `POST /api/<profil>/queue/join` mit `{ "minecraftUsername": "...", "region": "EU" }` reiht einen verifizierten und waitlist-berechtigten Spieler ein.
- `POST /api/<profil>/queue/leave` mit demselben JSON entfernt ihn aus der Queue.
- Ingame-Ticketmanager-Routen (`GET /tiertest/tickets`, `GET /tiertest/options`, `POST /tiertest/select|deselect|close|passeval|skip`) sind in `TIERTEST-API.md` dokumentiert. Sie prüfen verifizierte Minecraft-Namen und wenden bestehende Discord-Rollenregeln an.
- `GET /api/overall/recent-tests` für aggregierte Testergebnisse (falls im aktuellen Code vorhanden)

Alle Routen verlangen `Authorization: Bearer <VERIFY_API_TOKEN>`. Queue-Endpunkte lesen/verändern den Live-RAM-Zustand des Discord-Bots und aktualisieren beim Join/Leave das Queue-Embed. Queues sind aktuell nicht restart-persistent.

Historische Kurzrouten können auf Crystal zurückfallen. Vor API-Änderungen den aktuellen Handler genau lesen und passende Spielmodus-/Profilzuordnung für Website und Minecraft-Plugin erhalten.

## Hinweise und Prüfung

- Es gab zuletzt wiederholt Probleme mit `/staffonly` (Interaktions-Timeouts und zu breite Rollen-Overwrites). Vor Änderungen diesen Command und die Handler-Zuordnung pro Profil besonders genau prüfen.
- `.env.mace` enthält zum Teil optionale, leere Staff-IDs; `loadConstants` leitet manche Command-Rollen aus den Hierarchie- und Extra-Staff-IDs ab.
- Es ist nicht zugesichert, dass `npm test` hilfreiche Tests enthält. Bisherige Änderungen wurden meist mit `node --check`, YAML-Laden und Laden der Commands geprüft. Keine Tests hinzufügen oder ausführen, wenn der Nutzer nicht um Tests/Verifikation bittet.
- Es gab zwischendurch versehentlich leere gemeinsame Token-Felder, aber der aktuelle Arbeitsordner zeigt die Felder inzwischen als gesetzt. Geheimnisse keinesfalls im Chat inspizieren oder wiederholen.

## Einstieg im neuen Chat

1. `migration.md`, `package.json`, `index.js`, `config/constants.js`, `handlers/interactions.js` und die jeweils betroffenen Commands lesen.
2. Workspace-Pfad und `.env.<profile>`-Mehrserverarchitektur bestätigen.
3. Vor einem Discord-API-Eingriff nur Code-/Konfigurationsprüfung machen, außer der Nutzer bittet ausdrücklich um Deploy/Remote-Änderungen.
