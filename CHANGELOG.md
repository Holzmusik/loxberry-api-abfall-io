# [1.7.0-fork.4](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.7.0-fork.4) (2026-12-01)

* neuer Anzeigename „Mülltermine“ in der Plugin-Liste und im Plugin (Ordner, Adressen und MQTT-Präfix bleiben abfallio)
* Betreuer des Forks ist neben dem ursprünglichen Autor genannt (plugin.cfg, README, Wiki)

# [1.7.0-fork.3](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.7.0-fork.3) (2026-12-01)

* neue Datenquellen: Jumomind / MyMüll (22 Entsorger), AbfallNavi / regio iT (27), Lobbe App, eigener Kalender-Link (ICS/iCal) mit {YEAR} für den Jahreswechsel
* ein gemeinsamer Ablauf für alle neun Datenquellen im Tab Standort (gespeicherte Adresse mit Ändern / Löschen)
* Warnung, bevor die bekannten Termine ausgehen: Statuskarte, MQTT calendar_end / calendar_end_lox / calendar_days_left / calendar_expiring, loxone.php Calendar_End / Calendar_DaysLeft / Calendar_Expiring
* Wochentage folgen der Systemsprache des LoxBerry
* Karte: rund 155 Entsorger in über 150 Kreisen; markiert nur den Kreis der eingestellten Adresse
* eigenständiger Fork, Fragen und Fehler in den Issues des Forks

# [1.7.0-fork.2](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.7.0-fork.2) (2026-11-30)

* sieben abfall.io-Regionen mit neuem Schlüssel wieder verfügbar (Rhein-Neckar, ALBA Berlin, Kitzingen, Ostallgäu, Sigmaringen, Traunstein, Rottweil)
* nicht mehr funktionierende abfall.io-Schlüssel werden ausgeblendet, auch nach einer Online-Aktualisierung

# [1.7.0-fork.1](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.7.0-fork.1) (2026-11-30)

* Region auf der Karte wählen: Kreis anklicken oder Ort suchen, Entsorger übernehmen

# [1.6.0-fork.6](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.6.0-fork.6) (2026-11-30)

* Plugin-Symbol im Browser-Tab (favicon.ico)

# [1.6.0-fork.4](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.6.0-fork.4) (2026-11-27)

* Tage werden stündlich neu berechnet und stimmen direkt nach Mitternacht; neue Loxone-Werte und MQTT-Topics

# [1.6.0-fork.3](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.6.0-fork.3) (2026-11-26)

* abfall.io repariert (Gemeinde-/Bezirksschritte, abfall.io v3)

# [1.6.0-fork.2](https://github.com/Holzmusik/loxberry-api-abfall-io/releases/tag/v1.6.0-fork.2) (2026-11-26)

* vier zusätzliche Datenquellen: hausmuell.info, Müllabfuhr Deutschland, AWIDO, Abfuhr-Wecker

# [1.5.0](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.2...v1.5.0) (2026-05-26)


### Bug Fixes

