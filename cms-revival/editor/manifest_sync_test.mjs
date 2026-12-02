// Синк manifest ⇄ structure (render.js: syncManifestWithStructure / affectedArts /
// serializeManifest / legacyBodyFromHtml) на РЕАЛЬНЫХ данных корпуса.
// Запуск из корня репо: node cms-revival/editor/manifest_sync_test.mjs
// Код выхода 0 — всё ок. Ничего не пишет.
//
// Главная проверка полноты: для сценария (swap / перенос / архив / восстановление /
// новая статья) рендерим ВЕСЬ корпус со старым и новым manifest — множество статей,
// чей HTML изменился, должно В ТОЧНОСТИ совпасть с affectedArts(old, new).
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as R from "./render.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const docs = join(repo, "docs");
const rd = (p) => readFileSync(p, "utf8");
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const eqSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

const manifestText = rd(join(repo, "manifest.json")).replace(/\r\n/g, "\n");
const manifest = JSON.parse(manifestText);
const structure = JSON.parse(rd(join(docs, "config", "structure.json")));
const clone = (o) => JSON.parse(JSON.stringify(o));
const env = {
  zoharIndex: JSON.parse(rd(join(here, "data", "zohar_index.json"))),
  template: rd(join(here, "data", "template_view.html")),
  properNouns: rd(join(here, "data", "proper-nouns.txt")),
  displayConfig: JSON.parse(rd(join(docs, "config", "display.json"))),
  siteConfig: JSON.parse(rd(join(here, "data", "site.json"))),
};
const arts = readdirSync(join(docs, "art")).filter((f) => f.endsWith(".zml")).map((f) => f.slice(0, -4));
const zml = Object.fromEntries(arts.map((a) => [a, rd(join(docs, "art", `${a}.zml`))]));
const page = Object.fromEntries(arts.map((a) => [a, rd(join(docs, "art", `${a}.html`))]));
const legacy = Object.fromEntries(arts.map((a) => [a, R.legacyBodyFromHtml(page[a])]));

// rec как в build_views: запись manifest, иначе фолбэк из structure.
function renderAll(man, st) {
  const by = Object.fromEntries(man.map((r) => [r.art, r]));
  const sBy = Object.fromEntries(st.articles.map((a) => [a.art, a]));
  const out = {};
  for (const a of arts) {
    const s = sBy[a];
    const rec = by[a] || (s ? { art: a, section: s.section || "other", title: s.title || "", url: "" } : { art: a, section: "other", title: "", url: "" });
    out[a] = R.renderArticleHtml({ zml: zml[a], rec, manifest: man, manifestByArt: by, ...env, legacyBody: legacy[a] });
  }
  return out;
}
// ya-struct renumber(): позиции 0..n-1 в разделе по (order, art), архивные — не трогаем.
function renumber(st) {
  const secs = new Map();
  for (const a of st.articles) if (a.status !== "archived") (secs.get(a.section) || secs.set(a.section, []).get(a.section)).push(a);
  for (const l of secs.values()) l.sort((x, y) => (x.order - y.order) || (x.art < y.art ? -1 : 1)).forEach((a, i) => { a.order = i; });
  return st;
}
const secList = (st, slug) => st.articles.filter((a) => a.section === slug && a.status !== "archived")
  .sort((x, y) => (x.order - y.order) || (x.art < y.art ? -1 : 1)).map((a) => a.art);

// ── 0. сериализация и «old»-оверлей ───────────────────────────────────────────
ok(R.serializeManifest(JSON.parse(manifestText)) === manifestText,
  "serializeManifest(manifest.json) байт-в-байт = файл (= Python json.dump indent=2, ensure_ascii=False, без \\n в конце)");
const base = renderAll(manifest, structure);
// EOL рабочей копии не важен (autocrlf: в git и на сайте — LF; после checkout файл может быть CRLF)
const lf = (s) => s.replace(/\r\n/g, "\n");
const drift = arts.filter((a) => lf(base[a]) !== lf(page[a]));
ok(drift.length === 0, `рендер ВСЕХ ${arts.length} статей с legacyBody из текущей страницы == файлу в docs/art (браузерный путь = build_views)` +
  (drift.length ? ` — расходятся: ${drift.join(", ")}` : ""));
ok(arts.filter((a) => legacy[a]).length > 300, `«old»-оверлей извлечён у ${arts.filter((a) => legacy[a]).length} статей`);

