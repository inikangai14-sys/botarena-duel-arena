// Duel-log export / import for the Developer screen and the Replay.
// A duel log is plain JSON (format "botarena-duel-log/v1"); importing one
// validates its shape and re-checks its hash, so a tampered or truncated
// log is rejected instead of replayed.

import { hashDuelLog } from "./duel-engine.js";

/** Serialise a duel log for download / copy-paste. */
export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

/** Shape-check a parsed log. Returns a list of problems ([] = valid). */
export function validateDuelLog(log) {
  const problems = [];
  if (typeof log !== "object" || log === null) return ["log is not a JSON object"];
  if (log.format !== "botarena-duel-log/v1") problems.push('format must be "botarena-duel-log/v1"');
  if (typeof log.seed !== "string") problems.push("seed must be a string");
  if (typeof log.botA !== "string" || typeof log.botB !== "string") problems.push("botA and botB must be bot id strings");
  if (!Array.isArray(log.orders) || log.orders.length !== 30) problems.push("orders must hold exactly 30 orders");
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    problems.push("playings must hold exactly 2 playings (seats swapped)");
  } else {
    log.playings.forEach((playing, i) => {
      if (!Array.isArray(playing.rows) || playing.rows.length !== 30) {
        problems.push("playing " + (i + 1) + " must hold exactly 30 order rows");
      }
    });
    if (log.playings[0].seatABotId !== log.playings[1].seatBBotId ||
        log.playings[0].seatBBotId !== log.playings[1].seatABotId) {
      problems.push("the two playings must swap seats");
    }
  }
  if (typeof log.totalA !== "number" || typeof log.totalB !== "number") problems.push("totalA and totalB must be numbers");
  if (problems.length === 0 && typeof log.hash === "string" && hashDuelLog(log) !== log.hash) {
    problems.push("hash mismatch: this log was altered after the duel (expected " + hashDuelLog(log) + ")");
  }
  return problems;
}

/** Parse + validate imported JSON text. Throws Error with the problems. */
export function importDuelLog(jsonText) {
  let log;
  try {
    log = JSON.parse(jsonText);
  } catch (err) {
    throw new Error("not valid JSON: " + err.message);
  }
  const problems = validateDuelLog(log);
  if (problems.length > 0) throw new Error(problems.join("; "));
  return log;
}

/** All 60 order rows of a duel in replay order (playing 1, then 2). */
export function replayRows(log) {
  return log.playings.flatMap((playing) => playing.rows);
}
