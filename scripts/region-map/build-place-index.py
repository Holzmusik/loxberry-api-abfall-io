"""
Builds webfrontend/htmlauth/region-places.json: the search index of the region map
(municipality / village name -> district AGS), loaded lazily on the first search.

  python scripts/region-map/build-place-index.py <GN250.csv> [places.json]

<GN250.csv>: BKG "Geographische Namen 1:250 000" (gn250.utm32s.csv.zip,
  https://daten.gdz.bkg.bund.de/produkte/sonstige/gn250/aktuell/) - all municipalities
  (AX_Gemeinde) and settlements / villages (AX_Ortslage) with their municipality key.
[places.json]: optional dump of the first address level of every data source
  ([{provider, key, level, names}], made by a one-off crawl) - adds the names the sources use
  themselves. Names are only kept for districts that source covers
  (webfrontend/htmlauth/region-coverage.json).
Licence of the BKG data: dl-de/by-2-0, "(c) GeoBasis-DE / BKG (2026)".

Output: {"<AGS of district>": ["Name", "Village|Municipality", ...]}.
"""
import csv, json, os, re, sys

root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
by = {}


def add(ags, name, gemeinde=""):
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    gemeinde = re.sub(r"\s+", " ", str(gemeinde or "")).strip()
    if len(name) < 2 or len(name) > 60:
        return
    by.setdefault(ags, set()).add(name if not gemeinde or gemeinde == name else name + "|" + gemeinde)


with open(sys.argv[1], encoding="utf-8-sig", newline="") as f:
    for r in csv.DictReader(f, delimiter=";"):
        if r["OBA"] not in ("AX_Gemeinde", "AX_Ortslage") or len(r["AGS"]) != 8:
            continue
        add(r["AGS"][:5], r["NAME"], r["GEMEINDE"] if r["OBA"] == "AX_Ortslage" else "")

if len(sys.argv) > 2:
    cov = json.load(open(os.path.join(root, "webfrontend/htmlauth/region-coverage.json"), encoding="utf-8"))
    areas = {(o["provider"], str(o["key"]).lower()): [a["ags"] for a in o["areas"]] for o in cov["operators"]}
    for p in json.load(open(sys.argv[2], encoding="utf-8")):
        ags = areas.get((p["provider"], str(p["key"]).lower()))
        # street-level lists (single-city keys) are streets, not places
        if not ags or p.get("level") == "strasse":
            continue
        for n in p.get("names") or []:
            target_ags = ags[0] if len(ags) == 1 else None
            m = re.match(r"^(SLF-RU|SOK)-(.+)$", n)  # ZASO: prefix names the district
            if m:
                target_ags, n = {"SLF-RU": "16073", "SOK": "16075"}[m.group(1)], m.group(2)
            if not target_ags:
                continue  # multi-district list without a hint
            n = re.sub(r"\s*\(.*?\)\s*$", "", n)  # "(Ort)" suffixes
            plain = n.casefold()
            # skip if the official data already has this name in the district (with or without municipality)
            if any(e.split("|")[0].casefold() == plain for e in by.get(target_ags, ())):
                continue
            add(target_ags, n)

out = {ags: sorted(names, key=str.casefold) for ags, names in sorted(by.items())}
target = os.path.join(root, "webfrontend/htmlauth/region-places.json")
with open(target, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print(sum(len(v) for v in out.values()), "names in", len(out), "districts ->", target, os.path.getsize(target), "bytes")
