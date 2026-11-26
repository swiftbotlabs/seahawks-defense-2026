# Seattle Seahawks 2026 Defense Explorer

An open-source, mobile-first web app for exploring the Seattle Seahawks' 2026 defense: week-by-week EPA per play, success rate, yards per play and points allowed against the NFL average, splits by down and by pass or run with league ranks, player cards you can sort, 2026 vs 2025 on the same weeks, and the single plays that swung games.

Live app: https://apps.swiftbotlab.workers.dev/seahawks-d/

It is a static site (`site/`): plain HTML, CSS and JavaScript with no dependencies, no external requests, no cookies and no tracking.

## Data sources and license

All data comes from public [nflverse](https://github.com/nflverse/nflverse-data) releases, licensed CC-BY 4.0:

| File | Used for |
|---|---|
| [pbp/play_by_play_2026.csv.gz](https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2026.csv.gz) | Team defense per game: EPA, success, yards, downs, sacks, QB hits, takeaways, single plays |
| [pbp/play_by_play_2025.csv.gz](https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2025.csv.gz) | 2025 comparison |
| [stats_player/stats_player_week_2026.csv](https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_2026.csv) | Player tackles, TFL, sacks, QB hits, INT, passes defended, forced fumbles |
| [stats_player/stats_player_week_2025.csv](https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_2025.csv) | 2025 player totals |
| [pfr_advstats/advstats_week_def_2026.csv](https://github.com/nflverse/nflverse-data/releases/download/pfr_advstats/advstats_week_def_2026.csv) | Pro Football Reference advanced defense (via nflverse): pressures, hurries, blitzes, targets, coverage yards, missed tackles |
| [schedules/games.csv](https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv) | Final scores, opponents, points allowed |

Data: nflverse (CC-BY 4.0). Not affiliated with the NFL or the Seattle Seahawks.

Code in this repository: MIT license (see `LICENSE`).

## Rebuild (one command)

```sh
python3 build.py && python3 check.py
```

`build.py` (Python 3 standard library only) downloads the files above into `raw/`, keeps final regular-season games only, and writes `site/data.json`. `python3 build.py --offline` reuses files already in `raw/`. `check.py` cross-checks Seattle's final scores and season totals against ESPN's public JSON and writes `site/crosscheck.json`; it exits non-zero if any score differs.

Preview locally: `cd site && python3 -m http.server 8000`, then open http://localhost:8000/.

## How the numbers are computed

`data.json` holds per-team, per-week sums for every defense in the league (2026 and 2025), Seattle's games, player weekly rows and the top single plays. The browser (`site/app.js`) computes every rate and rank from those sums, so the week-range and opponent filters recompute everything, league ranks included.

- **Plays counted:** pbp rows with `season_type == "REG"`, `pass == 1 or rush == 1`, and a non-missing `epa` (the standard nflfastR filter), grouped by `defteam` and `week`. Sacks and scrambles count as pass plays.
- **EPA per play** = mean(`epa`). **Success rate** = mean(`success`). **Yards per play** = mean(`yards_gained`).
- **Sack rate** = `sack` / dropbacks (`qb_dropback == 1`); **sack + QB-hit rate** = (`sack` or `qb_hit`) / dropbacks.
- **Takeaways** = interceptions (`interception == 1`, credited to `defteam`) plus fumbles lost on any play, including muffed punts (`fumble_lost == 1`, credited to `fumble_recovery_1_team`), as ESPN counts them.
- **Explosive play** = pass play with `yards_gained >= 20` or run with `yards_gained >= 10`.
- **3rd-down conversion** = `first_down == 1` on `down == 3` plays.
- **Points allowed** = opponent's final score in `games.csv` (games with a result only).
- **NFL average** = all other defenses pooled over the same weeks. **Rank** 1 = best of 32, ties share a rank. Weekly ranks are among teams that played that week. With an opponent selected, ranks are hidden (one opponent cannot be ranked against full weeks).
- **Players:** Seattle rows with `position_group` DL, LB or DB from the weekly player stats (`def_tackles_solo`, `def_tackle_assists`, `def_tackles_for_loss`, `def_sacks`, `def_qb_hits`, `def_interceptions`, `def_pass_defended`, `def_fumbles_forced`), joined by name to PFR rows (`def_pressures`, `def_times_hurried`, `def_times_blitzed`, `def_targets`, `def_completions_allowed`, `def_yards_allowed`, `def_missed_tackles`).

## Coverage and known gaps

- The 2026 season is in progress. The build of 2026-11-26 covers Seattle weeks 1-10 (bye in week 11) and league games through week 12's first game. Rebuild to add later weeks.
- No team pressure rate: play-by-play has no pressure flag, and PFR player pressures double-count shared pressures. Pressures are shown per player.
- Cross-check against ESPN (2026-11-26): 10/10 final scores match; sacks (27), interceptions (8), tackles for loss (65), forced fumbles (6) and team takeaways (13: 8 INT + 5 fumble recoveries) match. Tackles differ (ESPN 649 total includes special-teams and non-defensive players; this app counts DL/LB/DB only: 606) and passes defended differ by one (37 vs 38).
