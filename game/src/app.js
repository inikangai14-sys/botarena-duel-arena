// BotArena app shell: five screens, all driven by the real duel engine
// (duel-engine.js). Nothing here is hard-coded results — every number on
// screen is recomputed from runDuel / roundRobinTable / compareVersions.
//
// Deep links (also used for screenshots):
//   ?screen=arena|replay|leaderboard|compare|developer
//   &seed=<seed>&step=<0..60>&a=<botId>&b=<botId>

import { runDuel, explainOrder, TIE_PRIORITY_SEAT } from "./duel-engine.js";
import { BOT_ROSTER, botById } from "./bots.js";
import { roundRobinTable } from "./leaderboard.js";
import { compareVersions } from "./compare.js";
import { exportDuelLog, importDuelLog, replayRows } from "./replay.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("screen") || "arena",
  arena: {
    a: params.get("a") || "taktik-v1",
    b: params.get("b") || "taktik-v2",
    seed: params.get("seed") || "arena-8",
    step: clampStep(params.get("step"), 14),
    timer: null,
  },
  replay: {
    a: params.get("a") || "taktik-v1",
    b: params.get("b") || "taktik-v2",
    seed: params.get("seed") || "arena-8",
    step: clampStep(params.get("step"), 14),
    importedLog: null,
  },
  leaderboard: { seed: params.get("seed") || "league-7" },
  compare: { x: "taktik-v1", y: "taktik-v2", seed: params.get("seed") || "compare-9" },
  developer: { status: "", statusOk: true },
};

function clampStep(raw, fallback) {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? Math.min(60, Math.max(0, n)) : fallback;
}
const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (selector, root = document) => root.querySelector(selector);

function botOptions(selectedId) {
  return BOT_ROSTER.map(
    (bot) => `<option value="${bot.id}"${bot.id === selectedId ? " selected" : ""}>${esc(bot.name)}</option>`,
  ).join("");
}

/** Totals + seat view after `step` revealed orders of a duel log. */
function duelViewAtStep(log, step) {
  const rows = replayRows(log);
  const revealed = rows.slice(0, step);
  const current = step > 0 ? rows[step - 1] : null;
  const playing = current ? current.playing : 1;
  const seatABot = botById(playing === 1 ? log.botA : log.botB);
  const seatBBot = botById(playing === 1 ? log.botB : log.botA);
  const totalOf = (botId) =>
    revealed.filter((r) => r.winnerBotId === botId).reduce((sum, r) => sum + r.profit, 0);
  return {
    rows,
    current,
    playing,
    seatABot,
    seatBBot,
    totalSeatA: totalOf(seatABot.id),
    totalSeatB: totalOf(seatBBot.id),
    capacityA: current ? current.capacityAfterA : 24,
    capacityB: current ? current.capacityAfterB : 24,
    playingScoreA: current ? current.scoreAfterA : 0,
    playingScoreB: current ? current.scoreAfterB : 0,
  };
}

function bidChip(bid, valid, problem, won) {
  if (bid === null) return `<span class="bid-chip pass">PASS</span>`;
  if (!valid) return `<span class="bid-chip invalid">bid ${bid} · invalid (${esc(problem)})</span>`;
  return `<span class="bid-chip${won ? " won" : ""}">bid ${bid}${won ? " ★ wins" : ""}</span>`;
}

