// Lantern Deep — four seeded maze halls, brass keys, barred doors,
// patrolling Wardens, and a chart that inks itself in as you explore.
//
// Entry program for the make.fun bounty: stage the finished game and its
// screenshots into the output directory, then let the vendored dossier
// builder describe exactly what was staged. Node standard library only.
// The output directory is never wiped: files are copied over whatever is
// there, and dossier.json is written last, from the staged tree itself,
// so what the scorer reads is exactly what this program produced.

import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

mkdirSync(outDir, { recursive: true });
cpSync(join(repoDir, "game"), join(outDir, "game"), { recursive: true });
cpSync(join(repoDir, "screenshots"), join(outDir, "screenshots"), { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, "dossier.json"), dossier);
console.log(`Lantern Deep staged to ${outDir} (dossier ${dossier.length} bytes)`);
