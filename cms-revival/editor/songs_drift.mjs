// Сверка «Песни Ступеней» с корпусом: каждый YouTube-трек из [mus] статей
// (docs/art/*.zml, включая спойлеры) должен быть отражён плиткой в
// docs/songs/index.zml, а art-id статьи — стоять в списке этой плитки.
// Автодобавления нет: правка статьи на сайте страницу песен НЕ трогает →
// после таких правок запускать эту сверку и дописывать плитки по add_art.md §5.
// Трек считается отражённым, если art-id статьи стоит в плитке с тем же ytID
// ИЛИ с тем же/вложенным названием (одна песня бывает разными загрузками и
// подписями: «Моя Звезда Всегда Со Мной» ⊃ «Моя Звезда», «Берегись, Мастер» ⊃ «Берегись»).
// Также проверяет, что счётчик в index.zml (summary + вводная) = числу плиток.
// Usage: node cms-revival/editor/songs_drift.mjs   → код 0 = расхождений нет, 1 = есть.

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { decodeSpoilers } from "./render.js";

const here = dirname(fileURLToPath(import.meta.url)); // cms-revival/editor
const docs = join(here, "..", "..", "docs");

const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е")
  .replace(/\[\^[^\]]*\]/g, " ").replace(/\(.*?\)/g, " ")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const YT_RX = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/))([\w-]{11})/i;

const songsZml = readFileSync(join(docs, "songs", "index.zml"), "utf8");
const shir = /\[shir\b[^\]]*\]([\s\S]*?)\[\/shir\]/i.exec(songsZml);
if (!shir) { console.error("нет блока [shir] в docs/songs/index.zml"); process.exit(2); }
const tiles = shir[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
  const f = line.split("|").map((x) => x.trim());
  const arts = (f[3] || "").split(",").map((x) => x.split(":")[0].trim()).filter(Boolean);
  return { yt: f[0], comp: f[1] || "", key: norm(f[1]), arts };
});

const problems = [];
let total = 0;
for (const f of readdirSync(join(docs, "art")).filter((f) => f.endsWith(".zml")).sort()) {
  const art = f.slice(0, -4);
  const zml = decodeSpoilers(readFileSync(join(docs, "art", f), "utf8"));
  for (const m of zml.matchAll(/\[mus\b[^\]]*\]([\s\S]*?)\[\/mus\]/gi)) {
    for (const raw of m[1].split(/\r?\n/)) {
      const tm = /^\[(.+)\]$/.exec(raw.trim());
      if (!tm) continue;
      const p = tm[1].split("|").map((x) => x.trim());
      const ym = YT_RX.exec(p[0]);
      if (!ym) continue;
      total++;
      const yt = ym[1], title = p[1] || "", key = norm(title);
      const mine = tiles.filter((t) => t.arts.includes(art));
      const ok = mine.some((t) => t.yt === yt || (key && t.key && (key.includes(t.key) || t.key.includes(key))));
      if (ok) continue;
      const tile = tiles.find((t) => t.yt === yt) || (key && tiles.find((t) => t.key === key));
      problems.push(tile
        ? `${art}: «${title}» (${yt}) — есть плитка «${tile.comp}» (${tile.yt}), дописать в неё ${art}`
        : `${art}: «${title}» — ${p[2] || "без автора"} (${yt}) — плитки нет, завести новую`);
      if (/^\[/.test(p[0])) problems.push(`${art}: битая строка трека «${raw.trim()}»`);
    }
  }
}

const n = tiles.length;
for (const [label, rx] of [["summary", /^summary:.*?(\d+)\s+композици/m], ["вводная", /Вся музыка корпуса\s+—\s+(\d+)/]]) {
  const cm = rx.exec(songsZml);
  if (!cm) problems.push(`счётчик (${label}) в index.zml не найден`);
  else if (+cm[1] !== n) problems.push(`счётчик (${label}) в index.zml = ${cm[1]}, плиток ${n}`);
}

console.log(`плиток ${n}, YouTube-треков в корпусе ${total}, расхождений ${problems.length}`);
for (const p of problems) console.log("  " + p);
process.exit(problems.length ? 1 : 0);