function botPanel(seat, bot, view, current) {
  const isA = seat === "A";
  const bid = current ? (isA ? current.bidA : current.bidB) : null;
  const valid = current ? (isA ? current.validA : current.validB) : false;
  const problem = current ? (isA ? current.problemA : current.problemB) : null;
  const won = current !== null && current.winnerSeat === seat;
  const capacity = isA ? view.capacityA : view.capacityB;
  const total = isA ? view.totalSeatA : view.totalSeatB;
  const playingScore = isA ? view.playingScoreA : view.playingScoreB;
  return `<div class="bot-panel seat-${seat.toLowerCase()}${won ? " is-winner" : ""}">
    <div class="bot-seat">Seat ${seat}${seat === TIE_PRIORITY_SEAT ? " · tie priority" : ""}</div>
    <div class="bot-name">${esc(bot.name)}</div>
    <div class="bot-tagline">${esc(bot.tagline)}</div>
    <div class="bot-score-row"><span class="bot-score">${total}</span>
      <span class="bot-score-label">duel score<br>this playing: ${playingScore}</span></div>
    ${current ? bidChip(bid, valid, problem, won) : `<span class="bid-chip pass">ready</span>`}
    <div class="capacity-row">Capacity left: <b>${capacity} / 24</b>
      <div class="capacity-bar"><div class="capacity-fill" style="width:${(capacity / 24) * 100}%"></div></div>
    </div>
    ${seat === TIE_PRIORITY_SEAT ? `<div class="tie-note">⚖ Equal bids → Seat ${TIE_PRIORITY_SEAT} wins (fixed seat priority)</div>` : ""}
  </div>`;
}

function orderCard(log, view, step) {
  const order = view.current ?? log.orders[0];
  const verdict = view.current
    ? view.current.winnerSeat === null
      ? "No valid bid — order goes to nobody"
      : `${esc(botById(view.current.winnerBotId).name)} wins · profit +${view.current.profit} (bid − cost ${view.current.cost})`
    : "Press ▶ Play or Step → to reveal the first sealed bids";
  return `<div class="order-card">
    <div class="order-title">Playing ${view.playing} of 2 · seats ${view.playing === 1 ? "as picked" : "swapped"}</div>
    <div class="order-big">Order ${order.orderIndex + 1} / 30</div>
    <div class="order-facts">
      <div class="order-fact"><b>${order.size}</b><span>size (capacity)</span></div>
      <div class="order-fact"><b>${order.ceiling}</b><span>ceiling (pts)</span></div>
      <div class="order-fact"><b>${order.cost}</b><span>cost (3/unit)</span></div>
    </div>
    <div class="order-verdict">${verdict}</div>
    <div class="muted">${step} of 60 orders revealed · capacity resets to 24 in playing 2</div>
  </div>`;
}

function logTable(log, step, playingOnly, sealFuture = false) {
  const rows = replayRows(log).filter((r) => !playingOnly || r.playing === playingOnly);
  const body = rows
    .map((r) => {
      const flatIndex = (r.playing - 1) * 30 + r.orderIndex;
      const cls = flatIndex === step - 1 ? "is-current" : flatIndex >= step ? "is-future" : "";
      if (sealFuture && flatIndex >= step) {
        // Live arena: future bids stay sealed until the order is played.
        return `<tr class="${cls}"><td>P${r.playing} #${r.orderIndex + 1}</td>
          <td class="num">${r.size}</td><td class="num">${r.ceiling}</td><td class="num">${r.cost}</td>
          <td class="num">🔒 sealed</td><td class="num">🔒 sealed</td>
          <td>—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td></tr>`;
      }
      const winner = r.winnerBotId === null ? "nobody" : botById(r.winnerBotId).name + " (Seat " + r.winnerSeat + ")";
      return `<tr class="${cls}"><td>P${r.playing} #${r.orderIndex + 1}</td>
        <td class="num">${r.size}</td><td class="num">${r.ceiling}</td><td class="num">${r.cost}</td>
        <td class="num">${r.bidA ?? "pass"}${r.bidA !== null && !r.validA ? " ✗" : ""}</td>
        <td class="num">${r.bidB ?? "pass"}${r.bidB !== null && !r.validB ? " ✗" : ""}</td>
        <td class="winner-cell">${esc(winner)}</td>
        <td class="num">${r.winnerSeat ? "+" + r.profit : "—"}</td>
        <td class="num">${r.capacityAfterA} / ${r.capacityAfterB}</td>
        <td class="num">${r.scoreAfterA} : ${r.scoreAfterB}</td></tr>`;
    })
    .join("");
  return `<table><thead><tr><th>Order</th><th class="num">Size</th><th class="num">Ceiling</th>
    <th class="num">Cost</th><th class="num">Bid Seat A</th><th class="num">Bid Seat B</th>
    <th>Winner</th><th class="num">Profit</th><th class="num">Capacity A/B</th><th class="num">Score A:B</th>
    </tr></thead><tbody>${body}</tbody></table>`;
}

