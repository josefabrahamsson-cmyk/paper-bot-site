"use strict";
const KEYS = ["A", "B", "C", "SPY", "QQQ"];
const LABEL = { A: "Bot A", B: "Bot B", C: "Bot C", SPY: "S&P 500 (SPY)", QQQ: "Nasdaq 100 (QQQ)" };
const SHORT = { A: "Bot A", B: "Bot B", C: "Bot C", SPY: "SPY", QQQ: "QQQ" };
const DASH = { SPY: "6 4", QQQ: "2 3" };
const BOTS = {
  A: {
    title: "Quality + momentum", tag: "Rules only. Holds the 10 most profitable US companies that are also the strongest movers. Rebalances once a month.",
    rules: [
      "Universe: every US stock with market cap ≥ $2B and price ≥ $10 (about 1,500 names).",
      "Quality: keeps the most profitable third by gross profit / total assets over the last 12 months (Novy-Marx), from quarterly SEC filings.",
      "Momentum: ranks those by the 12-month return, skipping the latest month (12-1).",
      "Holds the top 10 in equal amounts. A holding stays while it is in the top 40; otherwise it is replaced.",
      "No stop-losses. Backtested 1999-2026 on QuantConnect without survivorship bias.",
      "Skill used: the quality + momentum screen built and tested in this project.",
    ],
  },
  B: {
    title: "Opening-range breakout", tag: "Day trader. Follows the ORB scan from the day-trader-skill repo. Flat every night.",
    rules: [
      "Every session: all US stocks ≥ $5 that trade ≥ $5M a day; the 200 most traded that morning are checked.",
      "Signal: a 5-minute bar closes above the high of the first 15 minutes (9:30-9:45 New York).",
      "Enters the 3 most-traded hits at 10:15 if still above the range. Stop at the range midpoint, target 2× the risk, flat by 15:55.",
      "Risk: at most 0.5% of the account per trade (1.5% per day), at most 40% of the account in one order.",
      "Skill used: day-trader-skill ORB scan (github.com/Jakeschincariol/day-trader-skill).",
    ],
  },
  C: {
    title: "Claude on the news", tag: "AI judgment. Claude reads market and macro news twice a week and decides. The rules below are enforced by code.",
    rules: [
      "Runs Monday and Thursday at 07:23 Stockholm, before the European open.",
      "Universe: stocks and UCITS ETFs available on Avanza (US, Canada, Nordics, major Europe). Stocks ≥ $1B.",
      "At most 10 positions and 4 trades per run; cash up to 100% is allowed.",
      "Every buy needs a catalyst, a falsifiable invalidation and sources. Social media hype alone is never a reason.",
      "Sizing: a stop hit costs at most 1% of the portfolio; caps 15% per stock, 25% per ETF, 30% per sector.",
      "Stops: 2× ATR (6-15%), breakeven at +1×, trailing at +2×. Time stop after 6 weeks without progress.",
      "Breaker: 15% below the peak → at most 50% invested until it recovers.",
      "Skills used: web news search, macro data, WallStreetBets mention trackers (as a warning sign).",
    ],
  },
};

