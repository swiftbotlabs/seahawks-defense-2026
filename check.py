#!/usr/bin/env python3
"""Cross-check site/data.json against a second public source (ESPN public JSON).

Writes site/crosscheck.json. Exit 1 if a score does not match (hard gate);
stat differences are reported, not fatal, because the sources define them differently.
"""
import json
import os
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "site", "data.json")
OUT = os.path.join(HERE, "site", "crosscheck.json")
SCHED = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/sea/schedule?season=2026&seasontype=2"
STATS = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/2026/types/2/teams/26/statistics"
ABBR = {"WSH": "WAS", "LAR": "LA"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "seahawks-defense-explorer-check"})
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read(5 * 1024 * 1024 + 1)
    if len(body) > 5 * 1024 * 1024:
        raise SystemExit("response too large")
    return json.loads(body)


def main():
    d = json.load(open(DATA))
    ours = {g["w"]: g for g in d["games"]}
    sched = get(SCHED)
    score_rows, bad = [], 0
    for e in sched.get("events", []):
        c = e["competitions"][0]
        if not c.get("status", {}).get("type", {}).get("completed"):
            continue
        wk = e["week"]["number"]
        sc = {ABBR.get(t["team"]["abbreviation"], t["team"]["abbreviation"]): int(float(t["score"]["value"]))
              for t in c["competitors"]}
        opp = [k for k in sc if k != "SEA"][0]
        g = ours.get(wk)
        ok = bool(g) and g["opp"] == opp and g["pa"] == sc[opp] and g["pf"] == sc["SEA"]
        bad += 0 if ok else 1
        score_rows.append({"w": wk, "opp": opp, "espn_pa": sc[opp], "ours_pa": g["pa"] if g else None, "ok": ok})
    if len(score_rows) != len(ours):
        bad += 1

    tot = {}
    for p in d["players"]:
        for rec in p["wk"].values():
            for k, v in rec.items():
                tot[k] = tot.get(k, 0) + v
    espn = {}
    for cat in get(STATS)["splits"]["categories"]:
        for s in cat["stats"]:
            espn[s["name"]] = s["value"]
    pairs = [("Sacks", "sacks", tot.get("sk", 0)),
             ("Interceptions", "interceptions", tot.get("int", 0)),
             ("Tackles for loss", "tacklesForLoss", tot.get("tfl", 0)),
             ("Forced fumbles", "fumblesForced", tot.get("ff", 0)),
             ("Passes defended", "passesDefended", tot.get("pd", 0)),
             ("Solo tackles", "soloTackles", tot.get("solo", 0)),
             ("Total tackles", "totalTackles", tot.get("solo", 0) + tot.get("ast", 0)),
             ("Takeaways (team)", "totalTakeaways", sum(r[d["fields"].index("to")] for r in d["league"] if r[0] == "SEA"))]
    stat_rows = [{"stat": a, "espn": espn.get(b), "ours": round(c, 1),
                  "ok": espn.get(b) is not None and abs(espn[b] - c) < 0.01} for a, b, c in pairs]
    out = {"checked": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
           "sources": [SCHED, STATS], "scores": score_rows, "stats": stat_rows}
    with open(OUT, "w") as f:
        json.dump(out, f, indent=1)
    print(f"scores checked={len(score_rows)} mismatched={bad}; stats matched="
          f"{sum(r['ok'] for r in stat_rows)}/{len(stat_rows)}")
    for r in stat_rows:
        if not r["ok"]:
            print(f"  differs: {r['stat']} ESPN={r['espn']} ours={r['ours']}")
    if bad or not score_rows:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
