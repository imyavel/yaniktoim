/* ya-songs.js — Ф8(c): правка ZML спец-страницы «Песнь Ступеней» прямо на сайте.
 *
 * На songs/index.html у залогиненного editor/admin кнопка «✎ Править»
 * открывает общий оверлей-редактор (ze-core.js). Его «Просмотр» рендерит правку
 * тем же render.js::renderSongsHtml, что и build_songs.mjs (один код + те же
 * данные из /editor/ → байт-в-байт), «Сохранить» → POST /api/save с page:"songs"
 * (Worker коммитит docs/songs/index.zml + docs/songs/index.html — единый адрес).
 * Аналог ya-edit.js.
 *
 * NB: docs/songs/index.zml — единственный источник страницы (ведётся руками/здесь);
 * прежний генератор convert/gen_songs_zml.py удалён 2026-11-27.
 */
(function () {
  "use strict";
  // Динамический import() в классическом скрипте резолвится от URL САМОГО скрипта
  // (ya-songs.js лежит в docs/ → на проде /yaniktoim/ya-songs.js), НЕ от документа.
  // Модули (editor/render.js, ze-core.js) резолвим абсолютно от src этого скрипта —
  // иначе на под-пути «../» из docs/songs/ вылетает из /yaniktoim/ в корень. fetch()
  // ниже остаётся document-relative (верно резолвится от страницы в docs/songs/).
  var SELF = document.currentScript || document.querySelector('script[src*="ya-songs.js"]');
  var SELF_SRC = SELF ? SELF.src : new URL("ya-songs.js", document.baseURI).href;
  var ASSET_VER = "20261205-01";   // бастит кэш динамических модулей (ze-core/render) при правках
  var modUrl = function (p) {
    return new URL(p + (p.indexOf("?") < 0 ? "?v=" + ASSET_VER : ""), SELF_SRC).href;
  };
  var body = document.body;
  if (!body || !body.classList.contains("songs-page-body")) return;
  var btn = document.querySelector(".viewbar .vb-edit");
  if (!btn) return;

  var WORKER = (body.getAttribute("data-worker") || "").replace(/\/+$/, "");
  // Репо для проверки статуса деплоя через публичный GitHub API (см. ya-edit.js).
  var REPO = (function () {
    var owner = location.host.replace(/\.github\.io$/i, "");
    var seg = location.pathname.split("/").filter(Boolean)[0] || "";
    return (owner && seg && /\.github\.io$/i.test(location.host)) ? owner + "/" + seg : "imyavel/yaniktoim";
  })();

  // Постоянного логина нет: кнопка видна всем, вход спрашиваем по клику; сессия
  // эфемерная — стирается по закрытию редактора (dropSession).
  var sess = null;
  btn.hidden = false;
  btn.disabled = false;
  btn.removeAttribute("aria-disabled");
  btn.title = "Редактировать ZML-источник «Песни Ступеней» (нужен вход)";
  btn.addEventListener("click", openEditor);

  function dropSession() {
    sess = null;
    try { localStorage.removeItem("ya_session"); } catch (e) {}
  }

  // ── ленивые зависимости рендера (грузятся 1 раз при первом открытии) ──────────
  var deps = null;
  function loadDeps() {
    if (deps) return Promise.resolve(deps);
    var base = "../editor/";
    return Promise.all([
      import(modUrl("editor/render.js")),
      fetch(base + "data/manifest.json").then(j),
      fetch(base + "data/zohar_index.json").then(j),
      fetch(base + "data/proper-nouns.txt").then(t),
      fetch(base + "data/template_songs.html", { cache: "no-store" }).then(t),
      fetch(base + "data/site.json").then(j),
      fetch("../config/display.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch("../config/structure.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (a) {
      var manifest = a[1], byArt = {};
      manifest.forEach(function (r) { byArt[r.art] = r; });
      // Статьи, созданные на сайте, в manifest нет — заголовок берём из structure.json
      // (зеркало build_songs.mjs), иначе [shir] рисует их битыми ссылками с подписью-id.
      ((a[7] && a[7].articles) || []).forEach(function (s) {
        if (s && s.art && !byArt[s.art] && s.status !== "archived") {
          byArt[s.art] = { art: s.art, section: s.section || "other", title: s.title || "", url: "" };
        }
      });
      deps = {
        renderSongs: a[0].renderSongsHtml, manifest: manifest, byArt: byArt,
        // [spl]: в .zml текст спойлера закодирован — в редакторе открытым, при сохранении обратно
        decodeSpl: a[0].decodeSpoilers || function (z) { return z; },
        encodeSpl: a[0].encodeSpoilers || function (z) { return z; },
        zoharIndex: a[2], properNouns: a[3], template: a[4], siteConfig: a[5], displayConfig: a[6]
      };
      return deps;
    });
    function j(r) { if (!r.ok) throw new Error(r.url + " → " + r.status); return r.json(); }
    function t(r) { if (!r.ok) throw new Error(r.url + " → " + r.status); return r.text(); }
  }

  function renderView(zml) {
    var rec = { art: "songs", section: "", title: "Песнь Ступеней", url: "" };
    return deps.renderSongs({
      zml: zml, rec: rec, manifest: deps.manifest, manifestByArt: deps.byArt,
      zoharIndex: deps.zoharIndex, properNouns: deps.properNouns,
      template: deps.template, artHrefBase: "../art/", siteConfig: deps.siteConfig,
      displayConfig: deps.displayConfig
    });
  }

  // ── открытие: загрузить ZML + зависимости + ze-core, смонтировать редактор ─────
  function openEditor() {
    btn.disabled = true;
    import(modUrl("ze-core.js"))
      .then(function (mod) {
        // Вход по клику; редактор открываем только при успешном входе с правом записи.
        return mod.loginModal({
          worker: WORKER, title: "Правка «Песни Ступеней»",
          message: "Войдите, чтобы редактировать.",
        }).then(function (s) {
          if (!s || !s.token) { btn.disabled = false; return; }
          if (s.role !== "editor" && s.role !== "admin") {
            btn.disabled = false; dropSession();
            alert("У этой учётки нет прав на правку (роль: " + (s.role || "—") + ").");
            return;
          }
          sess = s;
          return fetch("index.zml", { cache: "no-store" })
            .then(function (r) { if (!r.ok) throw new Error("ZML " + r.status); return r.text(); })
            .then(function (zml) { return loadDeps().then(function () { return zml; }); })
            .then(function (zml) {
              mod.mountZmlEditor({
                label: "Правка ZML · Песнь Ступеней",
                initialZml: deps.decodeSpl(ensureViewZml(zml)),
                renderView: renderView,
                save: saveSongs,
                savedPrimaryLabel: "На страницу",
                // после сохранения ждём, пока боевая «Песнь Ступеней» начнёт отдавать
                // свежий html, и сами обновляем страницу — без ручного Ctrl+R.
                deployWait: function (zml, html, saveRes) {
                  return {
                    url: location.origin + location.pathname,
                    match: function (text) { return text === html; },
                    onReady: function () { location.reload(); },
                    // отказоустойчивость: sha правки (статус деплоя) + перезапуск через воркер
                    sha: saveRes && saveRes.sha, repo: REPO,
                    redeployUrl: WORKER + "/api/redeploy",
                    token: sess && sess.token
                  };
                },
                onClosed: function () { btn.disabled = false; dropSession(); }   // логин не сохраняется
              });
            });
        });
      })
      .catch(function (e) {
        btn.disabled = false;
        alert("Не удалось открыть редактор: " + (e.message || e));
      });
  }

  // url-unification: `view:`/forced_views упразднены — у songs один адрес
  // index.html, вид резолвится рантаймом; «old»-варианта нет. Редактор больше НЕ
  // дописывает `view:`. Оставляем лишь нормализацию CRLF→LF (baseline ze-core/textarea).
  function ensureViewZml(zml) {
    return String(zml == null ? "" : zml).replace(/\r\n/g, "\n");
  }

  function saveSongs(zml, html) {
    if (!WORKER) return Promise.reject(new Error("не задан адрес Worker (data-worker)"));
    return fetch(WORKER + "/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + sess.token },
      body: JSON.stringify({ page: "songs", zml: deps.encodeSpl(zml), html: html, branch: "main" })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (!res.ok || !res.d.ok) throw new Error((res.d && res.d.error) || "HTTP-ошибка");
        return res.d;   // { ok, sha } — sha нужен окну ожидания для проверки статуса деплоя
      });
  }
})();
