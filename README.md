# loxberry-api-abfall-io

<p align="center">
  <img src="icons/icon_256.png" alt="Abfall.io LoxBerry plugin icon (wheelie bin and calendar)" width="128" height="128" />
</p>

[![CI](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/ci.yml/badge.svg)](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/ci.yml)
[![Release](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/release.yml/badge.svg)](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/release.yml)
[![Beta release](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/beta-release.yml/badge.svg)](https://github.com/spid3r/loxberry-api-abfall-io/actions/workflows/beta-release.yml)

[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://www.conventionalcommits.org/en/v1.0.0/)
[![semantic-release](https://img.shields.io/badge/semantic--release-e10079?logo=semantic-release&logoColor=white)](https://github.com/semantic-release/semantic-release)
[![Commitlint](https://img.shields.io/badge/commitlint-config--conventional-blue)](https://commitlint.js.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](./package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](./tsconfig.json)
[![Playwright](https://img.shields.io/badge/Playwright-e2e-45ba4b?logo=playwright&logoColor=white)](./test-e2e/)
[![LoxBerry](https://img.shields.io/badge/LoxBerry-3.x-2d2d2d)](https://wiki.loxberry.de/)

> **Fork notice:** this is a fork of [spid3r/loxberry-api-abfall-io](https://github.com/spid3r/loxberry-api-abfall-io)
> that adds four data sources (hausmuell.info, Müllabfuhr Deutschland, AWIDO, Abfuhr-Wecker). Releases of the fork:
> [Holzmusik/loxberry-api-abfall-io/releases](https://github.com/Holzmusik/loxberry-api-abfall-io/releases); the
> plugin's auto-update follows `release.cfg` on branch `fork`. Install links further below point to the original project.

LoxBerry 3 plugin that retrieves waste-collection schedules straight from your waste operator's public calendar
and exposes them as JSON, flat-text (Loxone) and MQTT topics. Five upstreams are supported:

| Data source | Coverage | Address selection |
|---|---|---|
| [api.abfall.io](#apiabfallio) (AbfallPlus) | many municipalities across Germany (region list from the Home Assistant community) | region / service key → (Gemeinde) → (Ortsteil) → street → (house number); legacy and v3 API |
| [hausmuell.info](#hausmuellinfo-portals) (ATURIS) | 6 portals: Schmalkalden-Meiningen, Suhl, Eichsfeld, Wartburgkreis, Börde, Wesel | portal → Ort → (Ortsteil) → (Straße) → (Hausnummer) |
| [Müllabfuhr Deutschland](#müllabfuhr-deutschland) | 7 districts: Hildburghausen, Weimarer Land, Sömmerda, Wittenberg, Burgenlandkreis, Dessau-Roßlau, Saalekreis (list read live) | district → Ort → (Ortsteil) → (Straße) |
| [AWIDO](#awido) (cubefour) | 49 districts/towns — Bavaria 33 (e.g. Haßberge, Schweinfurt, Coburg, Kronach, Kulmbach, Rosenheim), Hesse 6 (e.g. Fulda, Gießen), Thuringia 3 (Gotha, Saale-Orla, Altenburger Land), Baden-Württemberg 3, Rhineland-Palatinate 3, Lower Saxony 1 | operator → Ort → Straße/Bereich → (Hausnummer) |
| [Abfuhr-Wecker](#abfuhr-wecker-offizium) (offizium) | Landkreis Rhön-Grabfeld | district → Gemeinde → Ortsteil |

Steps in parentheses only appear where the operator needs them. All sources run through the same parser, category
filter, cache, Loxone and MQTT output.

**Disclaimer (read this):** This project is **not** official and **not** endorsed by the operators of any of these
services (api.abfall.io / AbfallPlus, hausmuell.info / ATURIS, portal.muellabfuhr-deutschland.de, AWIDO / cubefour,
Abfuhr-Wecker / offizium) or by the waste operators, and **there is no support obligation** from them or from the
maintainers. It is a **community best-effort** tool using **publicly accessible** interfaces, with a **minimum
6-hour** interval between scheduled fetches to avoid placing unnecessary load on upstream servers. The services may
**change or stop at any time**; your operator's own information always prevails. Full text:
**[DISCLAIMER.md](./DISCLAIMER.md)** (German and English).

## Table of contents

- [Features](#features)
- [Screenshots (admin UI)](#screenshots-admin-ui)
- [Data sources](#data-sources)
  - [api.abfall.io](#apiabfallio) · [hausmuell.info](#hausmuellinfo-portals) · [Müllabfuhr Deutschland](#müllabfuhr-deutschland) · [AWIDO](#awido) · [Abfuhr-Wecker](#abfuhr-wecker-offizium)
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
- **Five data sources** (see table above), chosen on the **Location** tab; address selection is a click-through list
  with a filter field for every step. Existing configurations stay on api.abfall.io.
- **Next year included:** every source also fetches the following year's dates once the operator has published them,
  so there is no gap at the turn of the year.
- **Robust names:** prefixes like "verschobene Abholung:" are folded into the base category, mixed UTF-8/Latin-1
  feeds are repaired, and switching operator clears the (operator-specific) category filter.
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

Open your waste operator's "Abfuhrkalender" page in a browser and look at where the calendar comes from:

- the address contains **`.hausmuell.info`** → *hausmuell.info*
- the address is **`portal.muellabfuhr-deutschland.de/…`** → *Müllabfuhr Deutschland*
- your district is in the [AWIDO list](#awido) — the calendar is often embedded in the district's own website
  (e.g. awhas.de), the operator's site or app mentions **AWIDO** / `awido.cubefour.de` → *AWIDO*
- Landkreis Rhön-Grabfeld → *Abfuhr-Wecker*
- otherwise try *api.abfall.io* (region autocomplete; or the 32-character service key from the operator's ICS export)

If none of them fits, your operator uses another system that this plugin does not cover (yet).

## Data sources

All sources need **no account**. The data source is chosen at the top of the **Location** tab.

### api.abfall.io

Public [`api.abfall.io`](https://api.abfall.io/). Schedules are fetched as **ICS** in the background and normalised — no manual ICS files. **No personal account** on api.abfall.io. Each provider has a **32-character hex service key** (same as on municipal “Abfuhrtermine” pages). **Location** tab: pick region or expert key → **Save region & settings**; then **Select address**. Until a key is saved, address selection and fetch are disabled. Finding the key: browser **Network** tab on ICS export, or community docs (e.g. Home Assistant [abfall.io source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/abfall_io.md)).

**Address selection (since 1.6):** after saving the region, **Select address** walks the operator's own levels —
Gemeinde → (Ortsteil/Bezirk) → Straße → Hausnummer. Two API generations are detected automatically:

- **legacy form API** — many operators start with the municipality (e.g. Landkreis Landshut, AWB Westerwaldkreis);
  every step is submitted so the export gets the right server-side state. Previously the plugin offered the
  municipalities as "streets" and returned wrong dates (upstream issues #24, #25).
- **abfall.io v3 (GraphQL)** — operators that migrated answer 401 on the legacy API or return JSON on init (e.g.
  Bautzen, Essen, Duisburg, Göttingen; upstream issues #11, #22). Some operators moved to v3 **with a new key**;
  the region list now merges Home Assistant's v3 list, and an old key that is rejected by both APIs produces a hint
  to look up the current key (browser network tab on the operator's calendar page, request `api.abfall.io?key=…`).

Configurations saved with the original street search keep working unchanged.

**Supported regions:** the **Location** tab lists them in the collapsible *“Which regions work?”* block (names from the bundled autocomplete data).

- **Source:** community lists from Home Assistant [`waste_collection_schedule`](https://github.com/mampfes/hacs_waste_collection_schedule) — *AbfallIO* (legacy) and *AbfallIOGraphQL* (v3) `SERVICE_MAP`, merged; plugin can **refresh online**. Status November 2026: 53 entries — 24 on the legacy API (597 municipalities), 11 usable on v3 (378 places), 2 v3 operators that only allow requests from their own website (KELL, Böblingen), 16 keys rejected by abfall.io (operator migrated, new key unknown).
- **Bundled:** `data/abfallio-service-map.json` (in the ZIP).
- **Override:** `<LBHOMEDIR>/data/plugins/<FOLDER>/abfallio-service-map.json` if present.
- **Town missing?** Try expert **service key**, or check the [other data sources](#which-data-source-do-i-need).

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
| `schmalkalden-meiningen` | Kreiswerke Schmalkalden-Meiningen GmbH |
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

49 customers, all verified end-to-end in November 2026 (one address each): list in `AWIDO_CUSTOMERS` in
[`src-ts/lib/awido-service.ts`](./src-ts/lib/awido-service.ts), derived from the Home Assistant
[`awido_de` source](https://github.com/mampfes/hacs_waste_collection_schedule/blob/master/doc/source/awido_de.md)
(deduplicated) plus Landkreis Haßberge. By state: Bavaria 33, Hesse 6, Thuringia 3 (Gotha, Saale-Orla, Altenburger Land), Baden-Württemberg 3, Rhineland-Palatinate 3, Lower Saxony 1 (Gifhorn).

### Abfuhr-Wecker (offizium)

The waste module of offizium's municipal web platform (`<host>/api/modules/abfall/webshow`). Landkreis Rhön-Grabfeld
uses it for its "Abfuhr-Wecker" — its website only offers a PDF. One request returns the whole district (municipalities,
districts, dates up to the end of the next year; ~2.8 MB), so the address is Gemeinde → Ortsteil. Recycling-centre
opening hours (listed as special types) are skipped. Districts: `OFFIZIUM_INSTANCES` in
[`src-ts/lib/offizium-service.ts`](./src-ts/lib/offizium-service.ts); only Rhön-Grabfeld is known so far (verified
November 2026), adding another one is a single entry (host + module_division_uuid).

Switching to another portal or district clears the category filter, because category names differ between operators
("Restabfall" vs. "Restmüll" …) and a stale filter would hide every category.

## Public help page and languages

Opening `plugins/<folder>/index.php` shows a **short help** page (`?view=html`). Same strings as admin live in `templates/lang/language_*.ini`. For machines: `?format=json` as below. `?lang=de` / `?lang=en` switch language.

## Installation

### On a LoxBerry appliance

1. Download the latest plugin ZIP from [GitHub Releases](https://github.com/spid3r/loxberry-api-abfall-io/releases).
2. **System → Plugins** → install.
3. Open plugin → **Location**: choose the [data source](#which-data-source-do-i-need), then operator/region and your address → save. The plugin switches to **Status** and fetches right away.

**Beginner path:** (1) Location: data source → operator → address → save. (2) Status: dates appear (or **Fetch now**). (3) Optional: **Settings** (interval ≥6 h, category filter, MQTT, Loxone/JSON). Problems → **Log** tab. See [DISCLAIMER.md](./DISCLAIMER.md).

**Install from URL:** use the **release asset** ZIP link (`…/releases/download/vVERSION/loxberry-plugin-abfallio-VERSION.zip`), not “Source code”. **Pre-releases** (beta builds) live on the same [GitHub Releases](https://github.com/spid3r/loxberry-api-abfall-io/releases) page under **Pre-releases** — e.g. `1.5.0-beta.1` previews the upcoming `1.5.0` stable line. More detail: [docs/DEVELOPER.md](./docs/DEVELOPER.md).

**Install errors (extract / “Unknown Plugin”):** [docs/troubleshooting-plugin-install.md](./docs/troubleshooting-plugin-install.md).

### Local development

Clone, `npm install`, `npm run typecheck`, `npm test`, `npm run build`. Full gate: `npm run test:all`. **Contributors:** full workflow (live deploy, E2E, semantic-release, beta lane) → **[docs/DEVELOPER.md](./docs/DEVELOPER.md)**.

## Configuration

### 1) Location (data source, operator, address)

In the *Standort* / *Location* tab, first choose the **data source** (radio buttons at the top), then:

- **api.abfall.io:** choose **waste region** (autocomplete) or expert **service key** → **Save region & settings** →
  **Select address** → click through municipality / district / street / house number (as the operator requires) →
  **Save location**
- **hausmuell.info / Müllabfuhr Deutschland / AWIDO / Abfuhr-Wecker:** choose the portal, district or operator from the
  list, then click through the address steps (each list has a filter field) → **Save address**. With an address
  already saved, the tab shows it and only starts a new selection on **Start selection over** or another operator.

Saving a new address on another portal/district clears the category filter (category names differ per operator).

### 2) Fetch interval & fuzz factor

In *Einstellungen* / *Settings*:

- **Fetch interval (hours)** — default **6** (UI or local `config/abfall.json` in a git checkout). Release ZIP **does not** ship `config/abfall.json` so upgrades do not overwrite `$LBHOMEDIR/config/plugins/abfallio/abfall.json`. LoxBerry **rebuilds plugin trees on upgrade**; **`preupgrade.sh` / `postupgrade.sh`** back up and restore `config/plugins/...` and `data/plugins/...`.
- **Fuzz (± minutes)** — default ±30; set `0` to disable.

Cron runs hourly at :17; `fetch.cjs` skips the upstream until interval + fuzz allow the next run. In between, it recomputes `days` from the cached dates (no upstream request), so values flip correctly after midnight and expired dates disappear. After a failed fetch it retries after 1 h, 2 h, 4 h … (capped at the interval) and keeps serving the cached dates. If the upstream answers without any upcoming dates (end of year, next year not published yet), the status is `no_future_dates`, which is not an error.

### 3) MQTT publishing (optional)

Toggle publish-after-fetch; auto-detect LoxBerry broker or set host/port/user. Topics are published (retained, QoS 1) after each fetch, after a failed fetch, and whenever the hourly recompute changes a value:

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
    UI[htmlauth index + ajax]
  end
  CFG["$LBHOMEDIR/config/plugins/abfallio/abfall.json"]
  CRON["Cron → fetch.cjs (Node)"]
  API["Upstream (by provider): api.abfall.io · hausmuell.info · Müllabfuhr Deutschland · AWIDO · Abfuhr-Wecker → ICS"]
  CACHE["$LBHOMEDIR/data/plugins/abfallio/abfall_data.json"]
  subgraph Out["Outputs"]
    MQTT[MQTT topics]
    LOX[loxone.php flat text]
    PUB["index.php JSON / help"]
  end
  UI --> CFG
  CRON --> CFG
  CRON --> API
  API --> CACHE
  CACHE --> MQTT
  CACHE --> LOX
  CACHE --> PUB
```

### Development & release (overview)

```mermaid
flowchart LR
  subgraph Local["Local"]
    E[Edit TS / PHP]
    T["npm test / typecheck"]
    Z["npm run release:zip"]
  end
  subgraph GitHub["GitHub"]
    PR[PR / push]
    CI[CI workflow]
  end
  subgraph Branches["Branches"]
    M[main]
    B[beta]
  end
  E --> T --> Z --> PR --> CI
  CI --> M
  CI --> B
  M --> SR["semantic-release → stable + CHANGELOG"]
  B --> BR["semantic-release → pre-release ZIP"]
```

**Details:** [docs/DEVELOPER.md](./docs/DEVELOPER.md) (live `loxberry-client` deploy, destructive E2E env vars, Actions secrets, semantic-release, wiki screenshots).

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
