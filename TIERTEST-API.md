# Ingame-Ticketmanager API

Diese Endpunkte sind für ein serverseitiges Minecraft-Plugin gedacht. Ersetze `<profil>` durch `crystal` oder `mace`.

Alle Requests brauchen diesen Header:

```http
Authorization: Bearer <VERIFY_API_TOKEN>
Content-Type: application/json
```

Der API-Token muss ausschließlich im Plugin auf dem Server liegen. Gib ihn niemals an Minecraft-Spieler oder den Client weiter. Der Plugin-Code muss `testerUsername` aus dem tatsächlichen Ausführer des Minecraft-Commands übernehmen und darf den Wert nicht frei aus Spieler-Eingaben akzeptieren.

## Verfügbare Commands und API-Aufrufe

### `/tiertest select <player>`

`GET /api/<profil>/tiertest/tickets?testerUsername=<MinecraftName>` listet aktive Tickets, in denen der verifizierte Tester als `testerId` eingetragen ist.

`POST /api/<profil>/tiertest/select`

```json
{
  "testerUsername": "TesterName",
  "playerUsername": "PlayerName"
}
```

Die Auswahl wird pro Profil und Tester im Speicher gehalten. Nach einem Bot-Neustart muss das Ticket erneut ausgewählt werden.
Die Antwort enthält `selected` und ein kompaktes `player`-Objekt mit Minecraft-Name, Region, Ticket-ID und Ticket-Kanal. Das Plugin kann diese Werte sofort in der Chat-Antwort anzeigen.

### Tier-Tab-Completion

`GET /api/<profil>/tiertest/options` liefert die möglichen Aktionen und Tiers. Für `/tiertest close <tier>` verwende `tiers[].value` als Eingabewert und `tiers[].name` als Anzeigenamen. Beispiele sind `ht1` / `High Tier 1` und `lt1` / `Low Tier 1`.

### `/tiertest close <tier>`

`POST /api/<profil>/tiertest/close`

```json
{
  "testerUsername": "TesterName",
  "tierEarned": "ht1"
}
```

Der API-Handler prüft Verifizierung, ausgewähltes Ticket und dieselbe Close-Rolle wie `/close`. Danach ruft er den bestehenden `/close`-Command-Handler mit dem verifizierten Tester als Ausführer auf. Die normalen Rollen-, Rank-, Ergebnis- und Cooldown-Aktionen laufen dadurch wie beim Discord-Command; das Ticket wird nach fünf Sekunden gelöscht.

### `/tiertest passeval`

`POST /api/<profil>/tiertest/passeval`

```json
{ "testerUsername": "TesterName" }
```

Ruft den bestehenden `/evalpass`-Handler auf. Die Aktion ist für High-Tier-Tickets gesperrt.

### `/tiertest skip`

`POST /api/<profil>/tiertest/skip`

```json
{ "testerUsername": "TesterName" }
```

Ruft den bestehenden `/skip`-Handler auf und löscht das Ticket nach fünf Sekunden.

### `/tiertest deselect`

`POST /api/<profil>/tiertest/deselect`

```json
{ "testerUsername": "TesterName" }
```

Entfernt die aktuelle Ticket-Auswahl für diesen Tester.
Die Antwort enthält `deselected` und `player` mit den Daten des zuvor ausgewählten Spielers, damit das Plugin ihn beim Deselect ebenfalls anzeigen kann. Wenn nichts ausgewählt war, kommt `player: null`.

### `/tiertest next`

`POST /api/<profil>/tiertest/next`

```json
{ "testerUsername": "TesterName" }
```

Ruft dieselbe Queue-/Ticket-Logik wie `/next` auf: Der nächste Spieler wird aus der Region-Queue gezogen und ein Discord-Ticket erstellt. Das neue Ticket wird automatisch ausgewählt. Die Antwort gibt den gezogenen Spieler im `ticket`-Objekt und die aktualisierte Queue zurück.

### `/tiertest queue open|close`

`POST /api/<profil>/tiertest/queue/open` beziehungsweise `/api/<profil>/tiertest/queue/close`

```json
{
  "testerUsername": "TesterName",
  "region": "EU"
}
```

`region` ist optional, wenn das verifizierte Discord-Konto genau eine Region-Rolle hat. Open meldet den Tester als aktiv an und veröffentlicht/aktualisiert das Queue-Panel. Close meldet ihn ab; wenn kein Tester mehr aktiv ist, wird die Queue wie beim bestehenden `/stop` geschlossen und geleert.

## Bedingungen und Fehler

- Das Minecraft-Konto muss im jeweiligen Profil über Discord verifiziert sein.
- Der Discord-Account braucht zusätzlich die Tier-Test-Zugriffsrolle `1536445654417801226`. Die Rolle wird bei jeder Ticket-API-Aktion im passenden Guild geprüft. Falls Crystal und Mace unterschiedliche Guild-Rollen verwenden, kann `TIERTEST_ACCESS_ROLE_ID` je `.env.<profil>` gesetzt werden.
- Auf Minecraft-Seite braucht der Spieler `vprac.tiertest` (standardmäßig nur Operatoren; per LuckPerms gezielt vergeben).
- Wenn ein Tester in beiden Profilen aktiv ist, muss er im Spiel zuerst `/tiertest selecttierlist crystal` oder `/tiertest selecttierlist mace` setzen.
- Tickets werden nur für den Tester angeboten, dessen Discord-ID in `activeTickets[ticketId].testerId` gespeichert ist.
- Die API prüft für Close, Evalpass und Skip die vorhandenen Rollenregeln der jeweiligen Discord-Commands.
- `/tiertest next` und Queue open/close verlangen zusätzlich die konfigurierte Start-/Queue-Rolle und eine passende Region-Rolle.
- Discord Slash Commands lassen sich nicht durch einen API-Request so ausführen, als hätte der Tester selbst auf Discord geklickt. Stattdessen ruft der Bot intern dieselbe Command-Logik auf; Tester-ID und Tester-Erwähnung bleiben korrekt. Discords Audit-Log sieht die Bot-Aktion.
- Fehler werden als JSON mit `ok: false` und einem maschinenlesbaren `error` zurückgegeben. Häufige Codes: `tester_not_verified`, `tester_missing_close_role`, `tester_missing_ticket_role`, `tester_missing_start_role`, `tester_missing_region_role`, `tester_queue_not_open`, `queue_empty`, `no_ticket_selected`, `selected_ticket_no_longer_active`, `invalid_tier`, `evalpass_not_allowed_for_high_tier`.
