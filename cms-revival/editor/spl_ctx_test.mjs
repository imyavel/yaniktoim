// В каких блоках новой статьи [spl] остаётся сырым: рендер шаблона ya-struct + спойлеры в каждом блоке.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const [renderPath, docs] = process.argv.slice(2);
const R = await import(pathToFileURL(renderPath).href);
const d = (p) => readFileSync(join(docs, p), "utf8");
const manifest = JSON.parse(d("editor/data/manifest.json"));
const base = { rec: { art: "ZZN", section: "other", title: "Новая", url: "" }, manifest,
  manifestByArt: Object.fromEntries(manifest.map((r) => [r.art, r])), zoharIndex: JSON.parse(d("editor/data/zohar_index.json")),
  template: d("editor/data/template_view.html"), properNouns: d("editor/data/proper-nouns.txt"),
  displayConfig: JSON.parse(d("config/display.json")), siteConfig: JSON.parse(d("editor/data/site.json")), legacyBody: "" };
const fm = "---\ntitle: Новая статья\ndate: 2026-11-27\ntype: prose\n---\n";
const cases = {
  "абзац": "Текст [spl]S1[/spl] дальше.",
  "абзац, картинка без кавычек": "Текст [spl=03H.jpg]S2[/spl] дальше.",
  "абзац, перенос внутри": "Текст [spl]S3 начало\nконец[/spl] дальше.",
  "[sub]": "[sub]Подзаголовок [spl]S4[/spl][/sub]",
  "## заголовок": "## Глава [spl]S5[/spl]",
  "[epi]": "[epi]\nЭпиграф [spl]S6[/spl]\n[/epi]",
  "[poem]": "[poem]\nСтрока [spl]S7[/spl]\nвторая\n[/poem]",
  "[quote]": "[quote]\nЦитата [spl]S8[/spl]\n[/quote]",
  "сноска": "Текст.[^1]\n\n[^1]: Сноска [spl]S9[/spl].",
  "[mus] подпись": "[mus]\n[https://youtu.be/XXXXXXXXXXX|Трек [spl]S10[/spl]|Исполнитель]\n[/mus]",
  "[sig]": "[sig]Подпись [spl]S11[/spl][/sig]",
  "[cry]": "[cry]Возглас [spl]S12[/spl][/cry]",
  "> заметка": "> Заметка [spl]S13[/spl]",
  "* список": "* пункт [spl]S14[/spl]\n* второй",
  "[dlg]": "[dlg]\n>> Имя\nРеплика [spl]S15[/spl]\n[/dlg]",
  "[spl] с пробелом в теге": "Текст [ spl ]S16[/spl] и [SPL]S17[/SPL].",
};
for (const [name, body] of Object.entries(cases)) {
  let html, err = "";
  try { html = R.renderArticleHtml({ ...base, zml: fm + body + "\n" }); } catch (e) { err = e.message; }
  const art = html ? html.slice(html.indexOf("<article"), html.indexOf("</article>")) : "";
  const raw = /\[\/?spl/i.test(art) || /\[ spl/i.test(art);
  const nsp = (art.match(/class="spoiler"/g) || []).length;
  const leak = (art.match(/S\d+/g) || []).join(",");
  console.log((err ? "ERR " : raw ? "RAW " : nsp ? "ok  " : "--  ") + name.padEnd(30) + ` spans=${nsp}` + (leak ? ` leak=${leak}` : "") + (err ? " " + err : ""));
}
