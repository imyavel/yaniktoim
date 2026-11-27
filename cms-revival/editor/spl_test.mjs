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
ok(/Перенос \[spl\]~b64:[A-Za-z0-9+/=]+\[\/spl\]\n/.test(enc), "многострочный [spl] кодируется в одну строку");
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

// Стихи: спойлер на несколько строк [poem], в т.ч. через пустую строку между строфами.
const splB64 = (h) => [...h.matchAll(/data-spl="([^"]+)"/g)].map((x) =>
  new TextDecoder().decode(Uint8Array.from(atob(x[1]), (c) => c.charCodeAt(0))));
const poems = {
  "строки в [poem]": "[poem]\nПервая строка\nВторая [spl]тайна раз\nтайна два[/spl] хвост\nПоследняя\n[/poem]\n",
  "тег на своей строке": "[poem]\nПервая строка\n[spl]\nтайна раз\nтайна два\n[/spl]\nПоследняя\n[/poem]\n",
  "через пустую строку": "[poem]\nПервая строка\n[spl]тайна раз\nтайна два\n\nтайна три[/spl]\nПоследняя\n[/poem]\n",
};
for (const [name, pb] of Object.entries(poems)) {
  const pz = fm + pb;
  const pe = R.encodeSpoilers(pz);
  ok(!/тайна/.test(pe.slice(fm.length)) && R.decodeSpoilers(pe) === pz, `${name}: кодируется, decode(encode(x)) === x`);
  const hp = R.renderArticleHtml(ctx(pz));
  ok(hp === R.renderArticleHtml(ctx(pe)), `${name}: HTML из открытого и закодированного совпадает`);
  const art = hp.slice(hp.indexOf("<article"), hp.indexOf("</article>"));
  const spans = art.match(/class="spoiler"/g) || [];
  const [d0] = splB64(art);
  const ph = /<span class="spoiler-content">([\s\S]*?)<\/span><\/span>/.exec(art);
  ok(spans.length === 1 && !/\[\/?spl/i.test(art) && !/тайна/.test(art) && !art.includes(""),
    `${name}: один .spoiler, сырого тега и открытого текста нет`);
  ok(d0 && /тайна раз<br>тайна два/.test(d0) && !/^<br>|<br>$/.test(d0), `${name}: в data-spl строки через <br>`);
  ok(ph && /<br>/.test(ph[1]) && !/[^  <br>]/.test(ph[1]), `${name}: заглушка с <br>, без текста`);
  ok(/Первая строка/.test(art) && /Последняя/.test(art), `${name}: соседние строки на месте`);
}
// Спойлер, пересекающий маркер блока, не склеивается и не кодируется.
const cross = fm + "[poem]\nа [spl]б\n[/poem]\nв[/spl]\n";
ok(R.encodeSpoilers(cross) === cross, "через маркер блока — не кодируется");
// Длина не ограничена; «[…]»/«[1]» на своей строке — не тег блока; [img …] — тег.
const mus = "[mus]\n[https://youtu.be/A8MO7fkZc5o|Sad, but true|Metallica]\n[/mus]\n\n";
const verse = Array.from({ length: 150 }, (_, i) => (i % 5 === 4 ? "" : "тайна " + i)).join("\n");
const one = (inner) => {
  const h = R.renderArticleHtml(ctx(fm + mus + '[spl="03H_7.gif"]\n' + inner + "\nконец\n[/spl]\n\n" + mus));
  const a = h.slice(h.indexOf("<article"), h.indexOf("</article>"));
  return { raw: /\[\/?spl/i.test(a), n: (a.match(/class="spoiler"/g) || []).length, leak: /тайна/.test(a) };
};
let r1 = one(verse);
ok(!r1.raw && r1.n === 1 && !r1.leak, "150 строк стихов между [mus] — один спойлер");
r1 = one("тайна\n[…]\n[1]\nтайна");
ok(!r1.raw && r1.n === 1 && !r1.leak, "строки «[…]», «[1]» внутри — спойлер работает");
ok(one("тайна\n[img 03H.jpg]\nтайна").raw, "строка [img …] внутри — спойлер не склеивается");

// [aud] целиком внутри спойлера: плеер внутри (в data-spl), ассеты плеера — вне спойлера.
const audSpl = fm + '[poem]\n[spl="03H_7.gif"]\n[aud="Авторское прочтение"]\nZZA_1.ogg | 4:24 | Читает автор\n[/aud]\nтайна раз\nтайна два\n[/spl]\n[/poem]\n';
const encA = R.encodeSpoilers(audSpl);
ok(!/ZZA_1|тайна/.test(encA.slice(fm.length)) && R.decodeSpoilers(encA) === audSpl, "[aud] в спойлере: кодируется целиком, decode(encode(x)) === x");
const hA = R.renderArticleHtml(ctx(audSpl));
ok(hA === R.renderArticleHtml(ctx(encA)), "[aud] в спойлере: HTML из открытого и закодированного совпадает");
const artA = hA.slice(hA.indexOf("<article"), hA.indexOf("</article>"));
const [dA] = splB64(artA);
ok((artA.match(/class="spoiler"/g) || []).length === 1 && !/\[\/?(spl|aud)/i.test(artA) && !/zaud-item|ZZA_1/.test(artA.replace(/data-spl="[^"]*"/g, "")),
  "[aud] в спойлере: один спойлер, плеера и имени файла вне data-spl нет");
ok(dA && /^<link|^<script/.test(dA) === false && /^<div class="zaud"[\s\S]*data-src="\.\.\/audio\/ZZA_1\.ogg" data-dur="264"[\s\S]*<\/div>тайна раз<br>тайна два$/.test(dA),
  "[aud] в спойлере: data-spl = плеер (ogg, 4:24) + строки, без ассетов и лишних <br>");
ok(/Читает автор/.test(dA) && /Авторское прочтение/.test(dA), "[aud] в спойлере: подпись и этикетка внутри");
ok((hA.match(/ya-aud\.js/g) || []).length === 1 && (hA.match(/ya-aud\.css/g) || []).length === 1 && artA.includes("ya-aud.js"),
  "[aud] в спойлере: ассеты плеера ровно один раз, вне спойлера");
const hB = R.renderArticleHtml(ctx(audSpl + "\n[aud]\nZZA_2.mp3\n[/aud]\n"));
ok((hB.match(/ya-aud\.js/g) || []).length === 1, "[aud] в спойлере + обычный [aud]: ассеты один раз");
const audCross = fm + "[spl]\nтайна\n[aud]\nZZA_1.ogg\n[/spl]\n[/aud]\n";
ok(R.encodeSpoilers(audCross) === audCross, "[aud], не закрытый внутри спойлера, — спойлер не склеивается");
console.log(fails ? `\n${fails} FAIL` : "\nALL OK");
process.exit(fails ? 1 : 0);