let DATA = null;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sign = (x, d = 1) => (x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d) + "%");
const cls = (x) => (x == null || x === 0 ? "" : x > 0 ? "pos" : "neg");
const tk = (t) => `<a class="tk" href="https://finance.yahoo.com/quote/${encodeURIComponent(t)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const fdate = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

fetch("data.json?t=" + Date.now()).then((r) => r.json()).then((d) => {
  DATA = d;
  $("#updated").textContent = d.updated;
  $("#start").textContent = new Date(d.start + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  addEventListener("hashchange", route);
  route();
}).catch(() => { $("#app").innerHTML = '<p class="muted pad">Could not load data.</p>'; });

function route() {
  const raw = location.hash.replace(/^#\/?/, "") || "";
  const r = raw.split("/")[0].toUpperCase();
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.r === r));
  if (BOTS[r]) botPage(r); else if (r === "WEEKLY") weekly(raw.split("/")[1]); else overview();
  scrollTo(0, 0);
}

/* ---------------------------------------------------------------- weekly reports */
function emergingBlock(rep) {
  const cm = {};
  for (const c of ((rep.emerging_comments || {}).items || [])) cm[c.ticker] = c;
  const take = { interesting: "buy", neutral: "keep", skip: "sell" };
  return `<h2>🌱 Emerging - keep an eye on</h2>
    <div class="card"><p class="muted" style="margin:0 0 6px;font-size:13px">Listed within 5 years, $1-20B, less than +50% since listing,
      revenue growing ≥ 25% a year with gross margin ≥ 50%. A watchlist to research, not a buy list.
      ${rep.emerging_comments ? `Bot C's take from ${fdate(rep.emerging_comments.date)}.` : "Bot C comments on Monday."}</p>
    <ul class="log">${rep.emerging.map((x) => `<li>${tk(x.ticker)} <span class="muted">· $${x.mcap_bn}B</span>
      ${cm[x.ticker] ? ` <span class="chip ${take[cm[x.ticker].take] || ""}">${esc(cm[x.ticker].take)}</span>` : ""}
      <div class="x" style="font-size:13px">${esc(x.why)}</div>
      ${cm[x.ticker] ? `<div style="font-size:13px;margin-top:3px">${esc(cm[x.ticker].comment)}</div>` : ""}</li>`).join("")}</ul></div>`;
}

function weekly(date) {
  const list = DATA.reports || [];
  if (!list.length) { $("#app").innerHTML = `<h1>Weekly reports</h1><p class="empty">The next report comes on Saturday morning.</p>`; return; }
  const d = list.includes(date) ? date : list[0];
  $("#app").innerHTML = `<p class="muted pad">Loading…</p>`;
  fetch(`reports/${d}.json?t=${Date.now()}`).then((x) => x.json()).then((rep) => {
    const others = list.filter((x) => x !== d);
    const fullDate = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
    const sc = rep.score || {};
    const rowsScore = KEYS.filter((k) => sc[k]).map((k) => `<tr><td>${k.length === 1 ? `<a href="#/${k}"><i class="sw s${k}"></i>Bot ${k}</a>` : `<i class="sw s${k}"></i>${k}`}</td>
      <td class="n ${cls(sc[k].week)}">${sign(sc[k].week)}</td><td class="n ${cls(sc[k].total)}">${sign(sc[k].total)}</td></tr>`).join("");
    const A = rep.A || {}, B = rep.B || {}, C = rep.C || {};
    $("#app").innerHTML = `
      <h1>Weekly report</h1><p class="sub">${fullDate(d)}${d === list[0] ? " · latest" : ""}</p>
      <div class="card"><table><tr><th></th><th class="n">This week</th><th class="n">Since start</th></tr>${rowsScore}</table></div>
      <h2><i class="sw sA"></i>Bot A holdings</h2>
      <div class="card">${(A.holdings || []).length ? `<table><tr><th>Stock</th><th class="n">Weight</th><th class="n">Return</th></tr>
        ${A.holdings.map((h) => `<tr><td>${tk(h.ticker)}</td><td class="n">${h.weight}%</td><td class="n ${cls(h.ret)}">${sign(h.ret)}</td></tr>`).join("")}</table>
        <p class="muted" style="margin:8px 0 0;font-size:13px">Cash ${A.cash}% · your overrides: ${(A.overrides || []).length} this week, ${A.overrides_total || 0} in total</p>
        ${(A.overrides || []).map((o) => `<div style="font-size:13px;margin-top:4px"><span class="d muted">${esc(o.time)}</span> ${esc(o.note)}</div>`).join("")}` : `<p class="empty">No holdings.</p>`}</div>
      <h2><i class="sw sB"></i>Bot B this week</h2>
      <div class="card">${B.trades ? `${B.trades} trades, ${B.wins} wins, result <span class="${cls(B.pnl)}">${sign(B.pnl, 2)}</span> of the account` : "No trades this week."}
        <span class="muted"> · all time ${B.all_trades || 0} trades${B.winrate != null ? `, win rate ${B.winrate}%` : ""}</span></div>
      <h2><i class="sw sC"></i>Bot C</h2>
      <div class="card">${(C.decisions || []).map((x) => `<div style="margin-bottom:8px"><span class="d muted">${fdate(x.date)}</span> ${esc(x.view)}
          <div class="muted" style="font-size:13px">${x.orders.length ? esc(x.orders.join(" · ")) : "no trades"}</div></div>`).join("")}
        ${(C.holdings || []).length ? `<table><tr><th>Holding</th><th class="n">Weight</th><th class="n">Return</th><th class="n">Stop</th></tr>
          ${C.holdings.map((h) => `<tr><td>${tk(h.ticker)}${h.due ? ' <span class="chip sell">time stop due</span>' : ""}</td>
          <td class="n">${h.weight == null ? "–" : h.weight + "%"}</td><td class="n ${cls(h.ret)}">${sign(h.ret)}</td><td class="n">${sign(h.stop)} <span class="muted" style="font-size:11px">${esc(h.stage)}</span></td></tr>`).join("")}</table>` : `<p class="empty">No holdings.</p>`}
        <p class="muted" style="margin:8px 0 0;font-size:13px">Cash ${C.cash}%${C.breaker ? " · 🚨 breaker on" : ""}
          ${(C.closed || []).length ? ` · closed: ${C.closed.map((x) => `${esc(x.ticker)} ${sign(x.ret)} (${esc(x.reason)})`).join(", ")}` : ""}</p></div>
      <h2>🚀 Strong last 4 weeks - not in Bot A</h2>
      <div class="card"><table><tr><th>Stock</th><th class="n">4 weeks</th><th>Why not</th></tr>
        ${(rep.near || []).map((x) => `<tr><td>${tk(x.ticker)}</td><td class="n ${cls(x.r20)}">${sign(x.r20, 0)}</td><td class="muted" style="font-size:13px">${esc(x.why)}</td></tr>`).join("")}</table></div>
      ${(rep.emerging || []).length ? emergingBlock(rep) : ""}
      <h2>🐢 Steady compounders, 5 years</h2>
      <div class="card"><table><tr><th>Stock</th><th class="n">Per year</th><th class="n">Steadiness</th><th class="n hide-s">Months up</th><th class="n">From high</th></tr>
        ${(rep.comp || []).map((x) => `<tr><td>${tk(x.ticker)}${x.held ? ' <span class="chip">held</span>' : ""}</td><td class="n pos">${sign(x.cagr, 0)}</td>
          <td class="n">${x.r2.toFixed(2)}</td><td class="n hide-s">${x.up}%</td><td class="n">${sign(x.dd, 0)}</td></tr>`).join("")}</table>
        <p class="muted" style="margin:8px 0 0;font-size:12px">At least 12% a year, never more than 35% under its high, ranked by how straight the climb was (R²).</p></div>
      <h2>Earlier reports</h2>
      <div class="card">${others.length ? `<ul class="log">${others.map((x) => `<li><a href="#/weekly/${x}">${fullDate(x)}</a></li>`).join("")}</ul>` : `<p class="empty">This is the first one.</p>`}</div>`;
  }).catch(() => { $("#app").innerHTML = `<p class="muted pad">Could not load the report.</p>`; });
}

function tile(k, link) {
  const s = DATA.stats[k] || {};
  if ((k === "SPY" || k === "QQQ") && DATA.bench_stale) {
    return `<div class="card tile"><div class="name"><i class="sw s${k}"></i>${esc(LABEL[k])}</div>
      <div class="big muted">⏳</div><div class="row">waiting for Yahoo's ${fdate(DATA.bots_asof)} close</div>
      <div class="row">last: ${sign(s.total)} on ${fdate(DATA.bench_asof)}</div></div>`;
  }
  return `<${link ? `a href="#/${k}"` : "div"} class="card tile ${link ? "bot" : ""}">
    <div class="name"><i class="sw s${k}"></i>${esc(LABEL[k])}</div>
    <div class="big ${cls(s.total)}">${sign(s.total)}</div>
    <div class="row">day ${sign(s.day)}</div><div class="row">week ${sign(s.week)}</div>
    <div class="row">max drop ${s.maxdd == null ? "–" : sign(s.maxdd)}</div></${link ? "a" : "div"}>`;
}

function overview() {
  const acts = [];
  for (const k of ["A", "B", "C"]) for (const e of DATA.bots[k].log.slice(0, 6)) acts.push({ ...e, bot: k });
  acts.sort((a, b) => (a.date < b.date ? 1 : -1));
  $("#app").innerHTML = `
    <h1>Three bots vs the market</h1>
    <p class="sub">Rules (A), day trading (B) and AI news judgment (C), each started with the same paper money on the same day.</p>
    <div class="grid">${["A", "B", "C"].map((k) => tile(k, true)).join("")}${["SPY", "QQQ"].map((k) => tile(k)).join("")}</div>
    <h2>Return since start</h2>
    <div class="card"><div id="chart"></div></div>
    <h2>The bots</h2>
    <div class="grid">${["A", "B", "C"].map((k) => `<a class="card tile bot" href="#/${k}">
      <div class="name"><i class="sw s${k}"></i>Bot ${k}</div><div style="font-weight:600;margin:2px 0">${esc(BOTS[k].title)}</div>
      <div class="muted" style="font-size:13px">${esc(BOTS[k].tag)}</div></a>`).join("")}</div>
    <h2>Latest activity</h2>
    <div class="card">${logList(acts.slice(0, 8), true)}</div>`;
  chart($("#chart"), KEYS, null);
}

function botPage(k) {
  const b = DATA.bots[k], m = BOTS[k];
  document.documentElement.style.setProperty("--accent", `var(--${k})`);
  $("#app").innerHTML = `
    <h1><i class="sw s${k}" style="width:12px;height:12px"></i>Bot ${k} · ${esc(m.title)}</h1>
    <p class="sub">${esc(m.tag)}</p>
    <div class="grid">${tile(k)}${tile("SPY")}${tile("QQQ")}</div>
    <h2>Compared with the other bots and the indexes</h2>
    <div class="card"><div id="chart"></div></div>
    <h2>Next planned action</h2>
    <div class="card next">${nextBlock(k, b)}</div>
    <h2>Holdings</h2>
    <div class="card">${holdings(k, b)}</div>
    ${k === "B" ? statsB(b) : ""}
    <h2>Activity log</h2>
    <div class="card">${logList(b.log, false)}</div>
    ${k === "A" ? overridesBlock(b) : ""}
    <h2>How it works</h2>
    <div class="card"><ul class="rules">${m.rules.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  chart($("#chart"), KEYS, k);
}