// ── 1. текущий репо: синк — no-op ─────────────────────────────────────────────
const s0 = R.syncManifestWithStructure(manifest, structure, {});
ok(!s0.changed && s0.manifest.length === manifest.length && s0.manifest.every((r, i) => r === manifest[i]),
  "текущие manifest и structure согласованы: синк ничего не меняет (те же объекты)");
const mSnap = JSON.stringify(manifest), sSnap = JSON.stringify(structure);

// сценарий: новая структура/manifest → affected vs реально изменившиеся страницы
function scenario(name, st, oldMan, info, expect) {
  const sync = R.syncManifestWithStructure(oldMan, st, info || {});
  const aff = R.affectedArts(oldMan, sync.manifest);
  const before = oldMan === manifest ? base : renderAll(oldMan, structure);
  const after = renderAll(sync.manifest, st);
  const changed = arts.filter((a) => before[a] !== after[a]);
  ok(eqSet(aff, changed), `${name}: affectedArts = страницы, чей HTML реально меняется [${aff.join(", ")}]` +
    (eqSet(aff, changed) ? "" : ` ≠ [${changed.join(", ")}]`));
  if (expect) ok(eqSet(aff, expect), `${name}: затронуты ровно ожидаемые [${expect.join(", ")}]`);
  // в изменившихся страницах меняется ТОЛЬКО навигация/раздел (строки с prev/next/секцией)
  const navOnly = changed.every((a) => {
    const b = before[a].split("\n"), c = after[a].split("\n");
    if (b.length !== c.length) return false;
    return b.every((l, i) => l === c[i] || /tn-prev|tn-next|tn-section|class="prev"|class="next"|ART_SECTION|data-art-section|breadcrumbs|<title>/.test(l));
  });
  ok(navOnly, `${name}: в перерисованных страницах меняются только строки навигации`);
  return { sync, aff };
}