* **cron:** resolve Node.js path at runtime for scheduled fetches ([f4ea1bc](https://github.com/spid3r/loxberry-api-abfall-io/commit/f4ea1bc4bc589b35d9e71bffc7fa723d1c548098))
* **cron:** resolve Node.js path at runtime for scheduled fetches ([1ac79c4](https://github.com/spid3r/loxberry-api-abfall-io/commit/1ac79c4fe3100176a78657eaa3f7d4372d46ffa8)), closes [#12](https://github.com/spid3r/loxberry-api-abfall-io/issues/12)
* **release:** add typings for beta-release-lib in typecheck ([1ee97e1](https://github.com/spid3r/loxberry-api-abfall-io/commit/1ee97e139f0e24eb4a3889fbdb9360586a19fa1c))
* **release:** run beta-release via tsx for TS branch helpers ([38ccb46](https://github.com/spid3r/loxberry-api-abfall-io/commit/38ccb460ad82c350759a99e5e769212d9df6f69f))


### Features

* **release:** publish beta pre-releases from fix/feature/hotfix branches ([1e6315b](https://github.com/spid3r/loxberry-api-abfall-io/commit/1e6315be1473892279cf8d872a93403059fb39d2))
* **runtime:** rotate abfall.log when file exceeds size limit ([fe55535](https://github.com/spid3r/loxberry-api-abfall-io/commit/fe55535fed68dbb79910673c87787e2d275b2988))

# [1.5.0-beta.1](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.2...v1.5.0-beta.1) (2026-05-25)


### Bug Fixes

* **cron:** resolve Node.js path at runtime for scheduled fetches ([1ac79c4](https://github.com/spid3r/loxberry-api-abfall-io/commit/1ac79c4fe3100176a78657eaa3f7d4372d46ffa8)), closes [#12](https://github.com/spid3r/loxberry-api-abfall-io/issues/12)
* **release:** add typings for beta-release-lib in typecheck ([1ee97e1](https://github.com/spid3r/loxberry-api-abfall-io/commit/1ee97e139f0e24eb4a3889fbdb9360586a19fa1c))
* **release:** run beta-release via tsx for TS branch helpers ([38ccb46](https://github.com/spid3r/loxberry-api-abfall-io/commit/38ccb460ad82c350759a99e5e769212d9df6f69f))


### Features

* **release:** publish beta pre-releases from fix/feature/hotfix branches ([1e6315b](https://github.com/spid3r/loxberry-api-abfall-io/commit/1e6315be1473892279cf8d872a93403059fb39d2))
* **runtime:** rotate abfall.log when file exceeds size limit ([fe55535](https://github.com/spid3r/loxberry-api-abfall-io/commit/fe55535fed68dbb79910673c87787e2d275b2988))

## [1.4.2-beta.3](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.2-beta.2...v1.4.2-beta.3) (2026-05-25)

* Beta integration build (see commits on branch `beta`).

## [1.4.2-beta.2](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.2-beta.1...v1.4.2-beta.2) (2026-05-25)

* fix(release): run beta-release via tsx for TS branch helpers
* fix(release): add typings for beta-release-lib in typecheck
* feat(release): publish beta pre-releases from fix/feature/hotfix branches
* fix(cron): resolve Node.js path at runtime for scheduled fetches

## [1.4.2-beta.1](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.2...v1.4.2-beta.1) (2026-05-04)

* Beta integration build (see commits on branch `beta`).

## [1.4.2](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1...v1.4.2) (2026-05-02)


### Bug Fixes

* always resolve user config under loxberry central paths ([1236379](https://github.com/spid3r/loxberry-api-abfall-io/commit/1236379bb92cd7ff19a7567edcf91a20a81e7e7d))
* **beta-release:** skip when no releasable or merge commits since last tag ([7fff90d](https://github.com/spid3r/loxberry-api-abfall-io/commit/7fff90dc4bb2f893bfd4a6be82682bf6db415315))
* **plugin:** persist userdata across LoxBerry upgrades ([c70e3fa](https://github.com/spid3r/loxberry-api-abfall-io/commit/c70e3fac3787b9527c4c4e63396bdf366aa438e8))
* **readme:** correct markdown line break in beta pilot note ([2307023](https://github.com/spid3r/loxberry-api-abfall-io/commit/2307023a37de3b2756f8321f5cd96387f330507c))
* **release:** omit bundled abfall.json from plugin ZIP ([92a9aff](https://github.com/spid3r/loxberry-api-abfall-io/commit/92a9affe2746e8e0868fccfefeb60d6f98d3f61f))
* **release:** pin beta builds to stable core; document policy ([2f3eae9](https://github.com/spid3r/loxberry-api-abfall-io/commit/2f3eae92e74ba12922975b5ff7397cd5158eb9f3))
* **release:** pin beta semver via patch-package (SR verifyRelease uses cloneDeep) ([810c3eb](https://github.com/spid3r/loxberry-api-abfall-io/commit/810c3ebd9dae863e23ea98ed8f6b2aac51447c83))
* trigger beta release to verify pinned prerelease semver ([31fb609](https://github.com/spid3r/loxberry-api-abfall-io/commit/31fb609ea4c2aa976cca6778b791c6f3491d7b24))

## [1.4.1-beta.6](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1-beta.5...v1.4.1-beta.6) (2026-05-02)

* fix(plugin): persist userdata across LoxBerry upgrades

## [1.4.1-beta.5](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1-beta.4...v1.4.1-beta.5) (2026-05-02)

* fix(release): omit bundled abfall.json from plugin ZIP

## [1.4.1-beta.4](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1-beta.3...v1.4.1-beta.4) (2026-05-02)

* fix: always resolve user config under loxberry central paths

## [1.4.1-beta.3](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1-beta.2...v1.4.1-beta.3) (2026-05-02)

* fix(beta-release): skip when no releasable or merge commits since last tag

## [1.4.1-beta.2](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.1-beta.1...v1.4.1-beta.2) (2026-05-02)

* fix(release): pin beta semver via patch-package (SR verifyRelease uses cloneDeep)
* fix: trigger beta release to verify pinned prerelease semver
* fix(release): pin beta builds to stable core; document policy
* fix(readme): correct markdown line break in beta pilot note

## [1.4.1](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.0...v1.4.1) (2026-05-02)


### Bug Fixes

* **icons:** update plugin icons and enhance icon generation script ([dbb79d2](https://github.com/spid3r/loxberry-api-abfall-io/commit/dbb79d22c1062e28e7191c5f02361e5fabc40ea4))

## [1.4.1-beta.1](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.4.0...v1.4.1-beta.1) (2026-05-02)


### Bug Fixes

* **icons:** update plugin icons and enhance icon generation script ([dbb79d2](https://github.com/spid3r/loxberry-api-abfall-io/commit/dbb79d22c1062e28e7191c5f02361e5fabc40ea4))

# [1.4.0](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.3.0...v1.4.0) (2026-05-01)


### Features

* **release:** enable LoxBerry plugin autoupdate via release cfg ([9d2258e](https://github.com/spid3r/loxberry-api-abfall-io/commit/9d2258e1d4dd25435879a4ce11c3bf9344b6e9ce))

# [1.3.0](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.2.0...v1.3.0) (2026-05-01)


### Features

* **docs:** add live LoxBerry screenshots to wiki output ([3d69e32](https://github.com/spid3r/loxberry-api-abfall-io/commit/3d69e3291939b5f059789e85605bf7ceea62afe4))

# [1.2.0](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.1.0...v1.2.0) (2026-05-01)


### Features

* **release:** automate DokuWiki generation for releases ([c6efdae](https://github.com/spid3r/loxberry-api-abfall-io/commit/c6efdaeee0eee2a10afa747881c07b5484f264f4))

# [1.1.0](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.0.2...v1.1.0) (2026-04-27)


### Features

* migrate plugin to abfall.io naming and service map ([499b7d5](https://github.com/spid3r/loxberry-api-abfall-io/commit/499b7d543f08f5dcc2b7e00a3860e57b5b9c0b1f))

## [1.0.2](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.0.1...v1.0.2) (2026-04-27)


### Bug Fixes

* add postroot and patch cron functionality ([fb1648e](https://github.com/spid3r/loxberry-api-abfall-io/commit/fb1648e3c71160031e99be51ae5f8a1ee5931a5c))

## [1.0.1](https://github.com/spid3r/loxberry-api-abfall-io/compare/v1.0.0...v1.0.1) (2026-04-26)


### Bug Fixes

* **deps:** bump up versions ([58ee5fc](https://github.com/spid3r/loxberry-api-abfall-io/commit/58ee5fcf5e6650e34c0a555286606e30225edbbf))

# 1.0.0 (2026-04-26)


### Bug Fixes

* list plugin zip with unzip on linux ci ([2c45318](https://github.com/spid3r/loxberry-api-abfall-io/commit/2c4531822e09d8f0512f8b60bd6cab71e4ed0f3d))

# Changelog

All notable changes to this project will be documented in this file.