function scoreBar(view) {
  const total = Math.max(1, view.totalSeatA + view.totalSeatB);
  return `<div class="score-bar-wrap"><span>${esc(view.seatABot.name)} ${view.totalSeatA}</span>
    <div class="score-bar"><div class="score-bar-a" style="width:${(view.totalSeatA / total) * 100}%"></div>
    <div class="score-bar-b" style="width:${(view.totalSeatB / total) * 100}%"></div></div>
    <span>${view.totalSeatB} ${esc(view.seatBBot.name)}</span></div>`;
}

function finalBanner(log, step) {
  if (step < 60) return "";
  const text =
    log.result === "draw"
      ? `🏁 Duel drawn ${log.totalA} : ${log.totalB} — equal totals`
      : `🏁 ${esc(botById(log.winnerBotId).name)} wins the duel ${Math.max(log.totalA, log.totalB)} : ${Math.min(log.totalA, log.totalB)}`;
  return `<div class="final-banner">${text} · seed “${esc(log.seed)}” · log hash <span class="mono">${log.hash}</span></div>`;
}

/* ---------------------------------------------------------- 1 · Arena */
function renderArena() {
  const s = state.arena;
  const log = runDuel(botById(s.a), botById(s.b), s.seed);
  const view = duelViewAtStep(log, s.step);
  $("#screen-arena").innerHTML = `
    <div class="controls">
      <label>Bot A <select id="arena-a">${botOptions(s.a)}</select></label>
      <label>Bot B <select id="arena-b">${botOptions(s.b)}</select></label>
      <label>Seed <input type="text" id="arena-seed" value="${esc(s.seed)}" size="12"></label>
      <button id="arena-apply">Load duel</button>
      <button id="arena-back" ${s.step === 0 ? "disabled" : ""}>◀ Step back</button>
      <button id="arena-play" class="primary">${s.timer ? "⏸ Pause" : "▶ Play"}</button>
      <button id="arena-fwd" ${s.step >= 60 ? "disabled" : ""}>Step forward ▶</button>
      <button id="arena-restart">↺ Restart</button>
      <span class="seed-chip">seed “${esc(log.seed)}” · log hash <span class="hash mono">${log.hash}</span></span>
    </div>
    ${finalBanner(log, s.step)}
    <div class="duel-grid">
      ${botPanel("A", view.seatABot, view, view.current)}
      ${orderCard(log, view, s.step)}
      ${botPanel("B", view.seatBBot, view, view.current)}
    </div>
    ${scoreBar(view)}
    <div class="panel"><h2>Live order log — playing ${view.playing} (Seat A = ${esc(view.seatABot.name)}, Seat B = ${esc(view.seatBBot.name)})</h2>
      <div class="log-scroll" id="arena-log">${logTable(log, s.step, view.playing, true)}</div>
    </div>`;
  const stop = () => { if (s.timer) { clearInterval(s.timer); s.timer = null; } };
  $("#arena-a").onchange = (e) => { stop(); s.a = e.target.value; renderArena(); };
  $("#arena-b").onchange = (e) => { stop(); s.b = e.target.value; renderArena(); };
  $("#arena-apply").onclick = () => { stop(); s.seed = $("#arena-seed").value.trim() || "arena-8"; s.step = 0; renderArena(); };
  $("#arena-back").onclick = () => { stop(); s.step = Math.max(0, s.step - 1); renderArena(); };
  $("#arena-fwd").onclick = () => { stop(); s.step = Math.min(60, s.step + 1); renderArena(); };
  $("#arena-restart").onclick = () => { stop(); s.step = 0; renderArena(); };
  $("#arena-play").onclick = () => {
    if (s.timer) { stop(); renderArena(); return; }
    if (s.step >= 60) s.step = 0;
    s.timer = setInterval(() => {
      s.step += 1;
      if (s.step >= 60) stop();
      renderArena();
    }, 650);
    renderArena();
  };
  scrollLogToCurrent("#arena-log");
}