// ── 2. swap 6BUA ↔ 266 в «Избранном» (как коммит f8c85cab) ──────────────────────
{
  const st = clone(structure);
  const A = st.articles.find((a) => a.art === "6BUA"), B = st.articles.find((a) => a.art === "266");
  const l = secList(st, "best"), i = l.indexOf("6BUA"), j = l.indexOf("266");
  const exp = [...new Set([l[Math.min(i, j) - 1], "6BUA", "266", l[Math.max(i, j) + 1]].filter(Boolean))];
  [A.order, B.order] = [B.order, A.order];
  const { sync } = scenario("swap 6BUA↔266", renumber(st), manifest, {}, exp);
  ok(sync.updated.length === 2 && sync.added.length === 0, "swap: обновлены 2 записи (section_order), добавлений нет");
}
// ── 3. перенос 266: best → cyberson (в конец, как moveToSection) ──────────────
{
  const st = clone(structure);
  const l = secList(st, "best"), i = l.indexOf("266"), cy = secList(st, "cyberson");
  const a = st.articles.find((x) => x.art === "266");
  a.section = "cyberson";
  a.order = Math.max(...st.articles.filter((x) => x.section === "cyberson" && x.status !== "archived" && x.art !== "266").map((x) => x.order)) + 1;
  const exp = ["266", l[i - 1], l[i + 1], cy[cy.length - 1]].filter(Boolean);
  const { sync } = scenario("перенос 266 best→cyberson", renumber(st), manifest, {}, exp);
  const r = sync.manifest.find((x) => x.art === "266");
  ok(r.section === "cyberson" && r.section_order === cy.length, `перенос: 266 → cyberson#${cy.length} в manifest`);
}
// ── 4. архив 12FA и восстановление 17DB ───────────────────────────────────────
{
  const st = clone(structure);
  const l = secList(st, "shoshana"), i = l.indexOf("12FA");
  st.articles.find((x) => x.art === "12FA").status = "archived";
  const { sync } = scenario("архив 12FA", renumber(st), manifest, {}, ["12FA", l[i - 1], l[i + 1]]);
  const r = sync.manifest.find((x) => x.art === "12FA");
  ok(r.section === "shoshana" && r.section_order === null, "архив: section сохранён, section_order = null (вне prev/next)");
}
{
  const st = clone(structure);
  const l = secList(st, "shoshana");
  const a = st.articles.find((x) => x.art === "17DB");
  ok(a.status === "archived", "17DB в structure — архивная (исходное состояние)");
  a.status = "published"; a.order = Math.max(...st.articles.filter((x) => x.section === "shoshana" && x.status !== "archived" && x.art !== "17DB").map((x) => x.order)) + 1;
  const { sync } = scenario("восстановление 17DB", renumber(st), manifest, {}, ["17DB", l[l.length - 1]]);
  ok(sync.manifest.find((x) => x.art === "17DB").section_order === l.length, `восстановление: 17DB → shoshana#${l.length}`);
}
// ── 5. статья без записи в manifest (созданная на сайте, напр. 6A9) ───────────
{
  const old = manifest.filter((r) => r.art !== "6A9");
  const info = { "6A9": R.manifestInfoFromZml(zml["6A9"]) };
  const cy = secList(structure, "cyberson"), i = cy.indexOf("6A9");
  const { sync } = scenario("дозапись 6A9", structure, old, info, ["6A9", cy[i - 1], cy[i + 1]]);
  ok(eqSet(sync.added, ["6A9"]) && sync.updated.length === 0, "дозапись: added = [6A9], обновлений нет");
  const rec = sync.manifest[sync.manifest.length - 1];
  const ref = manifest.find((r) => r.art === "6BU");
  ok(JSON.stringify(Object.keys(rec).sort()) === JSON.stringify(Object.keys(ref).sort()), "дозапись: набор ключей как у корпусной ручной записи (6BU)");
  const st6 = structure.articles.find((a) => a.art === "6A9");
  ok(rec.title === st6.title && rec.date_chosen === st6.date && rec.section === "cyberson" && rec.section_order === i && rec.url === "" &&
    rec.stem === "2026_10_03_6A9" && rec.date_source === "structure", "дозапись: title/date из structure, позиция, stem");
  const maxNum = Math.max(...old.map((r) => parseInt(r.number, 10)));
  ok(rec.number === String(maxNum + 1).padStart(3, "0"), `дозапись: number = ${String(maxNum + 1).padStart(3, "0")}`);
  // как дописалась бы запись, если бы она была ровно такой в manifest — повторный синк no-op
  ok(!R.syncManifestWithStructure(sync.manifest, structure, info).changed, "дозапись: повторный синк — no-op");
}
// ── 6. новая статья «+ статья» (структура как в ya-struct.structureWithNew) ───
{
  const st = clone(structure);
  const ord = Math.max(...st.articles.filter((x) => x.section === "best" && x.status !== "archived").map((x) => x.order)) + 1;
  st.articles.push({ art: "6C2", section: "best", order: ord, status: "published", title: "Тест", date: "2026-12-02" });
  const sync = R.syncManifestWithStructure(manifest, st, { "6C2": { title: "Тест", date: "2026-12-02", img: "6C2.jpg" } });
  const aff = R.affectedArts(manifest, sync.manifest);
  const l = secList(structure, "best");
  ok(eqSet(aff, ["6C2", l[l.length - 1]]), `новая статья в конец best: затронуты [6C2, ${l[l.length - 1]}]`);
  const rec = sync.manifest.find((r) => r.art === "6C2");
  ok(rec.img === "6C2.jpg" && rec.section_order === l.length, "новая статья: img из .zml, section_order = конец раздела");
}
// ── 7. вход не мутируется; списки разделов из нового manifest не меняются ──────
ok(JSON.stringify(manifest) === mSnap && JSON.stringify(structure) === sSnap, "входные manifest/structure не мутированы");
{
  const tpl = rd(join(here, "data", "template_section.html"));
  const byOld = Object.fromEntries(manifest.filter((r) => !["38K", "6A9", "6BR"].includes(r.art)).map((r) => [r.art, r]));
  const byNew = Object.fromEntries(manifest.map((r) => [r.art, r]));
  const same = structure.sections.every((s) => R.renderSectionIndexHtml({ slug: s.slug, structure, manifestByArt: byOld, template: tpl, buildDate: "x" }) ===
    R.renderSectionIndexHtml({ slug: s.slug, structure, manifestByArt: byNew, template: tpl, buildDate: "x" }));
  ok(same, "страницы разделов с дописанными записями (38K/6A9/6BR) — байт-в-байт как с фолбэком на structure");
}

console.log(fails ? `\n${fails} FAIL` : "\nвсе проверки пройдены");
process.exit(fails ? 1 : 0);
