// BotArena duel engine — the sealed-bid delivery discipline, exactly as briefed.
//
// Rules implemented here (and shown in the UI):
//   * A duel is exactly 30 delivery orders; each order needs 1..5 capacity
//     units and pays at most (ceiling) 8..28 points.
//   * Each bot starts every playing with 24 capacity units.
//   * On each order both bots see the size, the ceiling and their own
//     remaining capacity, then submit one hidden integer bid or pass.
//   * A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the ceiling, and the bot has capacity left.
//   * The lowest valid bid wins. On equal bids the fixed seat priority
//     decides: Seat A wins ties (displayed in the UI).
//   * The winner spends the capacity and earns bid - cost profit.
//   * No valid bid: the order goes to nobody.
//   * The same order sequence is played twice with the seats swapped
//     (capacity resets to 24 for the second playing). The higher total
//     score wins the duel; equal totals are a draw.
//
// Everything is a pure function of (seed, bot A, bot B): the same inputs
// always produce a byte-identical duel log, which hashDuelLog fingerprints.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = "A"; // fixed seat priority on equal bids

/** xmur3 string hash -> 32-bit seed for mulberry32. */
export function seedToInt(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

/** mulberry32 PRNG: tiny, fast, fully deterministic. */
export function mulberry32(state) {
  let a = state >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, derived only from the seed. */
export function seededOrders(seed) {
  const random = mulberry32(seedToInt("orders:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(random() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(random() * 21); // 8..28 points
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

/** Why a bid counts or not. Returns null when valid, else a short reason. */
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return "pass";
  if (!Number.isInteger(bid)) return "not an integer";
  if (capacityLeft < order.size) return "not enough capacity";
  if (bid <= order.cost) return "not above cost " + order.cost;
  if (bid > order.ceiling) return "above ceiling " + order.ceiling;
  return null;
}

export function isValidBid(bid, order, capacityLeft) {
  return bidProblem(bid, order, capacityLeft) === null;
}

/**
 * Play the order sequence once. seatABot / seatBBot are bot objects
 * { id, name, bid(visibleState) -> integer | null }.
 * Capacity starts at 24 for both seats.
 */
export function playSequence(orders, seatABot, seatBBot, seed, playing) {
  const seats = [
    { seat: "A", bot: seatABot, capacityLeft: START_CAPACITY, score: 0, won: 0 },
    { seat: "B", bot: seatBBot, capacityLeft: START_CAPACITY, score: 0, won: 0 },
  ];
  const rows = [];
  for (const order of orders) {
    const bids = seats.map((s) =>
      s.bot.bid({
        seed,
        playing,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: s.capacityLeft,
        seat: s.seat,
      }),
    );
    const problems = seats.map((s, i) => bidProblem(bids[i], order, s.capacityLeft));
    const valid = problems.map((p) => p === null);
    let winnerSeat = null;
    if (valid[0] && valid[1]) {
      if (bids[0] < bids[1]) winnerSeat = "A";
      else if (bids[1] < bids[0]) winnerSeat = "B";
      else winnerSeat = TIE_PRIORITY_SEAT; // equal bids: fixed seat priority
    } else if (valid[0]) winnerSeat = "A";
    else if (valid[1]) winnerSeat = "B";

    let profit = 0;
    if (winnerSeat !== null) {
      const w = seats[winnerSeat === "A" ? 0 : 1];
      profit = bids[winnerSeat === "A" ? 0 : 1] - order.cost;
      w.capacityLeft -= order.size;
      w.score += profit;
      w.won += 1;
    }
    rows.push({
      playing,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bidA: bids[0] ?? null,
      bidB: bids[1] ?? null,
      validA: valid[0],
      validB: valid[1],
      problemA: problems[0],
      problemB: problems[1],
      winnerSeat,
      winnerBotId:
        winnerSeat === null ? null : winnerSeat === "A" ? seatABot.id : seatBBot.id,
      profit,
      capacityAfterA: seats[0].capacityLeft,
      capacityAfterB: seats[1].capacityLeft,
      scoreAfterA: seats[0].score,
      scoreAfterB: seats[1].score,
    });
  }
  return {
    playing,
    seatABotId: seatABot.id,
    seatBBotId: seatBBot.id,
    rows,
    scoreA: seats[0].score,
    scoreB: seats[1].score,
    capacityLeftA: seats[0].capacityLeft,
    capacityLeftB: seats[1].capacityLeft,
    ordersWonA: seats[0].won,
    ordersWonB: seats[1].won,
  };
}

/**
 * A full duel: the same 30 orders played twice, seats swapped.
 * Returns the complete, JSON-serialisable duel log.
 */
export function runDuel(botA, botB, seed) {
  const orders = seededOrders(seed);
  const first = playSequence(orders, botA, botB, seed, 1);
  const second = playSequence(orders, botB, botA, seed, 2); // seats swapped
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  const log = {
    format: "botarena-duel-log/v1",
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    tiePrioritySeat: TIE_PRIORITY_SEAT,
    ordersPerDuel: ORDERS_PER_DUEL,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    orders,
    playings: [first, second],
    totalA,
    totalB,
    winnerBotId: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
    result: totalA === totalB ? "draw" : "win",
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** cyrb53 fingerprint of the log (hash field excluded), 13 hex chars. */
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(5, "0");
}

/** Human sentence: why this order was won, lost, or went to nobody.
 *  nameOfSeat(seat) returns the name of the bot sitting in that seat
 *  during this playing (seats swap between the two playings). */
export function explainOrder(row, nameOfSeat) {
  const a = nameOfSeat("A");
  const b = nameOfSeat("B");
  const bidText = (bid, valid, problem) =>
    bid === null ? "passed" : valid ? "bid " + bid : "bid " + bid + " (invalid: " + problem + ")";
  const left = a + " (Seat A) " + bidText(row.bidA, row.validA, row.problemA);
  const right = b + " (Seat B) " + bidText(row.bidB, row.validB, row.problemB);
  if (row.winnerSeat === null) {
    return left + "; " + right + ". No valid bid, so the order goes to nobody and no capacity is spent.";
  }
  const winnerName = row.winnerSeat === "A" ? a : b;
  let why;
  if (row.validA && row.validB && row.bidA === row.bidB) {
    why = "Equal bids — fixed seat priority gives the order to Seat " + TIE_PRIORITY_SEAT + ".";
  } else if (row.validA && row.validB) {
    why = "Lowest valid bid wins.";
  } else {
    why = "Only one valid bid on the table.";
  }
  return (
    left + "; " + right + ". " + why + " " + winnerName + " (Seat " + row.winnerSeat +
    ") spends " + row.size + " capacity and earns " + row.profit +
    " profit (bid - cost " + row.cost + ")."
  );
}