/* --------------------------------------------------------- 2 · Replay */
function renderReplay() {
  const s = state.replay;
  const log = s.importedLog ?? runDuel(botById(s.a), botById(s.b), s.seed);
  const view = duelViewAtStep(log, s.step);
  const nameOfSeat = (seat) => (seat === "A" ? view.seatABot.name : view.seatBBot.name);
  $("#screen-replay").innerHTML = `
    <div class="seed-banner">
      <div><div class="banner-label">Replay seed</div><div class="seed-value">“${esc(log.seed)}”</div></div>
      <div><div class="banner-label">Duel-log hash</div><div class="hash-value mono">${log.hash}</div></div>
      <div class="muted" style="max-width:340px">Same seed + same bots ⇒ identical log, every time.
        ${esc(botById(log.botA).name)} vs ${esc(botById(log.botB).name)} ·
        final ${log.totalA} : ${log.totalB}${log.result === "draw" ? " (draw)" : " — " + esc(botById(log.winnerBotId).name) + " wins"}</div>
    </div>
    <div class="controls">
      <label>Bot A <select id="replay-a">${botOptions(log.botA)}</select></label>
      <label>Bot B <select id="replay-b">${botOptions(log.botB)}</select></label>
      <label>Seed <input type="text" id="replay-seed" value="${esc(log.seed)}" size="12"></label>
      <button id="replay-load">Open replay from seed</button>
      <button id="replay-back" ${s.step === 0 ? "disabled" : ""}>◀ Prev order</button>
      <span class="step-label">Order ${Math.max(1, s.step)} / 60</span>
      <button id="replay-fwd" ${s.step >= 60 ? "disabled" : ""}>Next order ▶</button>
      <input type="range" id="replay-slider" min="0" max="60" value="${s.step}" style="flex:1">
    </div>
    ${finalBanner(log, s.step)}
    <div class="duel-grid">
      ${botPanel("A", view.seatABot, view, view.current)}
      ${orderCard(log, view, s.step)}
      ${botPanel("B", view.seatBBot, view, view.current)}
    </div>
    <div class="panel"><h2>Why was this order won or lost?</h2>
      <div class="why-box">${view.current ? esc(explainOrder(view.current, nameOfSeat)) : "Step forward to the first order."}</div>
    </div>
    <div class="panel"><h2>Full duel log — both playings, seats swapped</h2>
      <div class="log-scroll" id="replay-log">${logTable(log, s.step, null)}</div>
    </div>`;
  $("#replay-load").onclick = () => {
    s.a = $("#replay-a").value; s.b = $("#replay-b").value;
    s.seed = $("#replay-seed").value.trim() || "arena-8";
    s.importedLog = null; s.step = 0; renderReplay();
  };
  $("#replay-back").onclick = () => { s.step = Math.max(0, s.step - 1); renderReplay(); };
  $("#replay-fwd").onclick = () => { s.step = Math.min(60, s.step + 1); renderReplay(); };
  $("#replay-slider").oninput = (e) => { s.step = Number(e.target.value); renderReplay(); };
  scrollLogToCurrent("#replay-log");
}

