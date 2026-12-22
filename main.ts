// BotArena entry program (Node 22, standard library only).
//
// Hands the app in: copies game/ (the static, offline BotArena app —
// game/index.html plus plain JS/CSS modules, no build step, no network)
// and screenshots/ from beside this file into the output directory, then
// writes dossier.json there with make.fun's vendored buildDossier.
//
// Output directory: $MAKEFUN_OUTPUT_DIR when set (local runs), else
// /output (the grader). The output directory is created if needed and
// never deleted; existing files in it are left alone apart from the
// game/, screenshots/ and dossier.json this program writes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const repoDir = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The scorer's caps: dossier text 160 KiB, at most 4 screenshots of at
// most 256 KiB each, game/ at most 993 entries / 48 MiB / 1000-byte paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoDir, "game"), join(outputDir, "game"), { recursive: true });
mkdirSync(join(outputDir, "screenshots"), { recursive: true });
if (existsSync(join(repoDir, "screenshots"))) {
  cpSync(join(repoDir, "screenshots"), join(outputDir, "screenshots"), { recursive: true });
}

try {
  writeFileSync(join(outputDir, "dossier.json"), buildDossier(outputDir, caps));
  console.log("BotArena: wrote game/, screenshots/ and dossier.json to " + outputDir);
} catch (err) {
  if (err instanceof DossierError) {
    console.error("BotArena: buildDossier refused this entry: " + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
