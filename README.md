# loxberry-api-abfall-io

<p align="center">
  <img src="icons/icon_256.png" alt="Abfall.io LoxBerry plugin icon (wheelie bin and calendar)" width="128" height="128" />
</p>

[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://www.conventionalcommits.org/en/v1.0.0/)
[![semantic-release](https://img.shields.io/badge/semantic--release-e10079?logo=semantic-release&logoColor=white)](https://github.com/semantic-release/semantic-release)
[![Commitlint](https://img.shields.io/badge/commitlint-config--conventional-blue)](https://commitlint.js.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](./package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](./tsconfig.json)
[![Playwright](https://img.shields.io/badge/Playwright-e2e-45ba4b?logo=playwright&logoColor=white)](./test-e2e/)
[![LoxBerry](https://img.shields.io/badge/LoxBerry-3.x-2d2d2d)](https://wiki.loxberry.de/)

> **Independent fork.** Originally based on [spid3r/loxberry-api-abfall-io](https://github.com/spid3r/loxberry-api-abfall-io)
> by Thorsten Wolf - thanks for the groundwork (build and release tooling, tests, MQTT/Loxone output, status page).
> This fork goes its own way: nine data sources behind one provider contract, a clickable region map with place search,
> a generic calendar-link source and an early warning when the known dates run out. It is maintained separately by
> S.Ludwig ([@Holzmusik](https://github.com/Holzmusik)) -
> please report problems and questions in the [issues of this fork](https://github.com/Holzmusik/loxberry-api-abfall-io/issues),
> not upstream. Releases: [Holzmusik/loxberry-api-abfall-io/releases](https://github.com/Holzmusik/loxberry-api-abfall-io/releases);
> the plugin's auto-update follows `release.cfg` on branch `fork`.

LoxBerry 3 plugin that retrieves waste-collection schedules straight from your waste operator's public calendar
and exposes them as JSON, flat-text (Loxone) and MQTT topics. The **Location** tab shows a map of Germany with every
district a data source covers — click your district (or search your town) and take over the operator.

| Data source | Coverage (December 2026) | Address selection |
|---|---|---|
| [api.abfall.io](#apiabfallio) (AbfallPlus) | 41 regions in Germany plus Holding Graz (e.g. Westerwald, Traunstein, Rhein-Neckar, Kitzingen, Ostallgäu, Rottweil, Berlin recyclables) | region → (Gemeinde) → (Ortsteil) → street → (house number); legacy and v3 API |
| [hausmuell.info](#hausmuellinfo-portals) (ATURIS) | 6 portals: Schmalkalden-Meiningen, Suhl, Eichsfeld, Wartburgkreis, Börde, Wesel | portal → Ort → (Ortsteil) → (Straße) → (Hausnummer) |
| [Müllabfuhr Deutschland](#müllabfuhr-deutschland) | 7 districts: Hildburghausen, Weimarer Land, Sömmerda, Wittenberg, Burgenlandkreis, Dessau-Roßlau, Saalekreis (list read live) | district → Ort → (Ortsteil) → (Straße) |
| [AWIDO](#awido) (cubefour) | 50 districts/towns, mostly Bavaria (e.g. Haßberge, Schweinfurt, Coburg, Rosenheim), also Hesse, Thuringia (incl. Schmalkalden-Meiningen), Baden-Württemberg | operator → Ort → Straße/Bereich → (Hausnummer) |
| [Abfuhr-Wecker](#abfuhr-wecker-offizium) (offizium) | Landkreis Rhön-Grabfeld | district → Gemeinde → Ortsteil |
| [Jumomind / MyMüll](#jumomind--mymüll) | 22 operators, e.g. Altötting, Barnim, Celle, Harz, Höxter, Uckermark, Wolfenbüttel; via MyMüll towns in Paderborn, Leer, Friesland, Darmstadt, Flensburg … | operator → place → (street) → (house number) |
| [AbfallNavi](#abfallnavi-regio-it) (regio iT) | 27 operators, e.g. Nürnberg, Aachen, Solingen, districts Pinneberg, Heinsberg, Viersen, Unna, Lippe, Warendorf, Gütersloh | operator → (place) → street → (house number) |
| [Lobbe App](#lobbe-app) | Sauerland, Märkischer Kreis, Höxter/Paderborn, Waldeck-Frankenberg | federal state → place → street |
| [Calendar link (ICS)](#calendar-link-ics) | any operator that offers a calendar subscription | one link (`https` or `webcal`, `{YEAR}` for yearly links) |

Steps in parentheses only appear where the operator needs them. All sources run through the same parser, category
filter, cache, Loxone and MQTT output. The map currently colours **156 of 401 districts**.

**Disclaimer (read this):** This project is **not** official and **not** endorsed by the operators of any of these
services (api.abfall.io / AbfallPlus, hausmuell.info / ATURIS, portal.muellabfuhr-deutschland.de, AWIDO / cubefour,
Abfuhr-Wecker / offizium, Jumomind / MyMüll, AbfallNavi / regio iT, Lobbe App) or by the waste operators, and **there is no support obligation** from them or from the
maintainers. It is a **community best-effort** tool using **publicly accessible** interfaces, with a **minimum
6-hour** interval between scheduled fetches to avoid placing unnecessary load on upstream servers. The services may
**change or stop at any time**; your operator's own information always prevails. Full text:
**[DISCLAIMER.md](./DISCLAIMER.md)** (German and English).

## Table of contents

- [Features](#features)
- [Screenshots (admin UI)](#screenshots-admin-ui)
- [Data sources](#data-sources)
  - [api.abfall.io](#apiabfallio) · [hausmuell.info](#hausmuellinfo-portals) · [Müllabfuhr Deutschland](#müllabfuhr-deutschland) · [AWIDO](#awido) · [Abfuhr-Wecker](#abfuhr-wecker-offizium) · [Jumomind / MyMüll](#jumomind--mymüll) · [AbfallNavi](#abfallnavi-regio-it) · [Lobbe App](#lobbe-app) · [Calendar link (ICS)](#calendar-link-ics)
- [Which data source do I need?](#which-data-source-do-i-need)
- [Public help page](#public-help-page-and-languages)
- [Installation](#installation)
- [Configuration](#configuration)
- [JSON format](#json-format)
- [Architecture](#architecture)
- [Building & development](#building--development)
- [Runtime compatibility](#runtime-compatibility)
- [Best-practice alignment](#best-practice-alignment)
- [License](#license)

## Features

- **Admin UI in German and English** — language from **Language** dropdown, `?lang=de` / `?lang=en`, cookie, plugin config, LoxBerry system language, `Accept-Language`; default **German**. **Status** tab includes a short “how to use” block. Page is **embedded in the LoxBerry shell** like other plugins.
- **Nine data sources** (see table above) behind one [provider contract](./docs/provider-contract.md); every source is
  operated the same way on the **Location** tab: click-through lists with a filter field for every step.
- **Region map** with all districts (official BKG boundaries): green = covered, light green = only some municipalities,
  orange outline = your saved address. **Place search** for districts, towns and villages (~48,000 names); a searched
  town is preselected in the address steps after **take over**.
- **Early warning** when the known dates run out (`calendar_end`, `calendar_days_left`, `calendar_expiring` via MQTT and
  `loxone.php`, card *Termine bekannt bis* on the Status tab) — e.g. the operator has not published the next year yet.
- **Next year included:** every source also fetches the following year's dates once the operator has published them,
  so there is no gap at the turn of the year.
- **Robust names:** prefixes like "verschobene Abholung:" are folded into the base category, mixed UTF-8/Latin-1
  feeds are repaired, and switching operator clears the (operator-specific) category filter. Weekday names follow the
  plugin language, else the LoxBerry system language.
- **Cron** (hourly at minute 17): `fetch.cjs` respects a **minimum interval** (default **6 h**, up to 168 h) plus **fuzz** (default ±30 min) so many boxes do not hit the API at the same instant.
- **JSON** via admin/ajax; optional **JSON snapshot** from `plugins/.../index.php?format=json`; Loxone **flat text** from `webfrontend/html/loxone.php`.
- **Icons:** `icons/icon_*.png` (labelled) → `/system/images/icons/abfallio/`; admin header uses `webfrontend/htmlauth/icon_64.png` (glyph from `icon_source_without_text.svg`). `ICON=icon_64.png` in `plugin.cfg`.
- Optional **category filter** and **MQTT** (LoxBerry broker auto-detect from `general.json`, topic prefix, retain, QoS 1).

## Screenshots (admin UI)

The repo ships **German** admin previews under `docs/wiki-assets/` (JPEG); addresses are replaced by placeholders
before capture. They are captured **automatically** with Playwright against a real appliance — see **`npm run wiki:screenshots`** and [`scripts/generate-wiki-screenshots.mjs`](./scripts/generate-wiki-screenshots.mjs) (needs `.env` with base URL and credentials; same assets feed `npm run wiki:build` → LoxWiki).

<p align="center"><strong>Status</strong></p>
<p align="center"><img src="docs/wiki-assets/abfallio-status-de.jpg" alt="Abfall.io plugin: Status tab (German)" width="820" /></p>
<p align="center"><strong>Standort / Location</strong></p>
<p align="center"><img src="docs/wiki-assets/abfallio-location-de.jpg" alt="Abfall.io plugin: Location tab (German)" width="820" /></p>
<p align="center"><strong>Einstellungen / Settings</strong> (inkl. MQTT)</p>
<p align="center"><img src="docs/wiki-assets/abfallio-settings-de.jpg" alt="Abfall.io plugin: Settings tab (German)" width="820" /></p>

## Which data source do I need?

Use the **map** on the **Location** tab: click your district or search your town. Green districts list their operators
with **Take over** - the data source and operator are set automatically, then you only pick your address. Light green
means only some municipalities are covered (they are listed).

District grey? Then none of the platforms is connected there yet. Many operators still offer a calendar subscription
on their website ("Abonnieren", "iCal", "ICS", "In Kalender übernehmen"): use **Enter calendar link** on the grey
district (see [Calendar link](#calendar-link-ics)). Only the platforms above are supported - single operators with
their own calendar system are not rebuilt one by one.

## Data sources

All sources need **no account**. Normally the map sets the data source; by hand it is chosen below the map on the **Location** tab.

### api.abfall.io

Public [`api.abfall.io`](https://api.abfall.io/). Schedules are fetched as **ICS** in the background and normalised.
**No personal account.** Each operator has a **32-character hex service key**; you normally never see it - the first
address step is the searchable region list (or take the region over from the map). A key that is not in the list can be
entered under *developer settings* in the abfall.io section.

**Address steps** follow the operator's own levels - Gemeinde → (Ortsteil/Bezirk) → Straße → Hausnummer. Two API
generations are detected automatically: the **legacy form API** (every step is submitted so the export gets the right
server-side state) and **abfall.io v3 (GraphQL)**. Configurations saved with the original street search keep working.

**Regions:** community lists from Home Assistant [`waste_collection_schedule`](https://github.com/mampfes/hacs_waste_collection_schedule)
(*AbfallIO* and *AbfallIOGraphQL* `SERVICE_MAP`, merged; bundled as `data/abfallio-service-map.json`, refreshable online,
override `<LBHOMEDIR>/data/plugins/<FOLDER>/abfallio-service-map.json`). In December 2026 seven operators had moved to a
new key, found on their calendar pages and replaced (Rhein-Neckar/AVR, Berlin/ALBA, Kitzingen, Ostallgäu, Sigmaringen,
Traunstein, Rottweil). Keys that do not work - rejected by abfall.io, or only accepted from the operator's own website
(KELL, Böblingen, Bayreuth) - are listed in `data/abfallio-unavailable.json` and hidden, also after an online refresh.

### hausmuell.info portals

Pick the portal, then click through the address cascade. Which steps appear depends on the portal
(**Ort → Ortsteil → Straße → Hausnummer**; the cascade stops as soon as the portal has identified the collection area).
No account, no key. The plugin downloads the ICS export for the **current and the next year** (the next year usually
appears in December), so there is no gap at the turn of the year. If a portal re-imports its data and the saved ids stop
working, the address is re-resolved by its saved names automatically.

| Subdomain | Operator |
|---|---|
| `azv` | Abfallwirtschaftszweckverband Wartburgkreis (AZV) |
| `boerde` | Landkreis Börde AöR (KsB) |
| `ew` | Eichsfeldwerke GmbH |
| `ebkds` | Eigenbetrieb Kommunalwirtschaftliche Dienstleistungen Suhl |
| `schmalkalden-meiningen` | Kreiswerke Schmalkalden-Meiningen GmbH — no 2027 dates here (December 2026); use [AWIDO](#awido) `kwsm` |
| `wesel` | ASG Wesel |

All six were verified end-to-end (search → ICS → parsed dates) in November 2026. Not supported: `asc` (ASR Chemnitz,
different proxy-based flow); Erfurt has moved off the platform. Portal list: `HAUSMUELL_PROVIDERS` in
[`src-ts/lib/hausmuell-service.ts`](./src-ts/lib/hausmuell-service.ts) — the ATURIS frontends differ between portals
(three generations), the module documents how each is handled. Same community knowledge as the Home Assistant
[`hausmuell_info` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/hausmuell_info.md).

### Müllabfuhr Deutschland

Pick the district, then click through the portal's location tree (Ort → Ortsteil → Straße; each node says whether it is
final). The district list is read live from the portal (`/api-portal/mandators`), so newly connected districts appear
automatically. Dates come from the JSON pickups endpoint; the next year is added from the portal's ICS export
(`/pickups/ics?year=…&fractionIds=…`) once published. Fraction ids are remembered in the config for that export.

In November 2026 the portal served 7 districts, all verified end-to-end: Landkreis Hildburghausen, Weimarer Land,
Landkreis Sömmerda, Landkreis Wittenberg, Burgenlandkreis, Dessau-Roßlau, Saalekreis. Module:
[`src-ts/lib/muellabfuhr-service.ts`](./src-ts/lib/muellabfuhr-service.ts) (same API as the Home Assistant
[`muellabfuhr_de` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/muellabfuhr_de.md)).

### AWIDO

Many operators embed an AWIDO calendar (vendor cubefour, `awido.cubefour.de`) into their own website — e.g. awhas.de
(Landkreis Haßberge) looks like a TYPO3 page but the data comes from AWIDO customer `awhas`. Pick the operator, then
Ort → Straße/Bereich → Hausnummer (only where the operator distinguishes house numbers). Dates come from the JSON
service (`getData`), which already spans the current and the next year; customers that do not serve JSON fall back to
the ICS export.

50 customers, all verified end-to-end in November/December 2026 (one address each): list in `AWIDO_CUSTOMERS` in
[`src-ts/lib/awido-service.ts`](./src-ts/lib/awido-service.ts), derived from the Home Assistant
[`awido_de` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/awido_de.md)
(deduplicated) plus Landkreis Haßberge and Kreiswerke Schmalkalden-Meiningen (`kwsm`). By state: Bavaria 33, Hesse 6, Thuringia 4 (Gotha, Saale-Orla, Altenburger Land, Schmalkalden-Meiningen), Baden-Württemberg 3, Rhineland-Palatinate 3, Lower Saxony 1 (Gifhorn).

### Abfuhr-Wecker (offizium)

The waste module of offizium's municipal web platform (`<host>/api/modules/abfall/webshow`). Landkreis Rhön-Grabfeld
uses it for its "Abfuhr-Wecker" — its website only offers a PDF. One request returns the whole district (municipalities,
districts, dates up to the end of the next year; ~2.8 MB), so the address is Gemeinde → Ortsteil. Recycling-centre
opening hours (listed as special types) are skipped. Districts: `OFFIZIUM_INSTANCES` in
[`src-ts/lib/offizium-service.ts`](./src-ts/lib/offizium-service.ts); only Rhön-Grabfeld is known so far (verified
November 2026), adding another one is a single entry (host + module_division_uuid).

### Jumomind / MyMüll

Public app API of the Jumomind platform, one subdomain per operator (`<service>.jumomind.com/mmapp/api.php`); the
*MyMüll* app bundles many municipalities in one service. Place → street (where the place has streets) → house number
(only when a street spans several collection areas). All published upcoming dates come in one request. 22 operators
(after the Home Assistant [`jumomind_de` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/jumomind_de.md)),
each checked live in December 2026; only these subdomains are queried.

### AbfallNavi (regio iT)

REST API of regio iT's AbfallNavi app (`<service>-abfallapp.regioit.de/abfall-app-<service>/rest`, some operators only
on the shared host). Place → street → house number; levels with a single entry (e.g. cities with one "Ort") are skipped.
27 operators (after the Home Assistant [`abfallnavi_de` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/abfallnavi_de.md)),
checked live in December 2026; Kreis Warendorf and Kreis Gütersloh share one service, as do Städteregion Aachen and
Kreis Düren.

### Lobbe App

The lobbe.app website (Hessen, North Rhine-Westphalia): federal state → place → street. The site writes an ICS file
per request and returns its link (only links on `https://lobbe.app` are followed); to keep the load low the next year
is only requested in November and December.

### Calendar link (ICS)

For operators that offer a calendar subscription: paste the link (`https://…` or `webcal://…`). It is checked once on
entry (a real calendar with upcoming dates). If the year is part of the link (`…-2026.ics`), replace it with `{YEAR}`:
the plugin then fetches the current and the next year and keeps working across new year. Links to the local network,
with credentials, or over plain `http` are refused; the address shown in the status is the district from the map or the
server name, never the link itself.

Switching to another portal, district or source clears the category filter, because category names differ between
operators ("Restabfall" vs. "Restmüll" …) and a stale filter would hide every category.

## Public help page and languages

Opening `plugins/<folder>/index.php` shows a **short help** page (`?view=html`). Same strings as admin live in `templates/lang/language_*.ini`. For machines: `?format=json` as below. `?lang=de` / `?lang=en` switch language.

## Installation

### On a LoxBerry appliance

1. Download the latest plugin ZIP from [GitHub Releases of the fork](https://github.com/Holzmusik/loxberry-api-abfall-io/releases).
2. **System → Plugins** → install.
3. Open plugin → **Location**: click your district on the map (or search your town) → **Take over** → pick your address → **Save address**. The plugin switches to **Status** and fetches right away.

**Beginner path:** (1) Location: map → take over → address → save. (2) Status: dates appear (or **Fetch now**). (3) Optional: **Settings** (interval ≥6 h, category filter, MQTT, Loxone/JSON). Problems → **Log** tab. See [DISCLAIMER.md](./DISCLAIMER.md).

**Install from URL:** use the **release asset** ZIP link (`…/releases/download/vVERSION/loxberry-plugin-abfallio-VERSION.zip`), not “Source code”. Fork releases are marked as pre-releases on the [releases page](https://github.com/Holzmusik/loxberry-api-abfall-io/releases). More detail: [docs/DEVELOPER.md](./docs/DEVELOPER.md).

**Install errors (extract / “Unknown Plugin”):** [docs/troubleshooting-plugin-install.md](./docs/troubleshooting-plugin-install.md).

### Local development

Clone, `npm install`, `npm run typecheck`, `npm test`, `npm run build`. Full gate: `npm run test:all`. **Contributors:** full workflow (live deploy, E2E, semantic-release, beta lane) → **[docs/DEVELOPER.md](./docs/DEVELOPER.md)**.

## Configuration

### 1) Location (map, data source, address)

- **Map:** click your district (or search a district, town or village) → **Take over** on the operator → the address
  steps start at that operator; a searched town is preselected. Grey districts offer **Enter calendar link**.
- **Data source by hand:** the line *Datenquelle: … manuell ändern* below the map unfolds the radio buttons for all nine
  sources.
- **Address steps:** click through the lists (each has a filter field) → **Save address**. With an address already
  saved, the tab shows it with **Change** (starts again at the saved operator) and **Delete saved address**.

Saving a new address on another operator or source clears the category filter (category names differ per operator).

### 2) Fetch interval & fuzz factor

In *Einstellungen* / *Settings*:

- **Fetch interval (hours)** — default **6** (UI or local `config/abfall.json` in a git checkout). Release ZIP **does not** ship `config/abfall.json` so upgrades do not overwrite `$LBHOMEDIR/config/plugins/abfallio/abfall.json`. LoxBerry **rebuilds plugin trees on upgrade**; **`preupgrade.sh` / `postupgrade.sh`** back up and restore `config/plugins/...` and `data/plugins/...`.
- **Fuzz (± minutes)** — default ±30; set `0` to disable.

Cron runs hourly at :17; `fetch.cjs` skips the upstream until interval + fuzz allow the next run. In between, it recomputes `days` from the cached dates (no upstream request), so values flip correctly after midnight and expired dates disappear. After a failed fetch it retries after 1 h, 2 h, 4 h … (capped at the interval) and keeps serving the cached dates. If the upstream answers without any upcoming dates (end of year, next year not published yet), the status is `no_future_dates`, which is not an error.

### 3) MQTT publishing (optional)

Toggle publish-after-fetch; auto-detect LoxBerry broker or set host/port/user.

- **TLS or plain text** is selectable: *Encrypted connection (TLS)* connects via `mqtts://` (usually port 8883) and always verifies the broker certificate. For a self-signed certificate, click *Upload certificate* and choose the broker's certificate file (PEM or DER, e.g. downloaded from the LoxBerry the broker runs on); the plugin checks it, stores it and shows for which names it is valid and until when. If the certificate is issued for another name than the host (e.g. the broker IP), the plugin enters that name as *certificate name* automatically. *Save and test connection* reports problems in plain words (certificate not trusted, wrong name, TLS/plain-text port mix-up, login rejected, host unreachable).
- The LoxBerry broker credentials are only used for the LoxBerry broker itself (empty host, its configured host, or an address of this machine), never for another host.
- The stored MQTT password is not shown in the admin page any more; leave the field empty to keep it.
 Topics are published (retained, QoS 1) after each fetch, after a failed fetch, and whenever the hourly recompute changes a value:

```text
<prefix>/state                 full data set (JSON)
<prefix>/last_fetch            last successful fetch (text)
<prefix>/location
<prefix>/categories_count
<prefix>/status                ok | no_future_dates | error
<prefix>/ok                    1 / 0 (0 = last fetch failed; cached dates are still published)
<prefix>/last_success_unix     Unix seconds of the last successful fetch (watchdog)
<prefix>/today                 categories collected today, comma-separated ("-" = none)
<prefix>/today_any             1 / 0
<prefix>/tomorrow              categories collected tomorrow, comma-separated ("-" = none)
<prefix>/tomorrow_any          1 / 0
<prefix>/next_days             smallest days value over all categories (-1 = none)
<prefix>/calendar_end          last known collection day DD.MM.YYYY ("-" = none)
<prefix>/calendar_end_lox      same in Loxone time (0 = none)
<prefix>/calendar_days_left    days until calendar_end (-1 = none)
<prefix>/calendar_expiring     1 when fewer than 21 days of dates are known, else 0
<prefix>/categories/<slug>/days|date|weekday|weekday_num|category
<prefix>/categories/<slug>/date_unix   local midnight of the date, Unix seconds
<prefix>/categories/<slug>/date_lox    same in Loxone time (seconds since 2009-01-01, local)
```

`calendar_*` is an early warning, not an error: in December it often reads 1 until the operator publishes the next year (the plugin then fetches it automatically). With an own calendar link that has no `{YEAR}` placeholder it can mean the link needs renewing.

"-" is used instead of an empty payload because an empty retained message deletes the topic. Topics of categories that disappear (expired, filtered out) are removed from the broker.

Default prefix `abfallio`. Umlauts in category names fold to ASCII (`Grünabfall` → `gruenabfall`).

### 4) Loxone Miniserver

Virtual HTTP Input:

- `http://<loxberry-ip>/plugins/abfallio/loxone.php` — all categories, plus `Calendar_End`, `Calendar_DaysLeft`, `Calendar_Expiring` (same as the MQTT `calendar_*` topics)
- `…/loxone.php?cat=<category>` — one category
- `…/loxone.php?format=list` — category list

**JSON:** `http://<loxberry-ip>/plugins/abfallio/index.php?format=json` — same cache as above. `…/index.php?view=html` — short DE/EN help; `?lang=de|en`.

If after a major update `index.php?format=json` looks wrong while `loxone.php` works, reinstall the ZIP once (LoxBerry can leave an old public `index.php` when the version string did not change).

Polling interval for Loxone: e.g. `3600` (hourly).

## JSON format

```json
{
  "timestamp": "2026-04-26 09:49:20",
  "location": "Example Street 7",
  "termine": {
    "Paper": {
      "tage": 5,
      "datum": "30.04.2026",
      "wochentag": "Thursday",
      "wochentag_num": 4
    }
  },
  "next_fetch_due": "2026-04-27 09:53:38",
  "next_fetch_offset_minutes": -7,
  "mqtt": { "ok": true, "last": "2026-04-26 09:49:21", "topics_published": 36 }
}
```

## Architecture

**Providers:** every data source implements one contract (`src-ts/lib/providers/types.ts`, described in
[docs/provider-contract.md](./docs/provider-contract.md)) and is listed in `src-ts/lib/providers/registry.ts`:
abfall.io, hausmuell.info, Müllabfuhr Deutschland, AWIDO, Abfuhr-Wecker (thin adapters around the original
`*-service.ts` modules, which keep writing their old config fields), Jumomind / MyMüll, AbfallNavi, Lobbe and the generic
calendar link (ICS). The admin UI renders every provider with one generic renderer (CLI / ajax `provider_info`,
`provider_current`, `provider_step`, `provider_save`, `provider_reset`); the core fetches through the same contract.
Each provider is checked against recorded upstream answers (`test-ts/providers/`), new fixtures are recorded with
`scripts/record-contract-fixture.mts`. The active provider is `provider` in `abfall.json` (missing = `abfallio`).

**Stack:** TypeScript (Node 18+), ESM, **esbuild** → `dist-node/cli/`, mirrored to `bin/dist-node/`; `bin/*.cjs` shims. **PHP** admin (`webfrontend/htmlauth/`, `ajax.php`) for UI; optional shell-out to Node CLI. **i18n:** `i18n.php` + `templates/lang/language_*.ini`. **Tests:** Mocha (`test-ts/`); destructive Playwright in `test-e2e/` (opt-in — [docs/DEVELOPER.md](./docs/DEVELOPER.md)).

### Runtime data flow (simplified)

```mermaid
flowchart TB
  subgraph Admin["Admin UI (PHP)"]
    UI["index.php: map + address steps"]
    AJAX["ajax.php → abfall_api.cjs"]
  end
  MAP["Map data: region-*.json"]
  REG["Provider registry (9 providers)"]
  CFG["$LBHOMEDIR/config/plugins/abfallio/abfall.json"]
  CRON["Cron hourly → fetch.cjs (Node)"]
  API["Upstream services (see data source table)"]
  CACHE["$LBHOMEDIR/data/plugins/abfallio/abfall_data.json"]
  subgraph Out["Outputs"]
    MQTT["MQTT topics (incl. calendar_*)"]
    LOX["loxone.php flat text (incl. Calendar_*)"]
    PUB["index.php JSON / help"]
  end
  MAP --> UI
  UI --> AJAX
  AJAX -- "provider_step (address lists, live)" --> REG
  AJAX -- "provider_save" --> CFG
  CRON --> CFG
  CRON -- "fetch when interval is due" --> REG
  REG --> API
  REG --> CACHE
  CRON -- "else: recompute days from cache" --> CACHE
  CACHE --> MQTT
  CACHE --> LOX
  CACHE --> PUB
```

### Development & release (fork)

```mermaid
flowchart LR
  subgraph Local["Local"]
    E["Edit TS / PHP on a feature branch"]
    T["npm test · npm run verify"]
    Z["test ZIP (temporary version, not committed)"]
  end
  subgraph Test["Real LoxBerry"]
    I["install test ZIP, check by hand"]
  end
  subgraph GitHub["GitHub (Holzmusik fork)"]
    F["branch fork (fast-forward)"]
    R["gh release: pre-release + ZIP"]
    C["release.cfg on fork → new version"]
  end
  U["LoxBerry auto-update"]
  E --> T --> Z --> I
  I -- "ok" --> F --> R --> C --> U
  I -- "fix" --> E
```

**Details:** [docs/DEVELOPER.md](./docs/DEVELOPER.md) (live `loxberry-client` deploy, destructive E2E env vars, wiki screenshots). The semantic-release workflows of the original project only run on `main` / `beta`, which the fork does not use.

## Building & development

```bash
npm install
npm run release:zip
```

Runs `build:icons`, `build`, then packages `dist/loxberry-plugin-abfallio-<version>.zip`. Icon sources: `icons/icon_source.svg` (overview) and `icons/icon_source_without_text.svg` (admin thumb); `npm run build:icons` before release.

For **client library**, **E2E**, **beta vs main**, and **CI**, see **[docs/DEVELOPER.md](./docs/DEVELOPER.md)**.

**Wiki / LoxWiki:** `npm run wiki:build` (generate + validate DokuWiki start page). Refresh the images above: `npm run wiki:screenshots` (`.env` — see developer doc).

### Local automation (pipeline + appliance)

Much of the workflow is **scripted** so you rarely click through LoxBerry by hand during development:

- **CI** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs **typecheck**, **Mocha**, **`npm run release:zip`**, **ZIP sanity** (`verify:zip`), **wiki generate + validate**, and loads **Playwright** specs (live appliance E2E stays **opt-in**).
- **`loxberry-client`** ([`loxberry-client-library`](https://github.com/spid3r/loxberry-client-library)): from this repo, **`npm run plugins:deploy`** / **`npm run test:live`** build the ZIP and **install or upgrade** the plugin on a box in one step (wait for install, retries, folder→pid resolution — see [docs/DEVELOPER.md](./docs/DEVELOPER.md)).
- **Playwright** drives both **wiki screenshots** (`wiki:screenshots`) and the **optional destructive** full lifecycle test (`test-e2e/`, `npm run test:e2e:full:go` with explicit env opt-in).
- Other tooling lives under **`scripts/`** (esbuild bundle, LoxBerry ZIP layout, wiki template merge).

Together that covers **edit → test → zip → deploy → capture docs** without maintaining a separate manual checklist for every change.

## Runtime compatibility

- Node.js ≥ 18 (LoxBerry 3); `preinstall.sh` checks version.
- Release ZIP excludes dev-only paths, SVG icon masters; ships PNGs under `icons/` and `webfrontend/**/icon_64.png` only.

## Best-practice alignment

- LoxBerry layout: `plugin.cfg`, `webfrontend/`, `config/`, `data/`, `cron/`, install hooks (`preinstall`, `preupgrade`, `postinstall`, `postupgrade`, `postroot`, `preuninstall`, `postuninstall`).
- No mandatory Express Server plugin.
- Guidance: [LoxBerry Developer](https://wiki.loxberry.de/entwickler/start), [Node.js plugins](https://wiki.loxberry.de/entwickler/node_js_plugin_entwicklung).

## License

MIT — see [LICENSE](LICENSE).
