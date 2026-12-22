====== Mülltermine ======

++++ Version History |
{{VERSION_HISTORY}}

Alle Releases, Änderungsnotizen und die **ZIP‑Pakete** findest du bei **[[https://github.com/Holzmusik/loxberry-api-abfall-io/releases|GitHub Releases]]**. Der **Quelltext** liegt im **[[https://github.com/Holzmusik/loxberry-api-abfall-io|Repository]]** (Branch ''fork'').

++++


===== Überblick =====

Das Plugin liefert **Abfuhrtermine** direkt aus dem öffentlichen Abfuhrkalender deines Entsorgers und stellt sie für **Loxone**, **MQTT** und als **JSON** bereit. Unterstützt werden **neun Datenquellen** mit zusammen **{{SUPPORTED_OPERATOR_COUNT}} Entsorgern** (vollständige Liste unten):

  * **[[https://api.abfall.io/|api.abfall.io]]** – viele Kommunen bundesweit

  * **hausmuell.info** (ATURIS) – z. B. Schmalkalden‑Meiningen, Suhl, Eichsfeld, Wartburgkreis, Börde, Wesel

  * **Müllabfuhr Deutschland** – z. B. Hildburghausen, Weimarer Land, Sömmerda, Saalekreis

  * **AWIDO / cubefour** – z. B. Haßberge, Gotha, Saale‑Orla, Schmalkalden‑Meiningen, Schweinfurt, Coburg

  * **Abfuhr‑Wecker / offizium** – Landkreis Rhön‑Grabfeld

  * **Jumomind / MyMüll** – z. B. Altötting, Barnim, Celle, Harz, Höxter, Main‑Kinzig, Paderborn, Uckermark

  * **AbfallNavi / regio iT** – z. B. Aachen, Nürnberg, Kreise Pinneberg, Heinsberg, Viersen, Unna, Lippe, Warendorf

  * **Lobbe App** – Sauerland, Märkischer Kreis, Hochstift, Waldeck‑Frankenberg

  * **Eigener Kalender‑Link (ICS/iCal)** – für jeden Entsorger, der einen Kalender zum Abonnieren anbietet

Im Tab **Standort** zeigt eine **Deutschlandkarte** alle abgedeckten Kreise: Kreis anklicken oder Ort suchen, Entsorger **übernehmen**, Adresse wählen, **speichern**. Die Datenquelle stellt sich dabei automatisch ein. Danach zeigt der Tab **Status** die nächsten Termine und bis wann Termine bekannt sind.

**Drei gängige Integrationswege** (einer reicht je nach Zielumgebung):

  * **MQTT:** Auf **LoxBerry 3** oft praktisch, weil der **eingebaute MQTT‑Broker** häufig **automatisch** mit passenden Zugangsdaten genutzt werden kann. Die Werte liegen nach jedem erfolgreichen Abruf unter festen **Topics**; mehrere Abonnenten (Visualisierung, Automation, Skripte) können parallel lesen, **ohne** dass der Miniserver eine URL zyklisch abfragt.

  * **HTTP‑Klartext für Loxone** über ''loxone.php'': **Virtueller HTTP‑Eingang**, Rückgabe **lesbarer Text** pro Abfallkategorie (parametrierbar, siehe unten).

  * **JSON** über den Zusatz ''?format=json'' an der dokumentierten Plugin‑URL — für Tests oder eigene Auswertungen; Details im Repository und in der Kurzhilfe im Plugin.

**Abrufintervall:** Mindestens **6 Stunden** zwischen Abrufen ist voreingestellt und nach oben verlängerbar; zusätzlich wirkt eine **Zufallsverschiebung** der Ausführungsminute, um gleichzeitige Lastspitzen zu reduzieren.

**Herkunft:** Eigenständige Weiterentwicklung, ursprünglich basierend auf **[[https://github.com/spid3r/loxberry-api-abfall-io|spid3r/loxberry-api-abfall-io]]** von Thorsten Wolf. Fragen und Fehler bitte beim Fork melden (siehe unten), nicht beim ursprünglichen Projekt.

**Disclaimer:** Das Projekt ist **öffentlich/community‑geführt**, **nicht** offiziell durch die Betreiber der genutzten Dienste (api.abfall.io, hausmuell.info, Müllabfuhr Deutschland, AWIDO, Abfuhr‑Wecker, Jumomind, AbfallNavi, Lobbe) oder durch die Entsorger. Die öffentlichen Dienste können ihr Angebot ändern; die Nutzung durch dieses Plugin kann dadurch eingeschränkt werden oder ausfallen. Volltext: **[[https://github.com/Holzmusik/loxberry-api-abfall-io/blob/fork/DISCLAIMER.md|DISCLAIMER auf GitHub]]**.


===== Download =====

[[https://github.com/Holzmusik/loxberry-api-abfall-io/releases|ZIP der aktuellen Version (GitHub Releases)]] — beim Release das Asset **loxberry-plugin-abfallio-VERSION.zip** nehmen, nicht „Source code“. Versionsnummer und Änderungen stehen auf derselben Seite.


===== Autoupdate =====

Die Versionen dieses Forks heißen **…-fork.N** (z. B. %%1.7.0-fork.3%%) und sind auf GitHub als **Pre-Release** gekennzeichnet. Das Plugin liest für **beide** Update‑Wege dieselbe Datei ''release.cfg'' auf Branch ''fork'' — es ist also egal, ob in der Plugin‑Verwaltung **„Nur Releases“** oder **„Pre- und Releases“** eingestellt ist: **„Auf Aktualisierungen prüfen“** (oder der tägliche Check) findet die neue Version.

Für **„Installation von URL“** den direkten Link zum ZIP‑Asset verwenden (%%https://github.com/Holzmusik/loxberry-api-abfall-io/releases/download/vVERSION/loxberry-plugin-abfallio-VERSION.zip%%). Hinweise zur LoxBerry‑Autoupdate‑Funktion: **[[https://wiki.loxberry.de/loxberry_english/english_faq_and_knowledge_base/automatic_and_manual_plugin_updates|Automatic and manual plugin updates]]** im LoxBerry‑Wiki.

**Umstieg vom ursprünglichen Plugin:** Die Fork‑ZIP einfach über die bestehende Installation installieren; Einstellungen und gespeicherte Adresse bleiben erhalten.


===== Installation =====

Voraussetzung: **LoxBerry ab Version 3.x**. ZIP unter **System → Plugins** installieren, Plugin öffnen.

**Empfohlene Reihenfolge**

  * Tab **Standort**: auf der **Karte** deinen Kreis anklicken oder oben deinen **Ort suchen**.

  * Beim passenden Entsorger **Übernehmen** klicken — Datenquelle und Entsorger werden eingestellt, ein gesuchter Ort ist schon vorausgewählt.

  * Adresse in den Listen durchklicken (Ort, Straße, ggf. Hausnummer; jede Liste hat ein Filterfeld) und **Adresse speichern**. Das Plugin wechselt zum Tab **Status** und ruft sofort ab.

  * **Kreis grau?** Dann ist dort noch keine Datenquelle angebunden. Viele Entsorger bieten auf ihrer Webseite einen Kalender zum Abonnieren an („Abonnieren“, „iCal“, „ICS“): diesen Link über **Kalender‑Link eintragen** am grauen Kreis übernehmen. Steht die Jahreszahl im Link, durch ''{YEAR}'' ersetzen — dann läuft der Link auch über den Jahreswechsel weiter.

  * Die Datenquelle lässt sich über **Datenquelle: … manuell ändern** unter der Karte auch von Hand wählen.

  * Eine gespeicherte Adresse wird mit **Ändern** und **Gespeicherte Adresse löschen** angezeigt.

Bei Problemen zuerst den Tab **Log** auswerten (Fehlermeldungen des Plugins, Netzwerk, fehlende Speicherung, Gemeinde nicht bei der gewählten Datenquelle verfügbar).


===== Konfiguration (Auszug) =====

  * **Abrufintervall:** nicht kürzer als **6 Stunden**; längere Intervalle sind möglich.

  * **Kategorienfilter:** nur relevante Abfallarten einbeziehen. Wird beim Wechsel auf einen anderen Entsorger automatisch geleert, weil die Kategorienamen je Entsorger verschieden sind.

  * **MQTT:** Ein/Aus; unter LoxBerry 3 typisch **„LoxBerry‑internen MQTT‑Broker verwenden"** mit **Retain**, wenn Abonnenten nur gelegentlich lesen.

  * **Topic‑Präfix:** Standard ''abfallio'', sofern kein Konflikt mit anderen Topics entsteht.

  * **Verschlüsselt verbinden (TLS):** wahlweise TLS (''mqtts://'', meist Port **8883**) oder Klartext (meist Port **1883**). Das Broker‑Zertifikat wird immer geprüft. Bei selbst signiertem Zertifikat über **„Zertifikat hochladen"** die Zertifikatsdatei des Brokers auswählen (z. B. vom LoxBerry heruntergeladen, auf dem der Broker läuft) – das Plugin prüft und speichert sie und zeigt an, für welche Namen und bis wann sie gilt. Ist das Zertifikat auf einen anderen Namen ausgestellt als der eingetragene Host (z. B. die IP‑Adresse), trägt das Plugin diesen Namen automatisch als **Zertifikatsname** ein. **„Speichern und Verbindung testen"** meldet Probleme im Klartext (Zertifikat nicht vertrauenswürdig, falscher Name, TLS/Klartext‑Port vertauscht, Anmeldung abgelehnt, Host nicht erreichbar).

  * Das gespeicherte MQTT‑Passwort wird in der Oberfläche nicht mehr angezeigt; leer lassen = unverändert. Die Zugangsdaten des LoxBerry‑Brokers werden nur an den LoxBerry‑Broker selbst übergeben, nie an einen anderen Host.

  * **Sprache** der Oberfläche: Deutsch oder Englisch. Die Wochentage folgen der Plugin‑Sprache, sonst der Systemsprache des LoxBerry.

**Nur api.abfall.io:** Die Regionsliste lässt sich im Abschnitt abfall.io **online aktualisieren**. Ein Service‑Schlüssel (32 Zeichen, hexadezimal), der nicht in der Liste steht, kann unter **Einstellungen für Entwickler** eingetragen werden.


===== Unterstützte Entsorger =====

Aktueller Stand: **{{SUPPORTED_OPERATOR_COUNT}} Entsorger** in acht Datenquellen, dazu der eigene Kalender‑Link. Bei Kreisen in Klammern sind nur die genannten Gemeinden angebunden. Die Karte im Plugin zeigt denselben Stand.

{{SUPPORTED_SOURCES_LIST}}


===== Screenshots (deutsche Oberfläche) =====

{{SCREENSHOT_GALLERY}}


===== Integration über MQTT =====

**(1)** **Einstellungen** → **MQTT‑Veröffentlichung aktivieren** → **Speichern**.

**(2)** Nach jedem **erfolgreichen** Abruf werden unter dem **Topic‑Präfix** (Standard %%abfallio%%) u. a. folgende Pfade befüllt:

  * %%abfallio/state%% — Gesamtdatensatz (JSON)

  * %%abfallio/last_fetch%% — Zeitpunkt des letzten Abrufs

  * %%abfallio/location%% — gespeicherter Standorttext

  * %%abfallio/categories_count%% — Anzahl der Kategorien

  * %%abfallio/status%% — **ok**, **no_future_dates** (Anbieter erreichbar, aber noch keine neuen Termine, z. B. zum Jahresende) oder **error**

  * %%abfallio/ok%% — **1** / **0** (0 = letzter Abruf fehlgeschlagen; die zwischengespeicherten Termine werden trotzdem weiter aktualisiert)

  * %%abfallio/last_success_unix%% — letzter erfolgreicher Abruf als Zahl (Unix‑Sekunden), z. B. für einen Watchdog in Loxone

  * %%abfallio/today%% / %%abfallio/tomorrow%% — Abfallarten von heute bzw. morgen, kommagetrennt (**-** = keine)

  * %%abfallio/today_any%% / %%abfallio/tomorrow_any%% — **1** / **0**

  * %%abfallio/next_days%% — kleinster **days**‑Wert über alle Abfallarten (**-1** = keine)

  * %%abfallio/calendar_end%% — letzter bekannter Abfuhrtermin (TT.MM.JJJJ, **-** = keiner); %%abfallio/calendar_end_lox%% derselbe Tag als Loxone‑Zeit

  * %%abfallio/calendar_days_left%% — Tage bis zum letzten bekannten Termin (**-1** = keiner)

  * %%abfallio/calendar_expiring%% — **1**, wenn die bekannten Termine in weniger als 21 Tagen enden (z. B. weil der Entsorger den neuen Jahreskalender noch nicht veröffentlicht hat), sonst **0**

  * Pro Abfallart: unter %%abfallio/categories/<Kurzname>/…%% die Felder **days**, **date**, **weekday**, **weekday_num**, **category**, **date_unix** (Unix‑Sekunden, lokale Mitternacht) und **date_lox** (Loxone‑Zeit: Sekunden seit 1.1.2009, lokal). Der **Kurzname** wird aus dem Anzeigenamen abgeleitet (ASCII‑sichere Darstellung für Topic‑Segmente). Topics von Abfallarten, die wegfallen, werden vom Broker entfernt.

  * **days** wird stündlich aus den gespeicherten Terminen neu berechnet (ohne Abruf beim Anbieter) und stimmt daher auch direkt nach Mitternacht.

**(3)** Test‑Abonnement aller Untertopics eines Präfixes (MQTT‑Client):

%%abfallio/#%%

**(4)** **Anbindung an den Loxone‑Miniserver** hängt von der **Firmware** und der gewählten Architektur ab (direktes MQTT am Miniserver oder z. B. **[[plugins:mqtt_gateway:start|MQTT Gateway]]** — dort die ausführliche Anbindungsdokumentation).


===== Integration über HTTP (ohne MQTT) =====

Virtuellen **HTTP‑Eingang** in der Loxone Config anlegen. **LOXBERRY** in den folgenden Zeilen durch **IP‑Adresse** oder **Hostname** des LoxBerry ersetzen (Beispiele: ''192.168.1.47'', ''loxberry.home''); **ohne** spitze Klammern.

Die Adressen stehen in **%%…%%**, damit DokuWiki die Zeilen nicht wie normalen Fließtext parst (Webadressen würden sonst oft zerrissen) und du sie **unverändert kopieren** kannst:

%%http://LOXBERRY/plugins/abfallio/loxone.php%%

Liefert pro Abfallart die Zeilen ''<Kategorie>_Days'', ''<Kategorie>_Date'', ''<Kategorie>_Weekday'' und ''<Kategorie>_WeekdayNum'' sowie für die Warnung vor Terminende ''Calendar_End'', ''Calendar_DaysLeft'' und ''Calendar_Expiring'' (gleiche Bedeutung wie die MQTT‑Topics ''calendar_*''). Befehlserkennung in Loxone z. B. ''\iRestabfall_Days: \i\v''.

%%http://LOXBERRY/plugins/abfallio/loxone.php?cat=RESTABFALL%%

Parameter **cat:** exakt der **Kategoriename** wie im Plugin unter **Status** angezeigt; ''RESTABFALL'' ist nur ein **Beispiel**.

%%http://LOXBERRY/plugins/abfallio/loxone.php?format=list%%

Die URLs sind sinnvoll nutzbar, wenn **Standort** gespeichert ist und unter **Status** bereits Daten eines erfolgreichen Abrufs sichtbar sind.


===== Weiterentwicklung =====

Geplante Änderungen richten sich nach **Issues/Feedback** und nach den Änderungen der angebundenen Plattformen. Weitere Datenquellen kommen nur hinzu, wenn sie als **Plattform** mehrere Entsorger abdecken — einzelne Entsorger mit eigenem Kalendersystem werden nicht einzeln nachgebaut; für sie gibt es den **Kalender‑Link**. Es gibt **keine verbindliche öffentliche Roadmap**.


===== Fragen und Fehler melden =====

**[[https://github.com/Holzmusik/loxberry-api-abfall-io/issues|GitHub Issues des Forks]]**

Für die Bearbeitung hilfreich:

  * **LoxBerry‑Version** und **Plugin‑Version**

  * **Datenquelle** und **Entsorger** (Kreis/Stadt reicht, keine vollständige Adresse nötig)

  * Kurz: **Schritte**, **erwartetes Verhalten**, **tatsächliches Verhalten**

  * Optional: Ausschnitt aus dem **Log‑Tab** des Plugins (ohne Passwörter und ohne unnötig private Daten)