/* ---------------------------------------------------- 3 · Leaderboard */
function renderLeaderboard() {
  const s = state.leaderboard;
  const { table, duels } = roundRobinTable(BOT_ROSTER, s.seed);
  const rows = table
    .map(
      (r, i) => `<tr><td class="rank">${i + 1}</td><td><b>${esc(r.name)}</b><br><span class="muted">${esc(botById(r.botId).tagline)}</span></td>
        <td class="num">${r.played}</td><td class="num">${r.won}</td><td class="num">${r.drawn}</td><td class="num">${r.lost}</td>
        <td class="num pts">${r.points}</td><td class="num">${r.averageScore.toFixed(1)}</td>
        <td class="num">${r.scoreFor} : ${r.scoreAgainst}</td><td class="num">${r.scoreDiff > 0 ? "+" : ""}${r.scoreDiff}</td></tr>`,
    )
    .join("");
  const results = duels
    .map(
      (d) => `<div class="duel-result">${esc(botById(d.botA).name)} <b>${d.totalA} : ${d.totalB}</b> ${esc(botById(d.botB).name)}
        <span class="muted">· ${d.result === "draw" ? "draw" : esc(botById(d.winnerBotId).name) + " wins"} · hash <span class="mono">${d.hash.slice(0, 8)}</span></span></div>`,
    )
    .join("");
  $("#screen-leaderboard").innerHTML = `
    <div class="controls">
      <label>League seed <input type="text" id="league-seed" value="${esc(s.seed)}" size="12"></label>
      <button id="league-apply">Run round-robin</button>
      <span class="muted">Every pair plays a full duel — 30 orders twice, seats swapped (= both seat orders).
        League points: <b>3</b> win · <b>1</b> draw · <b>0</b> loss.</span>
      <span class="seed-chip">seed “${esc(s.seed)}” · ${duels.length} duels · ${BOT_ROSTER.length} bots</span>
    </div>
    <div class="panel"><h2>🏆 Round-robin leaderboard</h2>
      <table class="leaderboard-table"><thead><tr><th>#</th><th>Bot</th><th class="num">Played</th>
        <th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">League pts</th>
        <th class="num">Avg score</th><th class="num">Score for:against</th><th class="num">Diff</th></tr></thead>
        <tbody>${rows}</tbody></table>
    </div>
    <div class="panel"><h2>All ${duels.length} duel results (deterministic from the league seed)</h2>
      <div class="duel-results">${results}</div>
    </div>`;
  $("#league-apply").onclick = () => { s.seed = $("#league-seed").value.trim() || "league-7"; renderLeaderboard(); };
}

