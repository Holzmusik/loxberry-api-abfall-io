# Provider-Vertrag

Ein **Provider** ist eine Datenquelle für Abfuhrtermine (abfall.io, AWIDO, hausmuell.info …).
Dieses Dokument beschreibt die Schnittstelle zwischen dem Plugin-Kern und einem Provider.
Die Typen stehen in [`src-ts/lib/providers/types.ts`](../src-ts/lib/providers/types.ts), die Prüfung in
[`test-ts/providers/contract-harness.ts`](../test-ts/providers/contract-harness.ts).

Stand: Vertragsversion `PROVIDER_API_VERSION = 1`. Phase 1 abgeschlossen: alle fünf bestehenden Provider haben einen Adapter
in `src-ts/lib/providers/` und bestehen den Contract-Test. Kern und Oberfläche nutzen die Adapter noch nicht.

## Aufgabenteilung

| Plugin-Kern | Provider |
|---|---|
| Cron, Abrufintervall, Zufallsverzögerung, Wiederholversuche | Kommunikation mit dem Upstream (HTTP, Parsing) |
| Cache, ICS-Auswertung, Kategorienfilter | Adressauswahl als Folge von Schritten |
| MQTT, JSON- und Loxone-Ausgabe, Log | Kalender als ICS-Text zurückgeben |
| Config-Datei, Migration | eigenen Zustand prüfen (`sanitize`) |
| Oberfläche: Schritte anzeigen, Karte, Ortssuche | Anzeigename des Standorts (`label`) |
| Texte der Oberfläche | Fehler mit Fehlercode melden |

**Regeln**

- Im Kern steht kein `if (provider === "…")`. Der Kern holt Provider nur über die Registry
  ([`providers/registry.ts`](../src-ts/lib/providers/registry.ts)).
- Ein Provider importiert nichts aus Oberfläche, Cache, MQTT oder Config-Datei.
- Nur echte Plattformen werden Provider (ein System für viele Betreiber, z. B. AWIDO, Jumomind, ICS).
  Einzelne Betreiber mit eigenem Kalendersystem werden nicht als Sonderweg nachgebaut.
- Keine Umgehung von Schutzmaßnahmen: Bindet ein Betreiber seinen Zugang an die eigene Webseite oder App,
  wird das respektiert (keine vorgetäuschte Herkunft, keine aus Apps gezogenen Schlüssel).

## Ablauf der Adressauswahl

```
start(hint?) ──► Step "choose"/"form" ──► next(state, pick) ──► … ──► Step "done"
```

- `start(hint)` liefert den ersten Schritt, meist die Liste der Betreiber.
  Mit `hint.operator` (Klick auf „Übernehmen“ in der Karte) darf der Provider diesen Schritt überspringen.
- `next(state, pick, hint)` bekommt den **ganzen** bisherigen Zustand und die letzte Auswahl.
  Keine Seiteneffekte, kein gespeicherter Zwischenstand im Provider. Gleiche Eingaben ergeben den gleichen Zustand.
- `hint.place` (Ort aus der Kartensuche, bei Ortsteilen mit `municipality`) darf zur Vorauswahl genutzt werden,
  wenn genau ein Eintrag passt. Sonst die Liste normal zeigen.
- Jeder Schritt enthält den aktuellen `state`. Die Oberfläche speichert erst bei `done`.
- Eine Option kann `data` mitbringen (z. B. eine Gebiets-ID, die der Upstream mit dem Listeneintrag liefert).
  Kern und Oberfläche geben sie beim Auswählen unverändert zurück.
- `kind: "error"` gibt es nur in der Adressauswahl. Beim Abruf wirft der Provider `ProviderError`.

## Zustand (`ProviderState`)

- JSON-fähig, für den Kern undurchsichtig.
- Enthält IDs **und** Anzeigenamen, damit der Provider geänderte IDs über die Namen neu finden kann.
- `sanitize(input)` prüft alles, was von außen kommt (Oberfläche, CLI, Config-Datei): unbekannte Felder weg,
  keine Steuerzeichen, Formate prüfen. Bei unbrauchbarer Eingabe ein leerer Zustand oder `ProviderError("INVALID_STATE")`.
- `isComplete(state)` ist erst wahr, wenn `fetch()` damit einen Kalender holen kann.
- `label(state)` ist der Standort für Status und Ausgaben, z. B. „Meiningen, Hauptstraße 1“. Keine Schlüssel darin.

## Abruf

```ts
fetch(state, { now, log, signal?, http? }) → { ics, state?, meta? }
```

- Liefert ICS-Text. Plattformen, die Terminlisten liefern, wandeln sie mit `pickupsToIcs()` um.
- Hat sich beim Abruf etwas am Zustand geändert (neu aufgelöste IDs, gemerkte Abfallarten),
  kommt der neue Zustand in `state` zurück. Der Kern speichert ihn.
- Fehler als `ProviderError` mit Code:

| Code | Bedeutung | Kern macht daraus |
|---|---|---|
| `NO_DATES` | erreichbar, aber keine kommenden Termine | Status `no_future_dates`, kein Fehler |
| `NOT_FOUND` | Adresse/Betreiber gibt es nicht mehr | Fehler, Hinweis „Adresse neu wählen“ |
| `KEY_REJECTED` | Schlüssel abgelehnt oder an Betreiber-Webseite gebunden | Fehler, Hinweis „Region neu wählen“ |
| `UPSTREAM_CHANGED` | Antwort hat ein unerwartetes Format | Fehler |
| `RATE_LIMITED`, `NETWORK` | vorübergehend | Wiederholung mit Backoff |
| `INVALID_STATE` | Zustand unbrauchbar | Fehler, Hinweis „Adresse neu wählen“ |

