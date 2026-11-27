// Проверка кодека [spl] и рендера: node spl_test.mjs <path-to-render.js> <docs/art dir>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const [renderPath, artDir] = process.argv.slice(2);
const R = await import(pathToFileURL(renderPath).href);
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };

const fm = "---\ntitle: Тест [spl]не трогать[/spl]\ndate: 2026-11-27\n---\n";
const body = "Развязка: [spl]он достиг _вершины_ [^1][/spl] и [spl=\"03H_7.gif\"]тайна «ёж»[/spl].\n\n## Глава [spl]секрет[/spl] два\n\nПеренос [spl]не\nспойлер[/spl]\n\n[^1]: сноска\n";
const zml = fm + body;
const enc = R.encodeSpoilers(zml);
ok(enc.startsWith(fm), "frontmatter не тронут");
ok(!/он достиг|тайна|секрет/.test(enc.slice(fm.length)), "в теле нет открытого текста спойлеров");
ok(/\[spl="03H_7\.gif"\]~b64:/.test(enc), "обложка сохранена, текст закодирован");
ok(enc.includes("[spl]не\nспойлер[/spl]"), "многострочный [spl] не кодируется");
ok(R.decodeSpoilers(enc) === zml, "decode(encode(x)) === x");
ok(R.encodeSpoilers(enc) === enc, "повторное кодирование идемпотентно");

const manifest = JSON.parse(readFileSync(join(artDir, "..", "editor", "data", "manifest.json"), "utf8"));
const byArt = Object.fromEntries(manifest.map((r) => [r.art, r]));
const ctx = (z) => ({
  zml: z, rec: { art: "ZZZ", section: "other", title: "", url: "" }, manifest, manifestByArt: byArt,
  zoharIndex: JSON.parse(readFileSync(join(artDir, "..", "editor", "data", "zohar_index.json"), "utf8")),
  template: readFileSync(join(artDir, "..", "editor", "data", "template_view.html"), "utf8"),
  properNouns: readFileSync(join(artDir, "..", "editor", "data", "proper-nouns.txt"), "utf8"),
  displayConfig: JSON.parse(readFileSync(join(artDir, "..", "config", "display.json"), "utf8")),
  siteConfig: JSON.parse(readFileSync(join(artDir, "..", "editor", "data", "site.json"), "utf8")),
  legacyBody: "",
});
const hPlain = R.renderArticleHtml(ctx(zml));
const hEnc = R.renderArticleHtml(ctx(enc));
ok(hPlain === hEnc, "HTML из открытого и закодированного .zml совпадает");
const article = hEnc.slice(hEnc.indexOf("<article"), hEnc.indexOf("</article>"));
ok(!/он достиг|тайна|секрет/.test(article), "в <article> нет текста спойлеров");
ok(/url\('\.\.\/img\/03H_7\.gif'\)/.test(hEnc), "голое имя обложки → ../img/");
const m = /data-spl="([^"]+)"/.exec(hEnc);
const dec = m && new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
ok(dec && dec.includes("<em>вершины</em>") && dec.includes("cite_note-1"), "data-spl = готовый HTML (курсив, сноска)");
ok(!/id="[^"]*секрет/.test(hEnc), "текст спойлера не утёк в id заголовка");
console.log(fails ? `\n${fails} FAIL` : "\nALL OK");
process.exit(fails ? 1 : 0);
