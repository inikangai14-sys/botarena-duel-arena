// BotArena built-in bots. Every bot is a deterministic function of the
// visible state only:
//
//   bid({ seed, playing, orderIndex, ordersLeft, size, ceiling, cost,
//         capacityLeft, seat }) -> integer bid | null (pass)
//
// A bot never sees the opponent's bid or capacity. Same state in, same
// bid out — that is what makes every duel replayable from its seed.

import { mulberry32, seedToInt } from "./duel-engine.js";

/** Clamp a desired bid into the legal window, or pass if none exists. */
function legalBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

/** Sprint — bids just above cost to win volume, passes only when full. */
export function sprintBid(state) {
  return legalBid(state, state.cost + 1 + (state.size >= 4 ? 1 : 0));
}

/** Marge — bids for margin: near the ceiling, skips thin orders. */
export function margeBid(state) {
  const headroom = state.ceiling - state.cost;
  if (headroom < 5) return null; // not enough margin on the table
  return legalBid(state, state.cost + Math.ceil(headroom * 0.72));
}

/**
 * Taktik v1 — adapts to remaining capacity and orders left: when capacity
 * is plentiful relative to the orders remaining it bids low to fill up;
 * when capacity is scarce it holds out for fat ceilings.
 */
export function taktikBid(state) {
  const capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
  const headroom = state.ceiling - state.cost;
  if (headroom < 2) return null;
  let share;
  if (capacityPerOrder > 1.6) share = 0.18; // plenty of room: go win it
  else if (capacityPerOrder > 0.9) share = 0.42;
  else share = 0.68; // scarce: only at a good price
  if (state.ordersLeft <= 4 && state.capacityLeft >= state.size) share = Math.min(share, 0.25);
  return legalBid(state, state.cost + Math.max(1, Math.round(headroom * share)));
}

/**
 * Taktik v2 — v1 plus two fixes: it values small orders (better profit per
 * capacity) and stops wasting bids on low ceilings early while capacity
 * is still precious. This is the "new version" in Version comparison.
 */
export function taktikV2Bid(state) {
  const capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
  const headroom = state.ceiling - state.cost;
  const profitPerUnitAtCeiling = headroom / state.size;
  if (headroom < 2) return null;
  // Lesson from v1: capacity is the real budget (24 units for 30 orders).
  // Winning cheap orders early starves the bot later, so v2 only spends
  // capacity where the profit per unit is decent, and bids a healthy
  // share of the headroom instead of racing to the bottom.
  if (state.orderIndex < 20 && profitPerUnitAtCeiling < 1.6 && capacityPerOrder < 1.5) {
    return null; // save capacity for better-paying orders
  }
  let share;
  if (capacityPerOrder > 1.6) share = 0.38; // room to spare: still get paid
  else if (capacityPerOrder > 0.9) share = 0.55;
  else share = 0.72; // scarce capacity: only at a good price
  if (state.size <= 2) share *= 0.88; // small orders: fight a little harder
  if (state.ordersLeft <= 5 && state.capacityLeft >= state.size) share = Math.min(share, 0.2);
  return legalBid(state, state.cost + Math.max(1, Math.round(headroom * share)));
}

/**
 * Zufall-fix — seeded pseudo-random. The draw is derived from
 * (seed, playing, orderIndex, seat), so it is random-looking across
 * orders yet perfectly reproducible in a replay.
 */
export function zufallBid(state) {
  const random = mulberry32(
    seedToInt("zufall:" + state.seed + ":" + state.playing + ":" + state.orderIndex + ":" + state.seat),
  );
  if (random() < 0.16) return null; // sometimes sits an order out
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  return legalBid(state, state.cost + 1 + Math.floor(random() * headroom));
}

/** Sparsam — patient saver: only bids when the ceiling is generous. */
export function sparsamBid(state) {
  const headroom = state.ceiling - state.cost;
  if (state.ordersLeft > 8 && headroom < 9) return null;
  if (headroom < 3) return null;
  return legalBid(state, state.cost + Math.ceil(headroom * 0.5));
}

export const BOT_ROSTER = [
  { id: "sprint", name: "Sprint", tagline: "Low bids, wins volume", bid: sprintBid },
  { id: "marge", name: "Marge", tagline: "Bids for margin, skips thin orders", bid: margeBid },
  { id: "taktik-v1", name: "Taktik v1", tagline: "Adapts to capacity + orders left", bid: taktikBid },
  { id: "taktik-v2", name: "Taktik v2", tagline: "v1 + profit-per-unit discipline", bid: taktikV2Bid },
  { id: "zufall-fix", name: "Zufall-fix", tagline: "Seeded pseudo-random", bid: zufallBid },
  { id: "sparsam", name: "Sparsam", tagline: "Patient, waits for fat ceilings", bid: sparsamBid },
];

export function botById(id) {
  return BOT_ROSTER.find((bot) => bot.id === id) ?? BOT_ROSTER[0];
}