/* ----------------------------------------------- 4 · Version comparison */
function renderCompare() {
  const s = state.compare;
  const botX = botById(s.x);
  const botY = botById(s.y);
  const opponents = BOT_ROSTER.filter((bot) => bot.id !== s.x && bot.id !== s.y).slice(0, 3);
  const result = compareVersions(botX, botY, opponents, s.seed);
  const matchRows = result.matches
    .map(
      (m) => `<tr><td><b>${esc(m.opponentName)}</b><br><span class="muted mono">${esc(m.seed)}</span></td>
        <td class="num">${m.xTotal} : ${m.opponentVsX} (${m.xResult})</td>
        <td class="num">${m.yTotal} : ${m.opponentVsY} (${m.yResult})</td>
        <td class="num"><b>${m.yTotal - m.xTotal > 0 ? "+" : ""}${m.yTotal - m.xTotal}</b></td>
        <td class="num">${m.changedOrders.length} orders changed</td></tr>`,
    )
    .join("");
  const changed = result.matches
    .flatMap((m) =>
      m.changedOrders.map(
        (c) => `<tr><td>${esc(m.opponentName)}</td><td>P${c.playing} #${c.orderIndex + 1}</td>
          <td class="num">${c.size}</td><td class="num">${c.ceiling}</td>
          <td class="num">${c.xBid ?? "pass"} → ${c.yBid ?? "pass"}</td>
          <td>${c.xWon ? "won" : "lost"} → <b>${c.yWon ? "won" : "lost"}</b></td>
          <td class="num">${c.xProfit} → ${c.yProfit}</td></tr>`,
      ),
    )
    .join("");
  const diff = result.difference;
  $("#screen-compare").innerHTML = `
    <div class="controls">
      <label>Version X <select id="compare-x">${botOptions(s.x)}</select></label>
      <label>Version Y <select id="compare-y">${botOptions(s.y)}</select></label>
      <label>Seed <input type="text" id="compare-seed" value="${esc(s.seed)}" size="12"></label>
      <button id="compare-apply">Compare versions</button>
      <span class="muted">Same 3 opponents, same seeds — only the version differs.</span>
    </div>
    <div class="panel diff-banner">
      <div><div class="muted">${esc(botX.name)} total (3 duels)</div><div class="diff-big">${result.xGrandTotal}</div></div>
      <div style="font-size:30px">→</div>
      <div><div class="muted">${esc(botY.name)} total (3 duels)</div><div class="diff-big">${result.yGrandTotal}</div></div>
      <div><div class="muted">Difference (Y − X)</div>
        <div class="diff-big ${diff > 0 ? "diff-pos" : diff < 0 ? "diff-neg" : ""}">${diff > 0 ? "+" : ""}${diff}</div></div>
      <div class="muted" style="max-width:380px">${diff === 0 ? "No score difference on these seeds." :
        `${esc(diff > 0 ? botY.name : botX.name)} scores ${Math.abs(diff)} more points across the same three opponents on seed “${esc(s.seed)}”.`}</div>
    </div>
    <div class="panel"><h2>${esc(botX.name)} vs ${esc(botY.name)} — same opponents, same seeds</h2>
      <table><thead><tr><th>Opponent</th><th class="num">${esc(botX.name)} duel</th>
        <th class="num">${esc(botY.name)} duel</th><th class="num">Δ score</th><th class="num">Changed</th></tr></thead>
        <tbody>${matchRows}</tbody></table>
    </div>
    <div class="panel"><h2>Orders where the result changed (${result.matches.reduce((n, m) => n + m.changedOrders.length, 0)})</h2>
      <div class="changed-scroll"><table><thead><tr><th>Opponent</th><th>Order</th><th class="num">Size</th>
        <th class="num">Ceiling</th><th class="num">Bid X → Y</th><th>Outcome X → Y</th><th class="num">Profit X → Y</th></tr></thead>
        <tbody>${changed || `<tr><td colspan="7">No order changed.</td></tr>`}</tbody></table></div>
    </div>
    <div class="dev-strip"><span class="dev-title">Developer interface (screen 5)</span>
      <pre>bot.bid({ seed, playing, orderIndex, ordersLeft, size, ceiling, cost, capacityLeft, seat })
  -&gt; integer bid | null (pass)   // valid: bid &gt; cost, bid ≤ ceiling, capacity enough
exportDuelLog(log) -&gt; JSON · importDuelLog(json) -&gt; validated log (hash re-checked)</pre>
    </div>`;
  $("#compare-x").onchange = (e) => { s.x = e.target.value; renderCompare(); };
  $("#compare-y").onchange = (e) => { s.y = e.target.value; renderCompare(); };
  $("#compare-apply").onclick = () => { s.seed = $("#compare-seed").value.trim() || "compare-9"; renderCompare(); };
}

