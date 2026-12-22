// Version comparison: bot version X and version Y each face the same
// three opponents on the same seeds, so any difference is the version,
// not the draw. Reports the score difference and every order whose
// outcome changed between the two versions.

import { runDuel } from "./duel-engine.js";

/** Flatten a duel log to one comparable outcome per (playing, order). */
function orderOutcomes(log, heroId) {
  const outcomes = new Map();
  for (const playing of log.playings) {
    for (const row of playing.rows) {
      const heroSeat = playing.seatABotId === heroId ? "A" : "B";
      const heroBid = heroSeat === "A" ? row.bidA : row.bidB;
      const heroWon = row.winnerBotId === heroId;
      outcomes.set(playing.playing + ":" + row.orderIndex, {
        playing: playing.playing,
        orderIndex: row.orderIndex,
        size: row.size,
        ceiling: row.ceiling,
        heroBid,
        heroWon,
        profit: heroWon ? row.profit : 0,
        winnerBotId: row.winnerBotId,
      });
    }
  }
  return outcomes;
}

/**
 * compareVersions(botX, botY, opponents[3], seed)
 * -> { matches: [{opponent, seed, xTotal, yTotal, opponentVsX, opponentVsY,
 *                 changedOrders: [...]}],
 *      xGrandTotal, yGrandTotal, difference }
 */
export function compareVersions(botX, botY, opponents, seed) {
  const matches = opponents.map((opponent) => {
    const matchSeed = seed + ":vs-" + opponent.id;
    const duelX = runDuel(botX, opponent, matchSeed);
    const duelY = runDuel(botY, opponent, matchSeed);
    const outcomesX = orderOutcomes(duelX, botX.id);
    const outcomesY = orderOutcomes(duelY, botY.id);
    const changedOrders = [];
    for (const [key, x] of outcomesX) {
      const y = outcomesY.get(key);
      // Only orders whose RESULT changed: win/loss flipped or profit moved.
      if (x.heroWon !== y.heroWon || x.profit !== y.profit) {
        changedOrders.push({ ...x, xBid: x.heroBid, yBid: y.heroBid, xProfit: x.profit, yProfit: y.profit, xWon: x.heroWon, yWon: y.heroWon });
      }
    }
    return {
      opponentId: opponent.id,
      opponentName: opponent.name,
      seed: matchSeed,
      xTotal: duelX.totalA,
      yTotal: duelY.totalA,
      opponentVsX: duelX.totalB,
      opponentVsY: duelY.totalB,
      xResult: duelX.result === "draw" ? "draw" : duelX.winnerBotId === botX.id ? "win" : "loss",
      yResult: duelY.result === "draw" ? "draw" : duelY.winnerBotId === botY.id ? "win" : "loss",
      changedOrders,
    };
  });
  const xGrandTotal = matches.reduce((sum, m) => sum + m.xTotal, 0);
  const yGrandTotal = matches.reduce((sum, m) => sum + m.yTotal, 0);
  return { matches, xGrandTotal, yGrandTotal, difference: yGrandTotal - xGrandTotal };
}