function nextBlock(k, b) {
  const n = b.next || {};
  let h = `<div class="when">${esc(n.when)}</div><p class="muted" style="margin:4px 0 0">${esc(n.text)}</p>`;
  if (b.pending && b.pending.length) h += `<p style="margin:8px 0 0">Orders for the next open: ${b.pending.map((x) => `<span class="chip">${esc(x)}</span>`).join(" ")}</p>`;
  if (k === "A" && n.top && n.top.length) {
    h += `<p class="muted" style="margin:12px 0 4px;font-size:13px">Current ranking${n.asof ? ` (as of ${fdate(n.asof)})` : ""} - the top 10 is what it would hold today:</p>
      <table><tr><th>#</th><th>Stock</th><th class="n">12-1 momentum</th><th></th></tr>
      ${n.top.map((x) => `<tr><td class="n" style="text-align:left">${x.rank}</td><td>${tk(x.ticker)}</td><td class="n">${sign(x.mom, 0)}</td>
      <td>${x.held ? '<span class="chip">held</span>' : ""}</td></tr>`).join("")}</table>`;
  }
  if (k === "C") {
    if (n.due && n.due.length) h += `<p style="margin:8px 0 0">Time stop due - must be re-argued or sold: ${n.due.map((x) => `<span class="chip sell">${esc(x)}</span>`).join(" ")}</p>`;
    if (n.watchlist && n.watchlist.length) h += `<p class="muted" style="margin:10px 0 4px;font-size:13px">Watchlist from the last run:</p><ul class="rules">${n.watchlist.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }
  return h;
}

function holdings(k, b) {
  if (k === "B") return `<p class="empty">Bot B is flat every night - it never holds overnight.</p>`;
  const H = b.holdings || [];
  let h = "";
  if (!H.length) h = `<p class="empty">No holdings yet.</p>`;
  else if (k === "A") {
    h = `<table><tr><th>Stock</th><th class="n">Weight</th><th class="n">Return</th><th class="n hide-s">Since</th></tr>
      ${H.map((x) => `<tr><td>${tk(x.ticker)}</td><td class="n">${x.weight}%</td><td class="n ${cls(x.ret)}">${sign(x.ret)}</td><td class="n hide-s">${fdate(x.since)}</td></tr>`).join("")}</table>`;
  } else {
    h = `<table><tr><th>Holding</th><th class="n">Weight</th><th class="n">Return</th><th class="n">Stop</th><th class="n hide-s">Since</th></tr>
      ${H.map((x) => `<tr><td>${tk(x.ticker)} <span class="muted hide-s">${esc(x.name || "")}</span>
        ${x.due ? ' <span class="chip sell">time stop due</span>' : ""}
        <details><summary class="muted" style="font-size:12px">thesis</summary><div class="muted" style="font-size:13px">${esc(x.thesis)}<br><b>Wrong if:</b> ${esc(x.invalidation)}</div></details></td>
        <td class="n">${x.weight == null ? "–" : x.weight + "%"}</td><td class="n ${cls(x.ret)}">${sign(x.ret)}</td><td class="n">${sign(x.stop)}<br><span class="muted" style="font-size:11px">${esc(x.stage)}</span></td>
        <td class="n hide-s">${fdate(x.since)}</td></tr>`).join("")}</table>`;
  }
  if (b.cash != null) h += `<p class="muted" style="margin:8px 0 0;font-size:13px">Cash: ${b.cash}% of the portfolio${b.breaker ? " · 🚨 breaker on (max 50% invested)" : ""}</p>`;
  return h;
}

function statsB(b) {
  const s = b.stats || {};
  return `<h2>Track record</h2><div class="grid">
    <div class="card tile"><div class="name">Trades</div><div class="big">${s.trades ?? 0}</div></div>
    <div class="card tile"><div class="name">Win rate</div><div class="big">${s.winrate == null ? "–" : s.winrate + "%"}</div></div>
    <div class="card tile"><div class="name">Average result</div><div class="big ${cls(s.avg_r)}">${s.avg_r == null ? "–" : (s.avg_r > 0 ? "+" : "") + s.avg_r + "R"}</div></div></div>`;
}

function overridesBlock(b) {
  const o = b.overrides || [];
  return `<h2>Josef's overrides in IBKR</h2><div class="card"><p class="muted" style="margin:0 0 6px;font-size:13px">
    Josef mirrors Bot A by hand and sometimes deviates on news. Each deviation is logged here, so the difference between the bot and his account shows what the judgment added or cost.</p>
    ${o.length ? `<ul class="log">${o.map((x) => `<li><span class="d">${esc(x.time)}</span><div class="x" style="color:var(--text-primary)">${esc(x.note)}</div></li>`).join("")}</ul>` : `<p class="empty">No overrides yet.</p>`}</div>`;
}

function logList(items, withBot) {
  if (!items.length) return `<p class="empty">Nothing yet - the first trades happen at the open after the start date.</p>`;
  return `<ul class="log">${items.map((e) => `<li>
    <span class="d">${fdate(e.date)}</span>${withBot ? ` <a href="#/${e.bot}" class="chip"><i class="sw s${e.bot}"></i>Bot ${e.bot}</a>` : ""}<span class="t">${esc(e.title)}</span>
    ${e.text ? `<div class="x">${esc(e.text)}</div>` : ""}
    ${e.items && e.items.length ? `<ul>${e.items.slice(0, withBot ? 4 : 99).map((i) => `<li><span class="chip ${i.side}">${i.side}</span> ${tk(i.ticker)}
      ${i.size ? `<span class="muted">· ${i.size}%</span>` : ""} <span class="why">${esc(i.why)}</span>
      ${!withBot && (i.invalidation || (i.sources && i.sources.length)) ? `<details><summary>details</summary>
        ${i.catalyst ? `<div><b>Catalyst:</b> ${esc(i.catalyst)}</div>` : ""}${i.invalidation ? `<div><b>Wrong if:</b> ${esc(i.invalidation)}</div>` : ""}
        ${(i.sources || []).map((s) => `<div><a href="${esc(s)}" target="_blank" rel="noopener">${esc(s)}</a></div>`).join("")}</details>` : ""}</li>`).join("")}
      ${withBot && e.items.length > 4 ? `<li class="muted">+ ${e.items.length - 4} more</li>` : ""}</ul>` : ""}
    ${!withBot && e.notes && e.notes.length ? `<details><summary>refused by the rules (${e.notes.length})</summary>${e.notes.map((n) => `<div>${esc(n)}</div>`).join("")}</details>` : ""}
  </li>`).join("")}</ul>`;
}

/* ---------------------------------------------------------------- line chart (SVG, crosshair + tooltip) */
function chart(host, keys, focus) {
  const S = DATA.series, dates = S.dates;
  const live = keys.filter((k) => S.lines[k] && S.lines[k].some((v) => v != null));
  const hidden = new Set();
  host.innerHTML = `<div class="legend">${live.map((k) => `<span data-k="${k}"><i class="ln" style="border-color:var(--${k});${DASH[k] ? "border-top-style:dashed;" : ""}"></i>${esc(SHORT[k])}</span>`).join("")}</div>
    <div class="chart"><svg></svg><div class="tip"></div></div>`;
  if (dates.length < 2) { $(".chart", host).innerHTML = `<p class="empty">The chart starts after the first trading day.</p>`; return; }
  host.querySelectorAll(".legend span").forEach((el) => el.addEventListener("click", () => {
    const k = el.dataset.k; hidden.has(k) ? hidden.delete(k) : hidden.add(k); el.classList.toggle("off"); draw();
  }));
  const svg = $("svg", host), tip = $(".tip", host);
  let W, H;
  const L = 44, R = 50, T = 10, B = 26;
  let lastW = 0;
  new ResizeObserver(() => { const w = Math.round($(".chart", host).clientWidth); if (w && w !== lastW) { lastW = w; draw(); } })
    .observe($(".chart", host));
  let xs, ys;
  function draw() {
    W = Math.max(300, Math.round($(".chart", host).clientWidth || 800));
    H = W < 600 ? 230 : 300;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const vis = live.filter((k) => !hidden.has(k));
    let lo = 0, hi = 0;
    for (const k of vis) for (const v of S.lines[k]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const pad = Math.max(1, (hi - lo) * 0.08); lo -= pad; hi += pad;
    const step = niceStep((hi - lo) / 5);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    xs = (i) => L + (i * (W - L - R)) / (dates.length - 1);
    ys = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
    let g = "";
    for (let v = lo; v <= hi + 1e-9; v += step) {
      g += `<line x1="${L}" x2="${W - R}" y1="${ys(v)}" y2="${ys(v)}" stroke="${Math.abs(v) < 1e-9 ? "#4a4a4a" : "var(--grid)"}" stroke-width="1"/>
        <text x="${L - 6}" y="${ys(v) + 4}" text-anchor="end" fill="var(--text-tertiary)" font-size="11" font-family="var(--mono)">${(v > 0 ? "+" : "") + +v.toFixed(1)}%</text>`;
    }
    const nx = Math.min(W < 600 ? 4 : 6, dates.length);
    for (let j = 0; j < nx; j++) {
      const i = Math.round((j * (dates.length - 1)) / Math.max(1, nx - 1));
      g += `<text x="${xs(i)}" y="${H - 6}" text-anchor="${j === 0 ? "start" : j === nx - 1 ? "end" : "middle"}" fill="var(--text-tertiary)" font-size="11">${fdate(dates[i])}</text>`;
    }
    const order = [...vis].sort((a, b) => (a === focus) - (b === focus));
    const ends = [];
    for (const k of order) {
      const pts = S.lines[k].map((v, i) => (v == null ? null : `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`)).filter(Boolean);
      const dim = focus && k !== focus && !["SPY", "QQQ"].includes(k);
      g += `<polyline points="${pts.join(" ")}" fill="none" stroke="var(--${k})" stroke-width="${k === focus ? 2.5 : 2}"
        stroke-linejoin="round" stroke-linecap="round" ${DASH[k] ? `stroke-dasharray="${DASH[k]}"` : ""} opacity="${dim ? 0.45 : 1}"/>`;
      const lastI = S.lines[k].map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
      ends.push({ k, y: ys(S.lines[k][lastI]), x: xs(lastI), v: S.lines[k][lastI] });
    }
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    for (const e of ends) g += `<text x="${W - R + 6}" y="${e.y + 4}" fill="var(--text-primary)" font-size="11" font-family="var(--mono)">${SHORT[e.k]}</text>`;
    g += `<line class="xh" y1="${T}" y2="${H - B}" stroke="#666" stroke-width="1" opacity="0"/>
      <g class="dots"></g><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" class="hit"/>`;
    svg.innerHTML = g;
    const hit = $(".hit", svg), xh = $(".xh", svg), dots = $(".dots", svg);
    const move = (ev) => {
      const box = svg.getBoundingClientRect(), sx = W / box.width;
      const x = (ev.clientX - box.left) * sx;
      const i = Math.max(0, Math.min(dates.length - 1, Math.round(((x - L) * (dates.length - 1)) / (W - L - R))));
      xh.setAttribute("x1", xs(i)); xh.setAttribute("x2", xs(i)); xh.setAttribute("opacity", 1);
      const rows = vis.map((k) => ({ k, v: S.lines[k][i] })).filter((r) => r.v != null).sort((a, b) => b.v - a.v);
      dots.innerHTML = rows.map((r) => `<circle cx="${xs(i)}" cy="${ys(r.v)}" r="4" fill="var(--${r.k})" stroke="var(--surface-1)" stroke-width="2"/>`).join("");
      tip.innerHTML = `<b>${fdate(dates[i])}</b><br>` + rows.map((r) => `<i class="sw s${r.k}"></i>${SHORT[r.k].padEnd(6, " ")} ${sign(r.v)}`).join("<br>");
      tip.style.opacity = 1;
      const px = xs(i) / sx, w = tip.offsetWidth;
      tip.style.left = (px + 12 + w > box.width ? px - w - 12 : px + 12) + "px";
      tip.style.top = "8px";
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => { tip.style.opacity = 0; xh.setAttribute("opacity", 0); dots.innerHTML = ""; });
  }
  draw();
}

function niceStep(x) {
  const p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