/* ------------------------------------------------------ 5 · Developer */
function renderDeveloper() {
  const s = state.developer;
  const arenaLog = runDuel(botById(state.arena.a), botById(state.arena.b), state.arena.seed);
  const roster = BOT_ROSTER.map(
    (bot) => `<tr><td><b>${esc(bot.name)}</b></td><td class="mono">${bot.id}</td><td>${esc(bot.tagline)}</td></tr>`,
  ).join("");
  $("#screen-developer").innerHTML = `
    <div class="two-col">
      <div class="panel"><h2>Bot interface</h2>
        <p class="muted">A bot is a plain JavaScript function. It receives only the visible state
          (never the opponent's bid or capacity) and returns an integer bid or <code>null</code> to pass.
          It must be deterministic: same state in, same bid out.</p>
        <pre class="interface-code">// game/src/bots.js — add your bot to BOT_ROSTER
export function myBotBid(state) {
  // state = { seed, playing, orderIndex, ordersLeft,
  //           size, ceiling, cost, capacityLeft, seat }
  if (state.capacityLeft &lt; state.size) return null; // pass
  const bid = state.cost + 2;      // profit 2 if it wins
  return bid &lt;= state.ceiling ? bid : null;
}
// valid bid: integer, bid &gt; cost (3/unit),
// bid &lt;= ceiling, capacityLeft &gt;= size.
// Lowest valid bid wins; tie -&gt; Seat A.</pre>
        <h3>Built-in bots</h3>
        <table><thead><tr><th>Bot</th><th>Id</th><th>Strategy</th></tr></thead><tbody>${roster}</tbody></table>
      </div>
      <div class="panel"><h2>Duel-log export / import (JSON)</h2>
        <p class="muted">Current arena duel: ${esc(botById(arenaLog.botA).name)} vs ${esc(botById(arenaLog.botB).name)},
          seed “${esc(arenaLog.seed)}”, hash <span class="mono">${arenaLog.hash}</span>, final ${arenaLog.totalA} : ${arenaLog.totalB}.</p>
        <textarea id="dev-export" rows="9" readonly>${esc(exportDuelLog(arenaLog))}</textarea>
        <p>
          <button id="dev-download" class="primary">⬇ Download duel log JSON</button>
          <button id="dev-copy">Copy export</button>
        </p>
        <h3>Import a duel log</h3>
        <textarea id="dev-import" rows="7" placeholder="Paste a botarena-duel-log/v1 JSON here, or choose a file below…"></textarea>
        <p>
          <input type="file" id="dev-file" accept=".json,application/json">
          <button id="dev-import-btn" class="primary">Validate + import</button>
          <button id="dev-open-replay" ${state.replay.importedLog ? "" : "disabled"}>Open imported log in Replay</button>
        </p>
        <p id="dev-status" class="${s.statusOk ? "status-ok" : "status-err"}">${esc(s.status)}</p>
      </div>
    </div>`;
  $("#dev-download").onclick = () => {
    const blob = new Blob([exportDuelLog(arenaLog)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "botarena-duel-" + arenaLog.seed + "-" + arenaLog.hash + ".json";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  $("#dev-copy").onclick = async () => {
    await navigator.clipboard.writeText(exportDuelLog(arenaLog));
    s.status = "Export copied to clipboard."; s.statusOk = true; renderDeveloper();
  };
  $("#dev-file").onchange = async (e) => {
    const file = e.target.files[0];
    if (file) $("#dev-import").value = await file.text();
  };
  $("#dev-import-btn").onclick = () => {
    try {
      const log = importDuelLog($("#dev-import").value);
      state.replay.importedLog = log;
      state.replay.step = 14;
      s.status = `✓ Valid duel log imported: seed “${log.seed}”, hash ${log.hash}, ` +
        `${botById(log.botA).name} ${log.totalA} : ${log.totalB} ${botById(log.botB).name}.`;
      s.statusOk = true;
    } catch (err) {
      s.status = "✗ Import rejected: " + err.message;
      s.statusOk = false;
    }
    renderDeveloper();
  };
  const openBtn = $("#dev-open-replay");
  if (openBtn) openBtn.onclick = () => showScreen("replay");
}

/** Scroll only the log box (never the page) so the current row is visible. */
function scrollLogToCurrent(selector) {
  const box = $(selector);
  const row = box ? box.querySelector("tr.is-current") : null;
  if (box && row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2);
}

/* ------------------------------------------------------------- shell */
const RENDERERS = {
  arena: renderArena,
  replay: renderReplay,
  leaderboard: renderLeaderboard,
  compare: renderCompare,
  developer: renderDeveloper,
};

function showScreen(name) {
  state.screen = RENDERERS[name] ? name : "arena";
  document.querySelectorAll(".tab").forEach((tab) =>
    tab.classList.toggle("is-active", tab.dataset.screen === state.screen));
  for (const key of Object.keys(RENDERERS)) {
    $("#screen-" + key).hidden = key !== state.screen;
  }
  RENDERERS[state.screen]();
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.onclick = () => showScreen(tab.dataset.screen);
});
showScreen(state.screen);
