# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/inikangai14-sys/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/inikangai14-sys/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete, offline browser app where autonomous bot strategies
compete in sealed-bid delivery duels. Watch a duel live, replay a loss order
by order, check the round-robin leaderboard, and compare two versions of
your bot on identical tasks. Every screen is driven by the real duel engine
in `game/src/duel-engine.js` — no mock-ups, no hard-coded results.

## How to open

The app is plain static files under `game/` (no build step, no network
requests, no external fonts or scripts). Serve the folder with any static
server and open it in desktop Chrome:

```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080
```

Deep links work too, e.g. `index.html?screen=replay&seed=arena-8&step=14`
(screens: `arena`, `replay`, `leaderboard`, `compare`, `developer`).

## The duel rules (exactly as implemented)

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most (ceiling) **8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity. Each submits one **hidden integer bid**, or passes.
- A bid is valid only if it is **above the bot's cost (3 points per capacity
  unit)**, **not above the ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**. On equal bids a **fixed seat priority**
  decides: **Seat A wins ties** (shown in the UI).
- The winner spends the capacity and earns **profit = bid − cost**.
- If there is **no valid bid, the order goes to nobody**.
- The same order sequence is **played twice with the seats swapped**
  (capacity resets to 24 for the second playing). The higher total score
  wins the duel; equal totals are a **draw**.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward and back order by order with both bids, the winner, capacity
   left, running score, order size/ceiling and the seat-priority note
   visible. Future bids stay sealed in the live log.
2. **Replay** — open any finished duel from its seed and step through all
   60 orders (both playings); each order explains why it was won or lost.
   The seed and the duel-log hash are shown in large type.
3. **Leaderboard** — round-robin of all built-in bots (each pair plays a
   full duel = both seat orders), with wins/draws/losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y (default
   Taktik v1 vs Taktik v2) against the same three opponents on the same
   seeds; see the total difference and every order whose result changed.
5. **Developer** — the bot interface, the built-in roster, and JSON
   export/import of a full duel log (download, copy, paste or file import,
   with validation and hash re-check).

## Determinism

The same seed and the same two bots always produce exactly the same duel
log. The seed and a short hash of the log (cyrb53 fingerprint,
`hashDuelLog` in `game/src/duel-engine.js`) are shown on the Arena and
Replay screens, e.g. Taktik v1 vs Taktik v2 on seed `arena-8` always ends
119 : 156 with log hash `a42a0ee8acb214ed`.

## Bot interface

A bot is a plain JavaScript function that receives the visible state and
returns an integer bid or `null` to pass. It never sees the opponent's bid
or capacity, and it must be deterministic: same state in, same bid out.

```js
// game/src/bots.js
export function myBotBid(state) {
  // state = { seed, playing, orderIndex, ordersLeft,
  //           size, ceiling, cost, capacityLeft, seat }
  if (state.capacityLeft < state.size) return null; // pass
  const bid = state.cost + 2;      // profit 2 if it wins
  return bid <= state.ceiling ? bid : null;
}
```

Built-in bots (`game/src/bots.js`, all deterministic):

| Bot | Strategy |
| --- | --- |
| Sprint | Bids just above cost to win volume |
| Marge | Bids for margin, skips thin orders |
| Taktik v1 | Adapts to remaining capacity and orders left |
| Taktik v2 | v1 plus profit-per-unit discipline (saves capacity) |
| Zufall-fix | Seeded pseudo-random (reproducible from the seed) |
| Sparsam | Patient saver, waits for fat ceilings |

## How to add a bot

1. Write a `bid(state)` function in `game/src/bots.js` (see above).
2. Add one entry to `BOT_ROSTER` in the same file:
   `{ id: "my-bot", name: "My Bot", tagline: "…", bid: myBotBid }`.
3. Reload — the bot appears in the Arena, Replay, Leaderboard, Version
   comparison and Developer screens automatically.

## Duel-log JSON

`exportDuelLog(log)` (in `game/src/replay.js`) serialises a full duel log
(`botarena-duel-log/v1`: seed, bots, 30 orders, both playings with every
bid, totals, hash). `importDuelLog(json)` parses and validates it —
including re-checking the hash, so an altered log is rejected — and the
Developer screen can open an imported log in the Replay.

## Repository layout

- `game/index.html` — the app page (root of `game/`)
- `game/src/duel-engine.js` — `runDuel`, `seededOrders`, `hashDuelLog`, `explainOrder`
- `game/src/bots.js` — `sprintBid`, `margeBid`, `taktikBid`, `taktikV2Bid`, `zufallBid`, `sparsamBid`, `BOT_ROSTER`
- `game/src/leaderboard.js` — `roundRobinTable`
- `game/src/compare.js` — `compareVersions`
- `game/src/replay.js` — `exportDuelLog`, `importDuelLog`, `validateDuelLog`
- `game/src/app.js`, `game/src/style.css` — the five screens
- `screenshots/` — 4 real captures of the running app (1280×800)
- `main.ts` — Node 22, standard library only; copies `game/` and
  `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
  `dossier.json` with the vendored `vendor/makefun-game.ts` (`buildDossier`)

Entry for the make.fun bounty
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).
MIT licensed — see `LICENSE`.
