/* Seattle Seahawks 2026 defense explorer. No dependencies, no tracking.
   Every number is computed in this file from data.json (built by build.py from nflverse files). */
(function () {
  "use strict";
  var REPO_URL = "https://github.com/swiftbotlabs/seahawks-defense-2026";
  var D, F, IDX = {}, LG = [], LGP = [], CX = null;
  var state = { from: 1, to: 18, opp: "", metric: "epa", sort: "tk", grp: "" };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ord(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function f2(x) { return (x >= 0 ? "+" : "") + x.toFixed(3); }
  function pct(x) { return (x * 100).toFixed(1) + "%"; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------------- metrics: each is f(sum) where sum aggregates the nflverse-derived fields */
  var M = {
    epa:  { name: "EPA per play", short: "EPA/play", f: function (s) { return s.epa / s.n; }, fmt: f2, low: true, src: "pbp: mean(epa), pass==1 or rush==1" },
    succ: { name: "Success rate allowed", short: "Success rate", f: function (s) { return s.succ / s.n; }, fmt: pct, low: true, src: "pbp: mean(success)" },
    ypp:  { name: "Yards per play", short: "Yards/play", f: function (s) { return s.yds / s.n; }, fmt: function (x) { return x.toFixed(2); }, low: true, src: "pbp: mean(yards_gained)" },
    pa:   { name: "Points allowed", short: "Points allowed", f: function (s) { return s.pa / s.g; }, fmt: function (x) { return x.toFixed(1); }, low: true, src: "schedules games.csv: opponent score" },
    pepa: { name: "Pass EPA per play", f: function (s) { return s.pepa / s.pn; }, fmt: f2, low: true },
    repa: { name: "Run EPA per play", f: function (s) { return s.repa / s.rn; }, fmt: f2, low: true },
    sk:   { name: "Sack rate", f: function (s) { return s.sk / s.db; }, fmt: pct, low: false },
    hit:  { name: "Sack + QB hit rate", f: function (s) { return s.hit / s.db; }, fmt: pct, low: false },
    td3:  { name: "3rd-down conversion allowed", f: function (s) { return s.td3c / s.td3a; }, fmt: pct, low: true },
    expl: { name: "Explosive-play rate", f: function (s) { return s.expl / s.n; }, fmt: pct, low: true },
    to:   { name: "Takeaways per game", f: function (s) { return s.to / s.g; }, fmt: function (x) { return x.toFixed(2); }, low: false }
  };
  [1, 2, 3, 4].forEach(function (d) {
    M["d" + d] = { name: ["1st", "2nd", "3rd", "4th"][d - 1] + " down", f: function (s) { return s["e" + d] / s["n" + d]; }, fmt: f2, low: true, nkey: "n" + d };
  });

  function zero() { var s = { g: 0, pa: 0 }; F.slice(3).forEach(function (k) { s[k] = 0; }); return s; }
  function add(s, r) { s.g += 1; s.pa += r[IDX.pa]; for (var i = 3; i < F.length; i++) s[F[i]] += r[i]; return s; }

  // per-team sums over a week range (league table rows: [team, week, pa, ...fields])
  function teamSums(rows, from, to, oppFilterTeam) {
    var t = {};
    rows.forEach(function (r) {
      if (r[1] < from || r[1] > to) return;
      if (oppFilterTeam && r[0] === "SEA" && !oppFilterTeam(r[1])) return;
      add(t[r[0]] || (t[r[0]] = zero()), r);
    });
    return t;
  }
  function pooled(t, excl) { var s = zero(); Object.keys(t).forEach(function (k) { if (k === excl) return; var x = t[k]; s.g += x.g; s.pa += x.pa; F.slice(3).forEach(function (f) { s[f] += x[f]; }); }); return s; }
  // rank 1 = best; ties share the better rank
  function rankOf(t, team, m) {
    var mine = m.f(t[team]); if (!isFinite(mine)) return null;
    var better = 0, n = 0;
    Object.keys(t).forEach(function (k) { var v = m.f(t[k]); if (!isFinite(v)) return; n++; if (m.low ? v < mine - 1e-12 : v > mine + 1e-12) better++; });
    return { r: better + 1, n: n };
  }

  function seaWeeks() { return D.games.filter(function (g) { return g.w >= state.from && g.w <= state.to && (!state.opp || g.opp === state.opp); }); }
  function oppOk(w) { if (!state.opp) return true; return D.games.some(function (g) { return g.w === w && g.opp === state.opp; }); }

  /* ---------------- hero (fixed to the full season so the headline never depends on filters) */
  function hero() {
    var all = teamSums(D.league, 1, 99);
    var nT = Object.keys(all).length;
    var ypp = rankOf(all, "SEA", M.ypp), ex = rankOf(all, "SEA", M.expl), to = rankOf(all, "SEA", M.to), ep = rankOf(all, "SEA", M.epa);
    var s = all.SEA;
    var lede = $("insight");
    lede.textContent = "";
    function b(t) { lede.appendChild(el("b", null, t)); }
    function tx(t) { lede.appendChild(document.createTextNode(t)); }
    tx("Through " + s.g + " games, Seattle gives up ");
    b(M.ypp.f(s).toFixed(2) + " yards per play");
    tx(ypp.r === 1 ? ", the fewest in the NFL, " : " (" + ord(ypp.r) + " of " + nT + "), ");
    tx("and big plays almost never happen: ");
    b(pct(M.expl.f(s)) + " of snaps go for 20+ yards passing or 10+ rushing");
    tx(ex.r === 1 ? ", the lowest rate in the league. " : " (" + ord(ex.r) + "). ");
    tx(to.r > 16 ? "The catch: it takes the ball away just " + s.to + " times, " : "It has also taken the ball away " + s.to + " times, ");
    lede.appendChild(el("b", to.r > 16 ? "neg" : null, ord(to.r) + " of " + nT + " in takeaways per game"));
    tx(".");
    var tiles = [
      ["Yards per play allowed", M.ypp.fmt(M.ypp.f(s)), ypp],
      ["Explosive-play rate", pct(M.expl.f(s)), ex],
      ["EPA per play allowed", f2(M.epa.f(s)), ep],
      ["Takeaways per game", M.to.fmt(M.to.f(s)), to]
    ];
    var wrap = $("tiles"); wrap.textContent = "";
    tiles.forEach(function (t) { wrap.appendChild(tile(t[0], t[1], t[2])); });
    var wk = D.meta.sea_weeks;
    var lw = D.meta.league_weeks;
    $("coverage").textContent = "Coverage: Seattle weeks " + wk[0] + "–" + wk[wk.length - 1] + " (" + wk.length + " games" +
      (missingWeeks(wk).length ? "; bye week " + missingWeeks(wk).join(", ") : "") + "). League data through week " + lw[lw.length - 1] +
      " (" + D.meta.league_games_2026 + " completed games). Ranks are among all 32 defenses. Data fetched " + D.meta.fetched + ".";
  }
  // a bye = a league week with (nearly) a full slate of final games in which Seattle did not play
  function missingWeeks(wk) { return D.meta.league_weeks.filter(function (w) { return wk.indexOf(w) < 0 && weekRows(w).length >= 24; }); }
  function tile(k, v, rk) {
    var t = el("div", "tile");
    t.appendChild(el("div", "k", k)); t.appendChild(el("div", "v", v));
    if (rk) { var r = el("div", "r " + (rk.r <= 8 ? "top" : rk.r > 24 ? "low" : ""), ord(rk.r) + " of " + rk.n); t.appendChild(r); }
    else t.appendChild(el("div", "r", "rank n/a with opponent filter"));
    return t;
  }

  /* ---------------- filters */
  function initFilters() {
    var weeks = D.meta.league_weeks, sw = D.meta.sea_weeks;
    state.from = weeks[0]; state.to = weeks[weeks.length - 1];
    ["wFrom", "wTo"].forEach(function (id) {
      var s = $(id);
      weeks.forEach(function (w) { var o = el("option", null, w + (sw.indexOf(w) < 0 ? (w < sw[sw.length - 1] || missingWeeks(sw).indexOf(w) >= 0 ? " (bye)" : " (no SEA game yet)") : "")); o.value = w; s.appendChild(o); });
    });
    $("wFrom").value = state.from; $("wTo").value = state.to;
    var opps = []; D.games.forEach(function (g) { if (opps.indexOf(g.opp) < 0) opps.push(g.opp); }); opps.sort();
    opps.forEach(function (o) { var op = el("option", null, o); op.value = o; $("opp").appendChild(op); });
    $("wFrom").onchange = function () { state.from = +this.value; if (state.from > state.to) { state.to = state.from; $("wTo").value = state.to; } render(); };
    $("wTo").onchange = function () { state.to = +this.value; if (state.to < state.from) { state.from = state.to; $("wFrom").value = state.from; } render(); };
    $("opp").onchange = function () { state.opp = this.value; render(); };
    $("reset").onclick = function () { state.from = weeks[0]; state.to = weeks[weeks.length - 1]; state.opp = ""; $("wFrom").value = state.from; $("wTo").value = state.to; $("opp").value = ""; render(); };
  }

  /* ---------------- trend chart */
  var TREND = ["epa", "succ", "ypp", "pa"];
  function initTabs() {
    var tabs = $("metricTabs");
    TREND.forEach(function (k) {
      var b = el("button", null, M[k].short); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.k = k;
      b.onclick = function () { state.metric = k; renderTrend(); };
      tabs.appendChild(b);
    });
  }
  function weekRows(w) { return LG.filter(function (r) { return r[1] === w; }); }
  function renderTrend() {
    Array.prototype.forEach.call($("metricTabs").children, function (b) { b.setAttribute("aria-selected", b.dataset.k === state.metric ? "true" : "false"); });
    var m = M[state.metric], gs = seaWeeks();
    var pts = gs.map(function (g) {
      var t = {}; weekRows(g.w).forEach(function (r) { t[r[0]] = add(zero(), r); });
      var lg = pooled(t, "SEA");
      return { w: g.w, opp: g.opp, home: g.home, v: m.f(t.SEA), lg: m.f(lg), rk: rankOf(t, "SEA", m), pa: g.pa, pf: g.pf };
    });
    $("trendSub").textContent = m.name + " by game, Seattle vs the NFL average that week (all other defenses pooled). Lower is better. The number under each game is Seattle’s rank that week among the defenses that played.";
    var box = $("trendChart");
    if (!pts.length) { box.innerHTML = '<p class="empty">No Seattle games in this filter.</p>'; $("trendTable").textContent = ""; return; }
    var W = box.clientWidth || 340, H = W < 500 ? 250 : 300, L = 44, R = 16, T = 16, B = 54;
    var vals = []; pts.forEach(function (p) { vals.push(p.v, p.lg); });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (state.metric === "pa" || state.metric === "ypp" || state.metric === "succ") lo = Math.min(lo, 0);
    var pad = (hi - lo) * 0.12 || 0.1; lo -= state.metric === "epa" ? pad : 0; hi += pad;
    var ticks = niceTicks(lo, hi, 5); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    var n = pts.length, step = (W - L - R) / n;
    var x = function (i) { return L + step * (i + 0.5); }, y = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(m.name) + ' by week">';
    ticks.forEach(function (t) { s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text x="' + (L - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + esc(m.fmt(t)) + "</text>"; });
    if (state.metric === "epa" && lo < 0 && hi > 0) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="currentColor" stroke-opacity=".35"/>';
    s += '<g id="hls"></g>';
    s += '<path class="nfl" d="' + pts.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.lg).toFixed(1); }).join("") + '"/>';
    s += '<path class="sea" d="' + pts.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1); }).join("") + '"/>';
    pts.forEach(function (p, i) {
      s += '<circle class="dot" cx="' + x(i) + '" cy="' + y(p.v) + '" r="5"/>';
      s += '<text x="' + x(i) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + (W < 500 ? "" : "W") + p.w + "</text>";
      s += '<text x="' + x(i) + '" y="' + (H - B + 30) + '" text-anchor="middle">' + esc(p.opp) + "</text>";
      var rc = p.rk ? (p.rk.r <= 8 ? "rk top" : p.rk.r > p.rk.n - 8 ? "rk low" : "rk") : "rk";
      s += '<text class="' + rc + '" x="' + x(i) + '" y="' + (H - B + 46) + '" text-anchor="middle">' + (p.rk ? "#" + p.rk.r : "") + "</text>";
      s += '<rect class="hit" data-i="' + i + '" x="' + (x(i) - step / 2) + '" y="' + T + '" width="' + step + '" height="' + (H - T - 10) + '"/>';
    });
    var lp = pts[n - 1];
    s += "</svg>";
    box.innerHTML = s;
    var svg = box.querySelector("svg");
    Array.prototype.forEach.call(svg.querySelectorAll(".hit"), function (r) {
      var show = function (ev) {
        var p = pts[+r.dataset.i];
        svg.querySelector("#hls").innerHTML = '<rect class="hl" x="' + r.getAttribute("x") + '" y="' + T + '" width="' + step + '" height="' + (H - T - B + 4) + '" rx="6"/>';
        tipShow(ev, "Week " + p.w + (p.home ? " vs " : " at ") + p.opp + " (" + p.pf + "–" + p.pa + ")",
          ["Seattle: " + m.fmt(p.v), "NFL avg: " + m.fmt(p.lg), p.rk ? "Rank: " + ord(p.rk.r) + " of " + p.rk.n : ""]);
      };
      r.addEventListener("mousemove", show); r.addEventListener("click", show);
      r.addEventListener("mouseleave", function () { tipHide(); svg.querySelector("#hls").innerHTML = ""; });
    });
    var leg = $("trendLegend"); leg.innerHTML = "";
    var a = el("span"); a.appendChild(el("i")); a.appendChild(document.createTextNode("Seattle (last: " + m.fmt(lp.v) + ")")); leg.appendChild(a);
    var b2 = el("span"); b2.appendChild(el("i", "n")); b2.appendChild(document.createTextNode("NFL average")); leg.appendChild(b2);
    // table view
    var tb = '<div class="tscroll"><table><thead><tr><th>Week</th><th>Opponent</th><th>Score</th><th>Seattle</th><th>NFL avg</th><th>Rank</th></tr></thead><tbody>';
    pts.forEach(function (p) { tb += "<tr><td>" + p.w + "</td><td>" + (p.home ? "vs " : "at ") + esc(p.opp) + "</td><td>" + p.pf + "–" + p.pa + "</td><td>" + esc(m.fmt(p.v)) + "</td><td>" + esc(m.fmt(p.lg)) + "</td><td>" + (p.rk ? p.rk.r + "/" + p.rk.n : "") + "</td></tr>"; });
    $("trendTable").innerHTML = tb + "</tbody></table></div>";
  }
  function niceTicks(lo, hi, n) {
    var span = hi - lo, st = Math.pow(10, Math.floor(Math.log10(span / n))), e = span / n / st;
    st *= e >= 5 ? 5 : e >= 2 ? 2 : 1;
    var out = []; for (var v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6));
    return out;
  }
  var tip;
  function tipShow(ev, title, lines) {
    tip.textContent = ""; tip.appendChild(el("b", null, title));
    lines.forEach(function (l) { if (l) { tip.appendChild(el("span", null, l)); tip.appendChild(document.createElement("br")); } });
    tip.hidden = false;
    var x = ev.clientX + 14, y = ev.clientY + 14, w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (x < 8) x = 8;
    if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function tipHide() { tip.hidden = true; }

  /* ---------------- splits */
  function renderSplits() {
    var t = teamSums(LG, state.from, state.to, state.opp ? oppOk : null);
    var noRank = !!state.opp;
    if (!t.SEA) { $("splitTable").innerHTML = '<p class="empty">No Seattle games in this filter.</p>'; $("havoc").textContent = ""; return; }
    var lg = pooled(t, "SEA");
    var rows = [["All plays", "epa", "n"], ["Pass plays", "pepa", "pn"], ["Run plays", "repa", "rn"],
      ["1st down", "d1", "n1"], ["2nd down", "d2", "n2"], ["3rd down", "d3", "n3"], ["4th down", "d4", "n4"]];
    var h = '<div class="tscroll"><table><thead><tr><th>Situation</th><th>Plays</th><th>Seattle EPA/play</th><th>NFL avg</th><th>Rank</th><th class="rcell">Best → worst</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var m = M[r[1]], v = m.f(t.SEA), rk = noRank ? null : rankOf(t, "SEA", m);
      var strip = "";
      if (rk) {
        var px = (rk.r - 1) / Math.max(1, rk.n - 1) * 100;
        strip = '<svg class="strip" viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" x="0" y="7" width="100" height="4" rx="2"/><line class="mid" x1="50" x2="50" y1="4" y2="14"/><rect class="mk" x="' + Math.max(0, Math.min(97, px - 1.5)) + '" y="2" width="3" height="14" rx="1.5"/></svg>';
      }
      h += "<tr><td>" + esc(r[0]) + "</td><td>" + t.SEA[r[2]] + "</td><td><b>" + (isFinite(v) ? esc(m.fmt(v)) : "–") + "</b></td><td>" + esc(m.fmt(m.f(lg))) + "</td><td>" + (rk ? ord(rk.r) : "–") + "</td><td class=\"rcell\">" + strip + "</td></tr>";
    });
    $("splitTable").innerHTML = h + "</tbody></table></div>" + (noRank ? '<p class="fnote">Ranks are hidden while an opponent is selected: one opponent cannot be ranked against full league weeks.</p>' : "");
    var hv = $("havoc"); hv.textContent = "";
    [["sk", "Sack rate (per dropback)"], ["hit", "Sack + QB-hit rate"], ["td3", "3rd downs converted"], ["expl", "Explosive plays allowed"], ["to", "Takeaways per game"], ["pa", "Points allowed per game"]].forEach(function (k) {
      var m = M[k[0]]; hv.appendChild(tile(k[1], m.fmt(m.f(t.SEA)), noRank ? null : rankOf(t, "SEA", m)));
    });
  }

  /* ---------------- players */
  var PSTATS = [
    ["tk", "Tackles", function (s) { return s.solo + s.ast; }], ["sk", "Sacks"], ["prs", "Pressures"], ["qbh", "QB hits"],
    ["tfl", "TFL"], ["int", "INT"], ["pd", "Passes defended"], ["ff", "Forced fumbles"], ["hur", "Hurries"], ["blz", "Blitzes"],
    ["tgt", "Targets allowed"], ["yda", "Yards allowed in coverage"], ["mt", "Missed tackles"]
  ];
  function pval(s, k) { var d = PSTATS.filter(function (p) { return p[0] === k; })[0]; return d && d[2] ? d[2](s) : (s[k] || 0); }
  function initPlayers() {
    var sel = $("pSort");
    PSTATS.forEach(function (p) { var o = el("option", null, p[1]); o.value = p[0]; sel.appendChild(o); });
    sel.onchange = function () { state.sort = this.value; renderPlayers(); };
    var g = $("pGroup");
    [["", "All"], ["DL", "Line"], ["LB", "Linebackers"], ["DB", "Secondary"]].forEach(function (x) {
      var b = el("button", null, x[1]); b.type = "button"; b.dataset.g = x[0];
      b.onclick = function () { state.grp = x[0]; renderPlayers(); }; g.appendChild(b);
    });
  }
  function renderPlayers() {
    Array.prototype.forEach.call($("pGroup").children, function (b) { b.setAttribute("aria-pressed", b.dataset.g === state.grp ? "true" : "false"); });
    var ws = seaWeeks().map(function (g) { return String(g.w); });
    var list = D.players.filter(function (p) { return !state.grp || p.grp === state.grp; }).map(function (p) {
      var s = { g: 0 }; ws.forEach(function (w) { var r = p.wk[w]; if (!r) return; s.g++; Object.keys(r).forEach(function (k) { s[k] = (s[k] || 0) + r[k]; }); });
      ["solo", "ast", "sk", "prs", "qbh", "tfl", "int", "pd", "ff", "hur", "blz", "tgt", "cmp", "yda", "mt"].forEach(function (k) { s[k] = s[k] || 0; });
      return { p: p, s: s };
    }).filter(function (x) { return x.s.g > 0; });
    list.sort(function (a, b) { return pval(b.s, state.sort) - pval(a.s, state.sort) || (b.s.solo + b.s.ast) - (a.s.solo + a.s.ast); });
    var grid = $("pGrid"); grid.textContent = "";
    if (!list.length) { grid.appendChild(el("p", "empty", "No players in this filter.")); return; }
    var max = Math.max(1e-9, pval(list[0].s, state.sort));
    var label = PSTATS.filter(function (p) { return p[0] === state.sort; })[0][1];
    list.forEach(function (x) {
      var s = x.s, c = el("article", "pc"), top = el("div", "top");
      top.appendChild(el("span", "nm", x.p.name)); top.appendChild(el("span", "ps", x.p.pos + " · " + s.g + " g"));
      c.appendChild(top);
      var v = pval(s, state.sort);
      c.appendChild(el("div", "big", fmtN(v))); c.appendChild(el("div", "bigk", label));
      var bar = el("div", "bar"), sp = el("span"); sp.style.width = Math.max(0, v / max * 100).toFixed(1) + "%"; bar.appendChild(sp); c.appendChild(bar);
      var dl = el("dl");
      [["Tkl", s.solo + s.ast], ["Solo", s.solo], ["TFL", s.tfl], ["Sacks", s.sk], ["Prs", s.prs], ["QB hit", s.qbh], ["INT", s.int], ["PD", s.pd],
       ["FF", s.ff], ["Miss tkl", s.mt], ["Tgt", s.tgt], ["Cmp%", s.tgt ? Math.round(s.cmp / s.tgt * 100) + "%" : "–"]].forEach(function (d) {
        var dv = el("div"); dv.appendChild(el("dt", null, d[0])); dv.appendChild(el("dd", null, typeof d[1] === "number" ? fmtN(d[1]) : d[1])); dl.appendChild(dv);
      });
      c.appendChild(dl); grid.appendChild(c);
    });
  }
  function fmtN(v) { return Math.round(v) === v ? String(v) : v.toFixed(1); }

  /* ---------------- 2025 vs 2026 */
  function renderCompare() {
    var sw = D.meta.sea_weeks, a = state.from, b = Math.min(state.to, sw[sw.length - 1]);
    if (a > b) a = b;
    var t26 = teamSums(LG, a, b), t25 = teamSums(LGP, a, b), tf = teamSums(LGP, 1, 99);
    $("cmpSub").textContent = "Same weeks (" + a + "–" + b + ", ending at Seattle\u2019s latest 2026 game) of each season, plus 2025 in full. Opponent filter does not apply here. Ranks among 32 defenses; \u25b2 means 2026 is better than the same weeks of 2025.";
    if (!t26.SEA || !t25.SEA) { $("cmpTable").innerHTML = '<p class="empty">No games in this range.</p>'; return; }
    var keys = ["epa", "succ", "ypp", "pa", "pepa", "repa", "sk", "hit", "td3", "expl", "to"];
    var h = '<div class="tscroll"><table><thead><tr><th>Metric</th><th>2026 wk ' + a + "–" + b + "</th><th>2025 wk " + a + "–" + b + "</th><th>2025 full season</th></tr></thead><tbody>";
    keys.forEach(function (k) {
      var m = M[k];
      function cell(t, bold) { var v = m.f(t.SEA), r = rankOf(t, "SEA", m); return "<td>" + (bold ? "<b>" : "") + esc(m.fmt(v)) + (bold ? "</b>" : "") + ' <span class="fnote">(' + ord(r.r) + ")</span></td>"; }
      var v6 = m.f(t26.SEA), v5 = m.f(t25.SEA), better = m.low ? v6 < v5 : v6 > v5;
      h += "<tr><td>" + esc(m.name) + ' <span class="' + (better ? "ok" : "diff") + '">' + (better ? "▲ better" : "▼ worse") + "</span></td>" + cell(t26, true) + cell(t25) + cell(tf) + "</tr>";
    });
    $("cmpTable").innerHTML = h + "</tbody></table></div>";
  }

  /* ---------------- plays */
  function renderPlays() {
    var ok = function (p) { return p.w >= state.from && p.w <= state.to && (!state.opp || p.opp === state.opp); };
    fillPlays($("pBest"), D.plays_best.filter(ok).slice(0, 6), true);
    fillPlays($("pWorst"), D.plays_worst.filter(ok).slice(0, 6), false);
  }
  function fillPlays(ol, list, good) {
    ol.textContent = "";
    if (!list.length) { ol.appendChild(el("li", "empty", "None in this filter (lists hold the 30 biggest of the season).")); return; }
    list.forEach(function (p) {
      var li = el("li"), m = el("div", "m");
      m.appendChild(el("span", "e " + (good ? "g" : "b"), "EPA " + f2(p.epa)));
      m.appendChild(el("span", null, "Wk " + p.w + " vs " + p.opp));
      m.appendChild(el("span", null, "Q" + p.q + " " + p.clock));
      if (p.dn) m.appendChild(el("span", null, ord(p.dn) + " & " + p.dist));
      li.appendChild(m); li.appendChild(el("div", "d", p.desc)); ol.appendChild(li);
    });
  }

  /* ---------------- sources */
  function renderSources() {
    var b = $("srcBody"); b.textContent = "";
    b.appendChild(el("p", null, "Every number on this page is computed in the browser from data.json, which build.py creates from these nflverse release files (fetched " + D.meta.fetched + "; built " + D.meta.built + "):"));
    var ul = el("ul");
    var desc = { pbp2026: "2026 play-by-play: EPA, success, yards, downs, sacks, QB hits, takeaways, single plays", pbp2025: "2025 play-by-play: last season comparison",
      players2026: "2026 weekly player stats: tackles, TFL, sacks, QB hits, INT, passes defended, forced fumbles", players2025: "2025 weekly player stats",
      pfrdef2026: "2026 Pro Football Reference advanced defense: pressures, hurries, blitzes, targets, coverage yards, missed tackles", games: "Schedules and final scores: points allowed, opponents" };
    D.meta.sources.forEach(function (s) {
      var li = el("li"), a = el("a", null, s.file); a.href = s.url; a.rel = "noopener"; li.appendChild(a);
      li.appendChild(document.createTextNode(" — " + (desc[s.key] || ""))); ul.appendChild(li);
    });
    b.appendChild(ul);
    b.appendChild(el("h3", null, "How the numbers are computed"));
    var mu = el("ul");
    ["Team defense uses offensive snaps against Seattle where pass == 1 or rush == 1 and epa is present (the standard nflfastR play filter). Sacks and scrambles count as pass plays; penalties with no play and special teams are excluded.",
     "EPA per play = mean of epa. Success rate = mean of success (a play with EPA > 0 for the offense). Yards per play = mean of yards_gained.",
     "Sack rate and sack + QB-hit rate are per dropback (qb_dropback == 1). Takeaways = interceptions plus fumbles recovered from the other team on any play (muffed punts included), credited to the team that gained the ball, as ESPN counts them. Explosive play = a pass play of 20+ yards or a run of 10+ yards. 3rd-down conversion = first_down on 3rd-down snaps.",
     "Points allowed = the opponent's final score from games.csv (includes any return or defensive scores by the opponent).",
     "NFL average = all other defenses pooled over the same weeks. Rank 1 = best of 32 (ties share a rank); weekly ranks are among the teams that played that week.",
     "Player cards sum weekly rows for Seattle DL, LB and DB players; PFR rows are matched to nflverse players by name (" + (D.meta.pfr_unmatched.length ? "unmatched: " + D.meta.pfr_unmatched.join(", ") : "all matched") + ")."
    ].forEach(function (t) { mu.appendChild(el("li", null, t)); });
    b.appendChild(mu);
    b.appendChild(el("h3", null, "Coverage and gaps"));
    var gu = el("ul");
    var lw = D.meta.league_weeks;
    gu.appendChild(el("li", null, "2026 regular season only, games final when the data was fetched: Seattle weeks " + D.meta.sea_weeks.join(", ") + "; league through week " + lw[lw.length - 1] + " (partial for the latest week). The season is in progress; later weeks appear after a rebuild."));
    gu.appendChild(el("li", null, "Team pressure rate is not shown: nflverse play-by-play has sacks and QB hits but no pressure flag, and summing PFR player pressures double-counts shared pressures. Pressures appear per player only."));
    gu.appendChild(el("li", null, "Single-play lists hold the 30 highest- and lowest-EPA snaps of the season; descriptions are the official play text from nflverse."));
    if (D.meta.pbp_missing_games.length) gu.appendChild(el("li", null, "Final games missing from play-by-play: " + D.meta.pbp_missing_games.join(", ")));
    b.appendChild(gu);
    if (CX) {
      b.appendChild(el("h3", null, "Cross-check against a second source (ESPN public data, checked " + CX.checked + ")"));
      var okScores = CX.scores.filter(function (r) { return r.ok; }).length;
      b.appendChild(el("p", null, "Final scores: " + okScores + " of " + CX.scores.length + " Seattle games match exactly."));
      var h = '<div class="tscroll"><table><thead><tr><th>Season total</th><th>ESPN</th><th>This page</th><th></th></tr></thead><tbody>';
      CX.stats.forEach(function (r) { h += "<tr><td>" + esc(r.stat) + "</td><td>" + esc(r.espn) + "</td><td>" + esc(r.ours) + "</td><td>" + (r.ok ? '<span class="ok">match</span>' : '<span class="diff">differs</span>') + "</td></tr>"; });
      var d = el("div"); d.innerHTML = h + "</tbody></table></div>"; b.appendChild(d);
      b.appendChild(el("p", "fnote", "Why tackles differ: ESPN's team totals include special-teams tackles and tackles by non-defensive players; this page counts only defensive linemen, linebackers and defensive backs, from nflverse weekly stats. Passes defended differ by one between the two scorers' feeds."));
    }
    var p = el("p"); p.appendChild(document.createTextNode("Source code, build script and method: "));
    var a = el("a", null, REPO_URL); a.href = REPO_URL; a.rel = "noopener"; p.appendChild(a); b.appendChild(p);
  }

  function render() {
    $("fnote").textContent = seaWeeks().length + " Seattle game" + (seaWeeks().length === 1 ? "" : "s") + " selected";
    renderTrend(); renderSplits(); renderPlayers(); renderCompare(); renderPlays();
  }

  function boot(d, cx) {
    D = d; F = d.fields; CX = cx;
    F.forEach(function (f, i) { IDX[f] = i; });
    LG = d.league; LGP = d.league_prev;
    tip = $("tip");
    hero(); initFilters(); initTabs(); initPlayers(); renderSources(); render();
    var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(renderTrend, 150); });
    document.addEventListener("scroll", tipHide, { passive: true });
  }

  fetch("data.json").then(function (r) { if (!r.ok) throw new Error("data.json " + r.status); return r.json(); })
    .then(function (d) {
      return fetch("crosscheck.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
        .then(function (cx) { boot(d, cx); });
    })
    .catch(function (e) { $("insight").textContent = "Could not load the data (" + e.message + ")."; });
})();
