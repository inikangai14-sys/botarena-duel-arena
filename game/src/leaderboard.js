// Round-robin leaderboard: every pair of built-in bots plays a full duel
// (the same 30 orders twice, seats swapped — that IS both seat orders).
// League points: 3 per win, 1 per draw, 0 per loss.

import { runDuel } from "./duel-engine.js";

/** One duel per unordered pair, all on the same league seed. */
export function roundRobinDuels(bots, leagueSeed) {
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      duels.push(runDuel(bots[i], bots[j], leagueSeed + ":" + bots[i].id + "-vs-" + bots[j].id));
    }
  }
  return duels;
}

/** Standings rows sorted by league points, then average score. */
export function roundRobinTable(bots, leagueSeed) {
  const duels = roundRobinDuels(bots, leagueSeed);
  const rows = new Map(
    bots.map((bot) => [
      bot.id,
      { botId: bot.id, name: bot.name, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0 },
    ]),
  );
  for (const duel of duels) {
    const a = rows.get(duel.botA);
    const b = rows.get(duel.botB);
    a.played += 1;
    b.played += 1;
    a.scoreFor += duel.totalA;
    a.scoreAgainst += duel.totalB;
    b.scoreFor += duel.totalB;
    b.scoreAgainst += duel.totalA;
    if (duel.result === "draw") {
      a.drawn += 1;
      b.drawn += 1;
      a.points += 1;
      b.points += 1;
    } else if (duel.winnerBotId === duel.botA) {
      a.won += 1;
      b.lost += 1;
      a.points += 3;
    } else {
      b.won += 1;
      a.lost += 1;
      b.points += 3;
    }
  }
  const table = [...rows.values()].map((row) => ({
    ...row,
    averageScore: row.played === 0 ? 0 : row.scoreFor / row.played,
    scoreDiff: row.scoreFor - row.scoreAgainst,
  }));
  table.sort(
    (x, y) => y.points - x.points || y.averageScore - x.averageScore || x.name.localeCompare(y.name),
  );
  return { table, duels };
}