## Config-Datei

- Neue Provider speichern ihren Zustand unter `providers.<id>`.
- Die fünf Provider von vor dem Vertrag (abfall.io, hausmuell.info, Müllabfuhr Deutschland, AWIDO, Abfuhr-Wecker)
  haben eine `legacy`-Brücke: Sie lesen **und schreiben** weiter ihre alten Felder (`location` + `service_key`,
  `hausmuell`, `muellabfuhr`, `awido`, `offizium`). So versteht auch eine ältere Plugin-Version
  eine Config, die eine neuere gespeichert hat (Zurückgehen auf eine alte Version bleibt möglich).

## Karte

Welche Betreiber welche Kreise abdecken, steht pro Provider in `data/coverage/<id>.json`:

```json
{ "provider": "<id>", "operators": [{ "key": "<wie LocationHint.operator>", "title": "…",
  "areas": [{ "ags": "<Kreisschlüssel>", "part": ["nur diese Gemeinden"] }] }] }
```

`npm run build:coverage` fügt die Dateien zu `webfrontend/htmlauth/region-coverage.json` zusammen (die Karte lädt nur
diese). Ein Test schlägt fehl, wenn die zusammengefügte Datei nicht aktuell ist. `key` muss ein Betreiber sein, den der
Provider über `hint.operator` annimmt, und `operatorKey()` muss ihn für eine gespeicherte Adresse zurückgeben.

## Neuer Provider: Checkliste

1. `src-ts/lib/providers/<id>.ts` implementiert `Provider`.
2. Eintrag in `PROVIDERS` in `providers/registry.ts`.
3. Aufgezeichnete Antworten in `test-ts/providers/fixtures/` (nur öffentliche Beispieladressen),
   eingetragen in `CONTRACT_FIXTURES`. Der Contract-Test läuft dann automatisch und schlägt fehl, wenn sie fehlen.
4. Abdeckung in `data/coverage/<id>.json`, dann `npm run build:coverage`.
5. Zeile in der Providertabelle der README.

Kern, Oberfläche und CLI müssen dafür nicht geändert werden (ab Phase 2; bis dahin laufen die fünf
bestehenden Provider noch über ihre eigenen Oberflächenteile).

## Was der Contract-Test prüft

- gültiger `info`-Block,
- `sanitize()` entfernt Fremdfelder, Steuerzeichen und Pfade und macht aus Müll keinen vollständigen Zustand,
- `start()` → `next()` führt mit den Testdaten bis `done`, vorher ist `isComplete()` falsch,
- der fertige Zustand übersteht Speichern und erneutes `sanitize()`, gleiche Auswahl ergibt gleichen Zustand,
- `label()` ist nicht leer und enthält nichts, das wie ein Schlüssel aussieht,
- `fetch()` liefert ICS mit Terminen und lehnt einen unvollständigen Zustand mit `ProviderError` ab,
- keine Anfrage ohne aufgezeichnete Antwort (Unit-Tests laufen ohne Netz).

Zusätzlich prüft `test-ts/providers/legacy-bridge.spec.ts` für die fünf alten Provider, dass eine über die
Brücke geschriebene Config vom heutigen Kern (`isLocationComplete`, `locationLabel`) gelesen wird.

## Testdaten aufnehmen

```
npx tsx scripts/record-contract-fixture.mts <provider> <name> "<Titel>" [--operator KEY] [--place NAME|GEMEINDE] AUSWAHL...
```

`AUSWAHL` ist `#<index>` oder ein exakter Eintragsname, eine pro Liste. Das Skript geht die Auswahl einmal live durch
(nur wenige Abrufe), zeichnet alle Antworten samt Anfrage-Inhalt auf und schreibt
`test-ts/providers/fixtures/<provider>.<name>.json`. Sehr große Antworten werden auf das Nötige gekürzt
(siehe `TRIMMERS`). Eine weitere Testdatei kann die Antworten einer anderen mit `routesFrom` mitbenutzen.

## Phasen

0. Vertrag, Registry, Contract-Test (erledigt).
1. Dünne Adapter um die fünf bestehenden Provider, ohne deren Innenleben umzuschreiben (erledigt).
2. Generischer ICS-Provider auf einem **zusätzlichen** generischen Oberflächenpfad (erledigt: `providers/ics.ts`,
   Kernpfad für Provider ohne Altbrücke, CLI `provider_info|provider_step|provider_save`, ajax `provider_*`,
   allgemeiner Renderer in `index.php`, Karte: graue Kreise → „Kalender-Link eintragen“).
3. Jumomind (inkl. MyMüll), AbfallNavi und Lobbe auf demselben Pfad (erledigt).
4. Die fünf alten Oberflächenteile auf den generischen Pfad umziehen (erledigt: alle Datenquellen laufen über einen
   Renderer; `provider_current` liefert die gespeicherte Adresse, `operatorKey()` den Betreiber für „Ändern“ und Karte).
5. Abdeckung pro Provider in `data/coverage/<id>.json`, zusammengeführt per `npm run build:coverage` (erledigt).
