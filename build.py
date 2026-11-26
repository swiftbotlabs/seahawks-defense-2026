#!/usr/bin/env python3
"""Build site/data.json for the Seattle Seahawks 2026 defense explorer.

One command:  python3 build.py            (downloads raw files, then builds)
              python3 build.py --offline  (reuse files already in raw/)

Standard library only. Every number in data.json comes from a named nflverse
file and column (see README.md "How numbers are computed").
"""
import csv
import gzip
import io
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
OUT = os.path.join(HERE, "site", "data.json")
TEAM = "SEA"
SEASON = 2026
PREV = 2025
BASE = "https://github.com/nflverse/nflverse-data/releases/download/"
FILES = {
    "pbp2026": "pbp/play_by_play_2026.csv.gz",
    "pbp2025": "pbp/play_by_play_2025.csv.gz",
    "players2026": "stats_player/stats_player_week_2026.csv",
    "players2025": "stats_player/stats_player_week_2025.csv",
    "pfrdef2026": "pfr_advstats/advstats_week_def_2026.csv",
    "games": "schedules/games.csv",
}
MAX_BYTES = 60 * 1024 * 1024          # per compressed download
MAX_UNZIPPED = 400 * 1024 * 1024      # per decompressed pbp file

csv.field_size_limit(10 * 1024 * 1024)


def download(key):
    url = BASE + FILES[key]
    dest = os.path.join(RAW, os.path.basename(FILES[key]))
    req = urllib.request.Request(url, headers={"User-Agent": "seahawks-defense-explorer-build"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if r.status != 200:
            raise SystemExit(f"download failed {r.status} {url}")
        buf = io.BytesIO()
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            buf.write(chunk)
            if buf.tell() > MAX_BYTES:
                raise SystemExit(f"download too large: {url}")
    data = buf.getvalue()
    if dest.endswith(".gz") and data[:2] != b"\x1f\x8b":
        raise SystemExit(f"not gzip: {url}")
    if dest.endswith(".csv") and not data[:200].decode("ascii", "replace").count(","):
        raise SystemExit(f"not csv: {url}")
    tmp = dest + ".part"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, dest)
    print(f"downloaded {FILES[key]} ({len(data)} bytes)", flush=True)


class CappedReader(io.RawIOBase):
    def __init__(self, f, cap):
        self.f, self.cap, self.n = f, cap, 0

    def readable(self):
        return True

    def readinto(self, b):
        data = self.f.read(len(b))
        self.n += len(data)
        if self.n > self.cap:
            raise SystemExit("decompressed size cap exceeded")
        b[: len(data)] = data
        return len(data)


def rows(key):
    path = os.path.join(RAW, os.path.basename(FILES[key]))
    if path.endswith(".gz"):
        raw = io.BufferedReader(CappedReader(gzip.open(path, "rb"), MAX_UNZIPPED))
        return csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8", newline=""))
    return csv.DictReader(open(path, encoding="utf-8", newline=""))


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def r4(x):
    return round(x, 4)


# ---------------------------------------------------------------- schedule
def load_games():
    out = {}
    for g in rows("games"):
        if g["game_type"] != "REG" or int(g["season"]) not in (SEASON, PREV):
            continue
        if g["result"] == "" or g["home_score"] == "":
            continue  # not played / not final yet
        out[g["game_id"]] = {
            "season": int(g["season"]), "week": int(g["week"]), "date": g["gameday"],
            "home": g["home_team"], "away": g["away_team"],
            "hs": int(g["home_score"]), "as": int(g["away_score"]),
        }
    return out


# ---------------------------------------------------------------- pbp
# per (team-on-defense, week) sums.  key fields kept compact for the browser
SUM_FIELDS = ["n", "epa", "succ", "yds", "pn", "pepa", "psucc", "rn", "repa", "rsucc",
              "db", "sk", "hit", "to", "td3a", "td3c",
              "n1", "e1", "s1", "n2", "e2", "s2", "n3", "e3", "s3", "n4", "e4", "s4",
              "expl"]


def empty():
    return {k: 0.0 for k in SUM_FIELDS}


def scan_pbp(key, season, games, keep_plays):
    agg = {}      # (defteam, week) -> sums
    plays = []    # SEA plays for top lists
    seen_games = set()
    for p in rows(key):
        if p["season_type"] != "REG" or p["game_id"] not in games:
            continue
        seen_games.add(p["game_id"])
        # Takeaways (ESPN's definition: interceptions + fumbles recovered from the other team, on any play incl. muffed punts),
        # credited to the team that gained the ball; counted before the scrimmage-play filter below.
        tk = None
        if p["interception"] == "1":
            tk = p["defteam"]
        elif p["fumble_lost"] == "1":
            tk = p.get("fumble_recovery_1_team") or p["defteam"]
        if tk:
            agg.setdefault((tk, int(p["week"])), empty())["to"] += 1
        if p["pass"] != "1" and p["rush"] != "1":
            continue
        epa = num(p["epa"])
        if epa is None:
            continue
        d = p["defteam"]
        wk = int(p["week"])
        a = agg.setdefault((d, wk), empty())
        succ = 1.0 if p["success"] == "1" else 0.0
        yds = num(p["yards_gained"]) or 0.0
        a["n"] += 1; a["epa"] += epa; a["succ"] += succ; a["yds"] += yds
        if p["pass"] == "1":
            a["pn"] += 1; a["pepa"] += epa; a["psucc"] += succ
        else:
            a["rn"] += 1; a["repa"] += epa; a["rsucc"] += succ
        if p["qb_dropback"] == "1":
            a["db"] += 1
            if p["sack"] == "1":
                a["sk"] += 1
            if p["sack"] == "1" or p["qb_hit"] == "1":
                a["hit"] += 1
        dn = p["down"]
        if dn in ("1", "2", "3", "4"):
            a["n" + dn] += 1; a["e" + dn] += epa; a["s" + dn] += succ
        if dn == "3":
            a["td3a"] += 1
            if p["first_down"] == "1":
                a["td3c"] += 1
        if (p["pass"] == "1" and yds >= 20) or (p["rush"] == "1" and yds >= 10):
            a["expl"] += 1
        if keep_plays and d == TEAM:
            plays.append({
                "w": wk, "opp": p["posteam"], "q": int(num(p["qtr"]) or 0),
                "dn": int(dn) if dn else 0, "dist": int(num(p["ydstogo"]) or 0),
                "t": "pass" if p["pass"] == "1" else "run", "y": int(yds),
                "epa": r4(epa), "desc": p["desc"] if len(p["desc"]) <= 240 else p["desc"][:239].rstrip() + "\u2026", "clock": p["time"],
            })
    return agg, plays, seen_games


# ---------------------------------------------------------------- players
PLAYER_COLS = {
    "solo": "def_tackles_solo", "ast": "def_tackle_assists", "tfl": "def_tackles_for_loss",
    "sk": "def_sacks", "qbh": "def_qb_hits", "int": "def_interceptions",
    "pd": "def_pass_defended", "ff": "def_fumbles_forced", "td": "def_tds",
}
PFR_COLS = {
    "prs": "def_pressures", "hur": "def_times_hurried", "blz": "def_times_blitzed",
    "tgt": "def_targets", "cmp": "def_completions_allowed", "yda": "def_yards_allowed",
    "mt": "def_missed_tackles", "tdA": "def_receiving_td_allowed",
}


def norm(name):
    n = name.lower().replace(".", "").replace("'", "").replace("-", " ")
    for suf in (" jr", " sr", " ii", " iii", " iv"):
        if n.endswith(suf):
            n = n[: -len(suf)]
    return " ".join(n.split())


def load_players(key, season, games):
    weekly = {}
    info = {}
    for r in rows(key):
        if r["team"] != TEAM or r["season_type"] != "REG" or r["position_group"] not in ("DL", "LB", "DB"):
            continue
        if r["game_id"] not in games:
            continue
        pid = r["player_id"]
        info[pid] = {"name": r["player_display_name"], "pos": r["position"], "grp": r["position_group"]}
        rec = {k: (num(r[c]) or 0.0) for k, c in PLAYER_COLS.items()}
        weekly[(pid, int(r["week"]))] = rec
    return weekly, info


def load_pfr(info, games):
    by_norm = {norm(v["name"]): pid for pid, v in info.items()}
    out, unmatched = {}, set()
    for r in rows("pfrdef2026"):
        if r["team"] != TEAM or r["game_type"] != "REG" or r["game_id"] not in games:
            continue
        pid = by_norm.get(norm(r["pfr_player_name"]))
        if pid is None:
            unmatched.add(r["pfr_player_name"])
            continue
        out[(pid, int(r["week"]))] = {k: (num(r[c]) or 0.0) for k, c in PFR_COLS.items()}
    return out, sorted(unmatched)


# ---------------------------------------------------------------- main
def main():
    os.makedirs(RAW, exist_ok=True)
    if "--offline" not in sys.argv:
        for k in FILES:
            download(k)
    fetched = datetime.fromtimestamp(
        min(os.path.getmtime(os.path.join(RAW, os.path.basename(f))) for f in FILES.values()),
        tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    games = load_games()
    g26 = {k: v for k, v in games.items() if v["season"] == SEASON}
    g25 = {k: v for k, v in games.items() if v["season"] == PREV}

    agg26, plays, seen26 = scan_pbp("pbp2026", SEASON, g26, True)
    agg25, _, seen25 = scan_pbp("pbp2025", PREV, g25, False)
    missing = sorted(set(g26) - seen26)

    def points_allowed(gs):
        pa = {}
        for gid, g in gs.items():
            pa[(g["home"], g["week"])] = (g["as"], g["away"], gid, g["hs"])
            pa[(g["away"], g["week"])] = (g["hs"], g["home"], gid, g["as"])
        return pa

    def league_table(agg, gs):
        pa = points_allowed(gs)
        tbl = []
        for (team, wk), a in sorted(agg.items()):
            if (team, wk) not in pa:
                continue
            row = [team, wk, pa[(team, wk)][0]] + [r4(a[k]) for k in SUM_FIELDS]
            tbl.append(row)
        return tbl

    lg26 = league_table(agg26, g26)
    lg25 = league_table(agg25, g25)

    pa26 = points_allowed(g26)
    sea_games = []
    for (team, wk), v in sorted(pa26.items(), key=lambda x: x[0][1]):
        if team != TEAM:
            continue
        g = g26[v[2]]
        sea_games.append({"w": wk, "opp": v[1], "home": g["home"] == TEAM, "date": g["date"],
                          "pa": v[0], "pf": v[3], "gid": v[2]})

    weekly, info = load_players("players2026", SEASON, g26)
    pfr, unmatched = load_pfr(info, g26)
    players = []
    for pid, meta in info.items():
        wks = {}
        for (p, wk), rec in weekly.items():
            if p == pid:
                wks[wk] = {k: v for k, v in rec.items() if v}
        for (p, wk), rec in pfr.items():
            if p == pid:
                wks.setdefault(wk, {}).update({k: v for k, v in rec.items() if v})
        players.append({"id": pid, **meta, "wk": {str(k): v for k, v in sorted(wks.items())}})

    # 2025 SEA season player leaders (for the comparison block)
    w25, i25 = load_players("players2025", PREV, g25)
    lead25 = {}
    for (pid, wk), rec in w25.items():
        t = lead25.setdefault(pid, {"name": i25[pid]["name"], "sk": 0, "int": 0, "qbh": 0, "tk": 0, "pd": 0})
        t["sk"] += rec["sk"]; t["int"] += rec["int"]; t["qbh"] += rec["qbh"]; t["pd"] += rec["pd"]
        t["tk"] += rec["solo"] + rec["ast"]

    plays.sort(key=lambda p: p["epa"])
    best = plays[:30]
    worst = plays[-30:][::-1]

    weeks26 = sorted({g["w"] for g in sea_games})
    league_weeks = sorted({r[1] for r in lg26})
    out = {
        "meta": {
            "team": TEAM, "season": SEASON, "prev": PREV, "fetched": fetched,
            "built": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "sea_weeks": weeks26, "league_weeks": league_weeks,
            "league_games_2026": len(g26), "league_games_2025": len(g25),
            "pbp_missing_games": missing,
            "pfr_unmatched": unmatched,
            "sources": [{"key": k, "file": FILES[k], "url": BASE + FILES[k]} for k in FILES],
        },
        "fields": ["team", "week", "pa"] + SUM_FIELDS,
        "league": lg26,
        "league_prev": lg25,
        "games": sea_games,
        "players": sorted(players, key=lambda p: p["name"]),
        "prev_leaders": sorted(lead25.values(), key=lambda t: -t["tk"])[:40],
        "plays_best": best,
        "plays_worst": worst,
    }
    if not sea_games or not lg26 or not players:
        raise SystemExit("empty build: refusing to write data.json")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"wrote {OUT}: {os.path.getsize(OUT)} bytes; SEA weeks {weeks26}; "
          f"league games 2026={len(g26)} 2025={len(g25)}; players={len(players)}; "
          f"pbp missing games={missing}; pfr unmatched={unmatched}", flush=True)


if __name__ == "__main__":
    main()
