/* ze-core.js — общий полноэкранный оверлей-редактор ZML (ES-модуль).
 *
 * Один движок UI для двух сценариев:
 *   • Ф8  — правка существующей статьи (docs/ya-edit.js).
 *   • Ф10E — создание новой статьи (docs/ya-struct.js).
 *
 * Оверлей владеет ТОЛЬКО интерфейсом/хореографией: textarea ZML · «Просмотр»
 * (рендер в iframe) · «Сохранить» · «Отмена» · popup. Чем рендерить и куда
 * коммитить — знает вызывающий, передавая колбэки:
 *
 *   mountZmlEditor({
 *     label,             // подпись панели, напр. "Правка ZML · #ART"
 *     initialZml,        // стартовый текст textarea
 *     renderView(zml),   // СИНХРОННО → строка HTML (может бросить — покажем ошибку)
 *     save(zml, html),   // → Promise: resolve = успех, reject(Error) = ошибка
 *     savedMessage,      // опц. текст popup после успешного сохранения
 *     savedPrimaryLabel, // опц. подпись главной кнопки popup (деф. «Готово»)
 *     onSavedPrimary(),  // опц. действие главной кнопки popup; затем закрытие
 *     onClosed()         // опц. колбэк после демонтажа оверлея
 *   })  → объект-контроллер { close() } | null (если уже открыт другой редактор).
 */

let MOUNTED = false;

export function mountZmlEditor(opts) {
  if (MOUNTED || document.getElementById("ze-root")) return null;  // один за раз — существующий оверлей НЕ трогаем (в нём м.б. несохранённое)
  opts = opts || {};
  MOUNTED = true;
  injectStyles();

  // textarea нормализует CRLF→LF при установке value → baseline тоже к LF,
  // иначе CRLF-исходник всегда «грязный» (ложное «несохранённые изменения»).
  // Структурная шапка (opts.frontmatter): «---…---» вынимается из textarea в
  // отдельную плашку (ze-fm) — заголовок/дата/тип/тема/ширина/описание полями,
  // прочее («хвост») сырьём; обложка image/image_v — в панели «Иллюстрация» (на
  // модели). Тогда шапку нельзя «удалить как текст», а без title/date не сохранить.
  // Без opts.frontmatter поведение прежнее (вся шапка живёт в textarea — напр. songs).
  const fmCfg = opts.frontmatter && typeof opts.frontmatter === "object" ? opts.frontmatter : null;
  let fmModel = null;
  // Ссылки на узлы плашки — объявлены ДО инициализации (setupFrontmatterPanel зовётся
  // в init раньше своей строки в теле функции; let ниже = TDZ при присваивании).
  let fmBodyEl = null, fmSumEl = null, fmRestEl = null, fmTitleEl = null;
  const initNorm = (opts.initialZml || "").replace(/\r\n/g, "\n");
  let bodyInit = initNorm;
  if (fmCfg) {
    const sp = splitFrontmatter(initNorm);
    fmModel = parseFmModel(sp.inner == null ? "" : sp.inner);
    bodyInit = sp.body;
  }
  let baseline;                       // «сохранённый ПОЛНЫЙ ZML»; выставим после монтажа
  const baselineGet = () => baseline;
  // Полный ZML = сериализованная шапка-модель + тело textarea (или просто textarea
  // без плашки). Единая точка сборки для превью/сохранения/«грязно?»/checkIdentity.
  function curZml() { return fmModel ? serializeFm(fmModel) + ta.value : ta.value; }
  // Ф8(b): иллюстрация. imgOpt={artId} включает блок «Иллюстрация»; pendingImage —
  // выбранный, но ещё не сохранённый файл {name, mime, b64}. Источник истины «какая
  // картинка» — строка `image:` во frontmatter textarea (её и правят кнопки блока);
  // байты уходят в save() только при загрузке/замене (удаление = отвязка строки).
  const imgOpt = opts.image && typeof opts.image === "object" ? opts.image : null;
  let pendingImage = null;
  // Ф8(b2): картинки В ТЕКСТЕ (тег [img]). Источник истины «какие картинки и где» —
  // сами теги [img src=…] в textarea (их вставляют/удаляют кнопки панели и руки
  // оператора). pendingInline — выбранные, но ещё не сохранённые байты по имени файла
  // {name→{name,mime,b64}}; уходят в save() одним коммитом. Удаление = снять тег из
  // текста (файл в репозитории остаётся — «рукописи не горят»).
  const pendingInline = new Map();
  // Аудио в тексте (блок [aud], «+ Аудио…»: авторское прочтение, в т.ч. под спойлером).
  // pendingAudio — выбранные, но не сохранённые записи {name→{name,mime,b64,json,url}};
  // в save() уходят те, на которые ещё ссылается текст (extras.audios). url — blob: для «Просмотра».
  const pendingAudio = new Map();

  // Просмотр сворачивает плашку «Шапка статьи»; флаг помнит, была ли она раскрыта до
  // «Просмотр», чтобы вернуть ровно прежнее состояние при выходе из просмотра.
  let fmReopenAfterPreview = false;

  const ui = document.createElement("div");
  ui.id = "ze-root";
  ui.innerHTML =
    '<div class="ze-bar">' +
      (fmCfg
        ? '<button type="button" class="ze-fm-toggle" data-act="fmtoggle">' +
            (fmCfg.mode === "new" ? "▾" : "▸") + " Шапка статьи</button>" +
          '<span class="ze-fm-sum"></span>'
        : '<span class="ze-title">' + esc(opts.label || "Редактор ZML") + '</span>') +
      '<span class="ze-spacer"></span>' +
      '<button type="button" class="ze-btn" data-act="preview">Просмотр</button>' +
      '<button type="button" class="ze-btn ze-hidden" data-act="back">← Редактировать</button>' +
      '<button type="button" class="ze-btn ze-primary" data-act="save">Сохранить</button>' +
      '<button type="button" class="ze-btn" data-act="cancel">Отмена</button>' +
    '</div>' +
    '<div class="ze-body">' +
      '<textarea class="ze-text" spellcheck="false" wrap="soft"></textarea>' +
      '<iframe class="ze-prev ze-hidden" title="Просмотр"></iframe>' +
    '</div>' +
    '<div class="ze-status" aria-live="polite"></div>';
  document.body.appendChild(ui);
  document.documentElement.classList.add("ze-lock");

  const ta = ui.querySelector(".ze-text");
  const iframe = ui.querySelector(".ze-prev");
  ta.value = bodyInit;
  // Открываем В НАЧАЛЕ документа: каретку в 0 и скролл вверх (иначе браузер
  // оставляет textarea прокрученным к концу после установки value).
  try { ta.setSelectionRange(0, 0); } catch (e) {}
  ta.focus();
  ta.scrollTop = 0;
  if (fmCfg) setupFrontmatterPanel(fmCfg);   // плашку — раньше, чтобы панель картинок легла внутрь неё
  if (imgOpt) setupImageBar();
  baseline = curZml();                // на старте «сохранённое» = текущее

  ui.addEventListener("click", function (ev) {
    const b = ev.target.closest("[data-act]"); if (!b) return;
    const act = b.getAttribute("data-act");
    if (act === "preview") showPreview();
    else if (act === "back") showEditor();
    else if (act === "save") doSave();
    else if (act === "cancel") doCancel();
    else if (act === "fmtoggle") toggleFmBody();
    else if (act === "fmmore") {            // «Дополнительно» (сырой хвост шапки)
      const hidden = fmRestEl.classList.toggle("ze-hidden");
      b.textContent = (hidden ? "▸" : "▾") + " Дополнительно";
      if (!hidden) autoGrowRest();
    }
  });
  document.addEventListener("keydown", escClose);

  function showPreview() {
    guardThen(doShowPreview);
  }
  function doShowPreview() {
    let html;
    try { html = opts.renderView(curZml()); }
    catch (e) { status("Ошибка рендера: " + (e.message || e), true); return; }
    html = swapPreviewImage(html); // невыложённую картинку показываем как data:-URL
    html = swapPreviewAudio(html); // невыложенную запись — как blob:-URL (и внутри спойлеров)
    html = injectPreviewBase(html, opts.previewBase); // см. ниже: база для ../themes/../img/…
    html = injectPreviewNav(html); // якоря #… скроллят ВНУТРИ превью, не уводят на боевой файл
    html = injectPreviewChrome(html); // в превью кнопка «Править» неактивна (мы уже в правке)
    // Просмотр: убрать плашку «Шапка статьи», запомнив, была ли она раскрыта (вернём при выходе).
    if (fmBodyEl) {
      fmReopenAfterPreview = !fmBodyEl.classList.contains("ze-hidden");
      if (fmReopenAfterPreview) { fmBodyEl.classList.add("ze-hidden"); setFmToggleArrow(false); }
    }
    iframe.srcdoc = html;          // srcdoc → относительные ../themes, ../img от родителя
    iframe.classList.remove("ze-hidden");
    ta.classList.add("ze-hidden");
    toggle("preview", false); toggle("back", true);
    const splHint = splRawHint(curZml());   // [spl], оставшийся сырым, — сказать почему
    status(splHint, !!splHint);
  }
  function showEditor() {
    iframe.classList.add("ze-hidden"); ta.classList.remove("ze-hidden");
    toggle("preview", true); toggle("back", false);
    if (fmReopenAfterPreview) { openFmBody(); fmReopenAfterPreview = false; }  // вернуть шапку, если была раскрыта до просмотра
    ta.focus();
  }

  // Заморозка индикативных полей (напр. `date` у сохранённой статьи): opts.checkIdentity
  // сверяет текущий ZML с baseline (тем, что на диске). Если поле менять нельзя — вернёт
  // {message, fix}; тогда показываем модалку-предупреждение, а по OK редактор сам
  // возвращает прежнее значение (fix) и действие продолжается. Нет хука / поле не тронуто
  // → сразу proceed. Новые статьи до первого сохранения правят date свободно.
  function guardThen(proceed) {
    if (typeof opts.checkIdentity !== "function") return proceed();
    let res;
    try { res = opts.checkIdentity(curZml(), baselineGet()); }
    catch (e) { return status("Проверка полей не пройдена: " + (e.message || e), true); }
    if (!res) return proceed();
    // Каретку/прокрутку запоминаем ДО переустановки value: ta.value=… сбрасывает курсор
    // в конец. Дата той же длины (ISO 10 симв.) → смещения после неё не плывут, каретка
    // садится на прежнее место. (При структурной шапке дата read-only — этот путь спит.)
    const ss = ta.selectionStart, se = ta.selectionEnd, top = ta.scrollTop;
    noticeModal(res.message, function () {
      try {
        const fixed = res.fix && res.fix(curZml());
        if (typeof fixed === "string") applyFull(fixed);
      } catch (e) { /* fix упал — оставляем как есть */ }
      // По OK НЕ продолжаем действие (не уходим в просмотр/сохранение): вернули прежнее
      // значение и остаёмся на странице правки, с прежней кареткой и прокруткой.
      showEditor();
      const len = ta.value.length;
      try { ta.setSelectionRange(Math.min(ss, len), Math.min(se, len)); } catch (e) {}
      ta.scrollTop = top;
    });
  }

  function doSave() {
    // Структурная шапка: не сохраняем без заголовка/даты (у новой статьи — и без
    // настоящего названия). Раскрываем плашку и подсвечиваем поле.
    if (fmModel) {
      const v = validateFm();
      if (v) { openFmBody(); status(v.message, true); if (v.focus) v.focus(); return; }
    }
    // Предобработка перед сохранением (opts.preprocess): например, авто-разметка
    // [faw] по слогам (вставка «|») и проставление editor:. Результат раскладываем
    // обратно в плашку+тело — оператор видит, что именно сохранится, и может поправить.
    let full = curZml();
    if (typeof opts.preprocess === "function") {
      try { full = opts.preprocess(full); }
      catch (e) { status("Не сохраняю — ошибка предобработки: " + (e.message || e), true); return; }
      if (typeof full !== "string") full = curZml();
      applyFull(full);
    }
    // Мягкое предупреждение перед сохранением (opts.preSaveWarn): возвращает текст —
    // показываем подтверждение, «Да» продолжает сохранение, «Нет» оставляет в правке
    // (напр. голые музыкальные ссылки, не оформленные в тег [mus]). Нет хука / пусто →
    // сохраняем как обычно. Скан — по тексту ПОСЛЕ предобработки (что реально уйдёт).
    if (typeof opts.preSaveWarn === "function") {
      var warnMsg = null;
      try { warnMsg = opts.preSaveWarn(curZml()); } catch (e) { warnMsg = null; }
      if (warnMsg) { confirmModal(warnMsg, function () { guardThen(doSaveCommit); }); return; }
    }
    guardThen(doSaveCommit);
  }
  function doSaveCommit() {
    const src = curZml();   // полный ZML: шапка-плашка + тело (после авто-починок выше)
    let html;
    try { html = opts.renderView(src); }
    catch (e) { status("Не сохраняю — ошибка рендера: " + (e.message || e), true); return; }
    if (typeof opts.save !== "function") { status("Сохранение не настроено.", true); return; }
    const zml = src;
    status("Сохранение…");
    setBusy(true);
    Promise.resolve()
      .then(function () {
        return opts.save(zml, html, {
          image: pendingImage ? { name: pendingImage.name, content: pendingImage.b64 } : null,
          images: pendingInline.size
            ? Array.from(pendingInline.values()).map(function (p) { return { name: p.name, content: p.b64 }; })
            : null,
          audios: audiosForSave(zml),   // [aud]: docs/audio/<имя> + волна .json
        });
      })
      .then(function (saveRes) {
        setBusy(false);
        baseline = zml;            // сохранено → нет «несохранённых правок»
        pendingImage = null;       // обложка закоммичена
        pendingInline.clear();     // картинки в тексте закоммичены
        pendingAudio.clear();      // записи закоммичены
        // Деплой GitHub Pages идёт 30–90 с после коммита. Если вызывающий описал, что и
        // где проверять (opts.deployWait → {url, match?, onReady?}), показываем модалку-
        // ожидание со счётчиком секунд и кнопкой «ОК»: раз в пару секунд тянем целевой URL
        // и сравниваем с тем, что закоммитили; правка доехала → закрываем редактор и
        // обновляем страницу сами. «ОК» — перестать ждать (правка уже в репо, увидится по Ctrl+R).
        // saveRes — ответ воркера ({ ok, sha }); прокидываем в deployWait, чтобы окно
        // ожидания знало sha коммита (проверка статуса деплоя) и мог перезапустить деплой.
        var dw = typeof opts.deployWait === "function" ? opts.deployWait(zml, html, saveRes) : null;
        if (dw && dw.url) {
          // По умолчанию закрываем редактор и ждём на уже видимой странице (правка
          // СУЩЕСТВУЮЩЕЙ статьи — как сейчас). Если dw.keepEditorOpen (создание НОВОЙ
          // статьи) — окно ожидания висит прямо в редакторе, по готовности уходим на
          // созданную страницу; «Пропустить» тогда закрывает редактор.
          var keep = !!dw.keepEditorOpen;
          if (!keep) close();
          waitForDeploy({
            url: dw.url,
            match: typeof dw.match === "function" ? dw.match : function (text) { return text === html; },
            onReady: function () {
              if (keep) close();
              (typeof dw.onReady === "function" ? dw.onReady : function () { location.reload(); })();
            },
            onDismiss: function () {
              if (keep) close();
              if (typeof dw.onDismiss === "function") dw.onDismiss();
            },
            // отказоустойчивость деплоя: распознать провал и перезапустить (см. waitForDeploy)
            sha: dw.sha, repo: dw.repo, redeployUrl: dw.redeployUrl, token: dw.token,
            maxRetries: dw.maxRetries, attemptMs: dw.attemptMs
          });
          return;
        }
        // Фолбэк (deployWait не задан): прежнее поведение — коротко подтвердить и закрыть.
        status("Сохранено ✓ — обновление сайта 30–90 с, затем Ctrl+R.");
        if (typeof opts.onSavedPrimary === "function") opts.onSavedPrimary();
        setTimeout(close, 900);
      })
      .catch(function (e) { setBusy(false); status("Сохранение не удалось: " + (e.message || e), true); });
  }

  function isDirty() { return curZml() !== baselineGet() || !!pendingImage || pendingInline.size > 0 || pendingAudio.size > 0; }
  // Записи к выкладке: выбранные и всё ещё упомянутые в тексте ([aud]-строки).
  function audiosForSave(src) {
    const used = scanAudNames(src), out = [];
    pendingAudio.forEach(function (p) { if (used.indexOf(p.name) >= 0) out.push({ name: p.name, content: p.b64, json: p.json }); });
    return out.length ? out : null;
  }
  function audioUrl(p) {
    if (!p.url) { try { p.url = URL.createObjectURL(new Blob([b64ToBytes(p.b64)], { type: p.mime })); } catch (e) { p.url = ""; } }
    return p.url;
  }
  // Невыложенные записи рендер выдаёт как data-src="../audio/<name>" — в превью подменяем на blob:-URL,
  // в т.ч. внутри спойлеров (их HTML лежит в data-spl base64 UTF-8 — раскрываем, правим, кодируем).
  function swapPreviewAudio(html) {
    if (!pendingAudio.size) return html;
    function swap(h) {
      pendingAudio.forEach(function (p) {
        const u = audioUrl(p); if (!u) return;
        h = h.split('data-src="../audio/' + p.name + '"').join('data-src="' + u + '"')
          .split('src="../audio/' + p.name + '"').join('src="' + u + '"');
      });
      return h;
    }
    return swap(html).replace(/data-spl="([A-Za-z0-9+\/=]*)"/g, function (m, b) {
      try {
        const d = b64DecodeUtf8(b), d2 = swap(d);
        return d2 === d ? m : 'data-spl="' + b64EncodeUtf8(d2) + '"';
      } catch (e) { return m; }
    });
  }
  function doCancel() {
    if (isDirty()) { confirmModal("Отменить несохранённые изменения?", close); return; }
    close();
  }
  function escClose(ev) {
    if (ev.key === "Escape" && ui.parentNode && !isDirty()) close();
  }

  function close() {
    document.removeEventListener("keydown", escClose);
    document.documentElement.classList.remove("ze-lock");
    if (ui.parentNode) ui.parentNode.removeChild(ui);
    MOUNTED = false;
    if (typeof opts.onClosed === "function") opts.onClosed();
  }

  // DOM-модалка подтверждения (нативный confirm блокирует рендерер iframe).
  function confirmModal(msg, onYes) {
    const m = document.createElement("div");
    m.id = "ze-pop";
    m.innerHTML = '<div class="ze-pop-card"><p>' + esc(msg) + '</p>' +
      '<div class="ze-pop-row">' +
        '<button type="button" class="ze-btn" data-c="no">Нет</button>' +
        '<button type="button" class="ze-btn ze-primary" data-c="yes">Да</button>' +
      '</div></div>';
    document.body.appendChild(m);
    m.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-c]"); if (!b) return;
      const yes = b.getAttribute("data-c") === "yes";
      m.parentNode.removeChild(m);
      if (yes) onYes();
    });
  }

  // Однокнопочная модалка-уведомление (OK). Мягкое предупреждение: показать, дождаться
  // OK, затем продолжить (onOk).
  function noticeModal(msg, onOk) {
    const m = document.createElement("div");
    m.id = "ze-pop";
    m.innerHTML = '<div class="ze-pop-card"><p>' + esc(msg) + '</p>' +
      '<div class="ze-pop-row">' +
        '<button type="button" class="ze-btn ze-primary" data-c="ok">OK</button>' +
      '</div></div>';
    document.body.appendChild(m);
    m.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-c]"); if (!b) return;
      m.parentNode.removeChild(m);
      if (typeof onOk === "function") onOk();
    });
  }

  function toggle(act, show) {
    const b = ui.querySelector('[data-act="' + act + '"]');
    if (b) b.classList.toggle("ze-hidden", !show);
  }
  function setBusy(on) { ui.querySelectorAll(".ze-btn").forEach(function (b) { b.disabled = on; }); }
  function status(msg, err) {
    const s = ui.querySelector(".ze-status");
    s.textContent = msg || "";
    s.classList.toggle("ze-err", !!err);
  }

  // ── Ф8(b) панели картинок: «Обложка» (frontmatter image:) + «В тексте» ([img]) ──
  // Монтируются только при opts.image (даёт artId). Обе делят чтение/валидацию файла
  // (readPicked) и подмену в превью (swapPreviewImage).
  function setupImageBar() {
    // (1) Обложка — строка image: во frontmatter (картинка вверху статьи).
    const bar = document.createElement("div");
    bar.className = "ze-imgbar";
    bar.innerHTML =
      '<span class="ze-imglabel">Обложка:</span>' +
      '<span class="ze-imgname"></span>' +
      '<button type="button" class="ze-btn ze-imgpick">Загрузить…</button>' +
      '<button type="button" class="ze-btn ze-imgdel ze-hidden">Удалить</button>' +
      '<input type="file" class="ze-imgfile ze-hidden" accept="image/jpeg,image/png,image/gif,image/webp">' +
      '<span class="ze-imgsep" aria-hidden="true"></span>' +
      '<span class="ze-imglabel">В тексте:</span>' +
      '<span class="ze-inslist"></span>' +
      '<button type="button" class="ze-btn ze-insadd">+ Картинка…</button>' +
      '<input type="file" class="ze-insfile ze-hidden" accept="image/jpeg,image/png,image/gif,image/webp">' +
      // (3) Обложки спойлеров — [spl="имя"]…[/spl]: файл кладётся в docs/img/ тем же коммитом.
      '<span class="ze-imgsep" aria-hidden="true"></span>' +
      '<span class="ze-imglabel">Спойлеры:</span>' +
      '<span class="ze-spllist"></span>' +
      '<button type="button" class="ze-btn ze-spladd" title="Выделенный текст (или место курсора) → спойлер с картинкой-обложкой. Курсор внутри [spl]…[/spl] — обложка этому спойлеру">+ Спойлер с картинкой…</button>' +
      '<input type="file" class="ze-splfile ze-hidden" accept="image/jpeg,image/png,image/gif,image/webp">' +
      // (4) Аудио — блок [aud] (плашка-плеер): файл в docs/audio/ (+ волна .json) при «Сохранить».
      '<span class="ze-imgsep" aria-hidden="true"></span>' +
      '<span class="ze-imglabel">Аудио:</span>' +
      '<span class="ze-audlist"></span>' +
      '<button type="button" class="ze-btn ze-audadd" title="Запись ogg/mp3/m4a/opus/wav (до 10 МБ) → блок [aud] в месте курсора. Курсор внутри [spl]…[/spl] — запись под спойлер (авторское прочтение); внутри [aud] — ещё одна запись в этот плейлист">+ Аудио…</button>' +
      '<input type="file" class="ze-audfile ze-hidden" accept="audio/*,.ogg,.oga,.opus,.mp3,.m4a,.wav">';
    // Со структурной плашкой панель картинок прячется ВНУТРЬ неё (перед «Дополнительно»);
    // без плашки (старый путь) — отдельной строкой сразу под верхней панелью.
    const fmPanel = ui.querySelector(".ze-fm");
    const moreEl = fmPanel && fmPanel.querySelector(".ze-fm-more");
    if (fmPanel && moreEl) fmPanel.insertBefore(bar, moreEl);
    else if (fmPanel) fmPanel.appendChild(bar);
    else ui.querySelector(".ze-bar").insertAdjacentElement("afterend", bar);
    const nameEl = bar.querySelector(".ze-imgname");
    const pickBtn = bar.querySelector(".ze-imgpick");
    const delBtn = bar.querySelector(".ze-imgdel");
    const fileInp = bar.querySelector(".ze-imgfile");
    const listEl = bar.querySelector(".ze-inslist");
    const insFile = bar.querySelector(".ze-insfile");
    const addBtn = bar.querySelector(".ze-insadd");
    const splListEl = bar.querySelector(".ze-spllist");
    const splFile = bar.querySelector(".ze-splfile");
    const splAddBtn = bar.querySelector(".ze-spladd");
    const audListEl = bar.querySelector(".ze-audlist");
    const audFile = bar.querySelector(".ze-audfile");
    const audAddBtn = bar.querySelector(".ze-audadd");

    // Миниатюра: выбранные, но не сохранённые байты — data:-URL; иначе файл из docs/img/
    // (база — previewBase, т.е. каталог art/, либо адрес текущей страницы статьи).
    function thumbSrc(name) {
      const p = (pendingImage && pendingImage.name === name) ? pendingImage : pendingInline.get(name);
      if (p) return "data:" + p.mime + ";base64," + p.b64;
      try { return new URL("../img/" + name, opts.previewBase || location.href).href; } catch (e) { return ""; }
    }
    function thumbHtml(name) {
      const src = thumbSrc(name);
      return src ? '<img class="ze-thumb" alt="" src="' + esc(src) + '" onerror="this.remove()">' : "";
    }

    function refresh() {
      // Обложка — поле image: модели-шапки (при структурной плашке) либо строка
      // image: во frontmatter textarea (старый путь, без плашки).
      const cur = fmModel ? (fmModel.image || "") : getFmImage(ta.value);
      nameEl.innerHTML = cur ? (thumbHtml(cur) + esc(cur + (pendingImage ? "  (новая — не сохранена)" : ""))) : "— нет —";
      delBtn.classList.toggle("ze-hidden", !cur);
      pickBtn.textContent = cur ? "Заменить…" : "Загрузить…";
    }
    refresh();

    pickBtn.addEventListener("click", function () { fileInp.click(); });
    fileInp.addEventListener("change", function () {
      const f = fileInp.files && fileInp.files[0];
      fileInp.value = "";                 // позволить повторно выбрать тот же файл
      readPicked(f, function (ext, mime, b64) {
        const name = (imgOpt.artId || "image") + "." + ext;
        pendingImage = { name: name, mime: mime, b64: b64 };
        // image: (имя файла, всегда <art>.<ext>) + image_v: (хэш байтов). Имя при замене не
        // меняется → без версии HTML не менялся бы и браузер отдавал бы старый кэш; image_v
        // двигает ?v= у обложки в рендере, так что замена реально видна и детектится деплоем.
        if (fmModel) { fmModel.image = name; fmModel.image_v = hashB64(b64); }
        else ta.value = setFmImageVer(setFmImage(ta.value, name), hashB64(b64));
        refresh();
        status("Обложка выбрана: " + name + ". «Просмотр» покажет её, «Сохранить» — выложит.");
      });
    });
    delBtn.addEventListener("click", function () {
      if (fmModel) { fmModel.image = ""; fmModel.image_v = ""; }   // снять и image:, и image_v:
      else ta.value = removeFmImageVer(removeFmImage(ta.value));
      pendingImage = null;
      refresh();
      status("Обложка отвязана (файл в репозитории остаётся — «рукописи не горят»).");
    });

    // Картинки в тексте — теги [img src=…] (вторая группа той же панели). «+ Картинка…»
    // вставляет тег на месте каретки; у каждой картинки «Заменить…» (новые байты) и
    // «Удалить» (снять тег). Имена файлов — <artId>_N.<ext>, нумеруются автоматически.
    let pickMode = { mode: "add" };   // режим следующего выбора: add | replace(name)

    function refreshInline() {
      const tags = scanImgTags(ta.value);
      if (!tags.length) { listEl.innerHTML = '<span class="ze-insempty">— нет —</span>'; return; }
      listEl.innerHTML = tags.map(function (t) {
        const isNew = pendingInline.has(t.name);
        return '<span class="ze-inschip">' + thumbHtml(t.name) + '<code>' + esc(t.name) + '</code>' +
          (isNew ? '<span class="ze-insnew" title="новая — не сохранена">●</span>' : "") +
          '<button type="button" class="ze-link" data-ins="replace" data-name="' + esc(t.name) + '">Заменить…</button>' +
          '<button type="button" class="ze-link" data-ins="del" data-name="' + esc(t.name) + '">Удалить</button>' +
          '</span>';
      }).join("");
    }
    // Обложки спойлеров: по одной фишке на имя файла (несколько [spl] могут делить картинку).
    function refreshSpl() {
      const names = scanSplCovers(ta.value);
      if (!names.length) { splListEl.innerHTML = '<span class="ze-insempty">— нет —</span>'; return; }
      splListEl.innerHTML = names.map(function (n) {
        const isNew = pendingInline.has(n);
        return '<span class="ze-inschip">' + thumbHtml(n) + '<code>' + esc(n) + '</code>' +
          (isNew ? '<span class="ze-insnew" title="новая — не сохранена">●</span>' : "") +
          '<button type="button" class="ze-link" data-spl="replace" data-name="' + esc(n) + '">Заменить…</button>' +
          '<button type="button" class="ze-link" data-spl="del" data-name="' + esc(n) + '" title="Убрать картинку (спойлер останется с обычной обложкой)">Снять</button>' +
          '</span>';
      }).join("");
    }
    // Записи [aud]: по фишке на файл, упомянутый в блоках [aud] текста.
    function refreshAud() {
      const names = scanAudNames(ta.value);
      if (!names.length) { audListEl.innerHTML = '<span class="ze-insempty">— нет —</span>'; return; }
      audListEl.innerHTML = names.map(function (n) {
        const p = pendingAudio.get(n);
        return '<span class="ze-inschip">♪ <code>' + esc(n) + '</code>' +
          (p ? '<span class="ze-insnew" title="новая — не сохранена">●</span>' : "") +
          '<button type="button" class="ze-link" data-aud="replace" data-name="' + esc(n) + '">Заменить…</button>' +
          '</span>';
      }).join("");
    }
    refreshInline();
    refreshSpl();
    refreshAud();
    ta.addEventListener("input", function () { refreshInline(); refreshSpl(); refreshAud(); });  // ручная правка тегов → списки освежаются

    // Картинка в тексте имеет смысл только при наличии основной (обложки): сперва
    // обложка, потом дополнительные. Нет обложки (и не выбрана новая) → не открываем
    // выбор файла, показываем уведомление. Замена/удаление уже вставленных — не трогаем.
    function hasCover() { return !!(fmModel ? (fmModel.image || "") : getFmImage(ta.value)); }
    addBtn.addEventListener("click", function () {
      if (!hasCover()) { noticeModal("Сначала добавьте основную картинку (обложку)."); return; }
      pickMode = { mode: "add" }; insFile.click();
    });
    bar.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-ins]"); if (!b) return;
      const name = b.getAttribute("data-name");
      if (b.getAttribute("data-ins") === "del") {
        ta.value = removeImgTag(ta.value, name);
        pendingInline.delete(name);
        refreshInline();
        status("Картинка «" + name + "» снята из текста (файл в репозитории остаётся).");
      } else {
        pickMode = { mode: "replace", name: name }; insFile.click();
      }
    });
    insFile.addEventListener("change", function () {
      const f = insFile.files && insFile.files[0];
      insFile.value = "";
      const mode = pickMode;
      readPicked(f, function (ext, mime, b64) {
        if (mode.mode === "replace") {
          const newName = String(mode.name).replace(/\.[^.]+$/, "") + "." + ext;
          ta.value = setImgSrc(ta.value, mode.name, newName);   // обновить src, если сменилось расширение
          if (newName !== mode.name) pendingInline.delete(mode.name);
          pendingInline.set(newName, { name: newName, mime: mime, b64: b64 });
          refreshInline();
          status("Картинка «" + newName + "» заменена. «Просмотр» покажет её, «Сохранить» — выложит.");
        } else {
          const newName = nextInlineName(ta.value, imgOpt.artId || "img", ext, Array.from(pendingInline.keys()));
          const ins = insertImgTag(ta.value, ta.selectionStart, newName);
          ta.value = ins.text;
          try { ta.setSelectionRange(ins.caret, ins.caret); } catch (e) {}
          pendingInline.set(newName, { name: newName, mime: mime, b64: b64 });
          refreshInline();
          status("Картинка «" + newName + "» вставлена в текст. Допишите alt/подпись (cap=) при желании.");
        }
      });
    });

    // Спойлер с картинкой: «+ Спойлер с картинкой…» (новый [spl="…"] вокруг выделения либо
    // обложка спойлеру под курсором), «Заменить…» (новые байты), «Снять» ([spl="…"] → [spl]).
    let splMode = { mode: "add" };
    let splSel = { start: 0, end: 0 };
    splAddBtn.addEventListener("click", function () {
      const v = ta.value;
      let s = ta.selectionStart, e = ta.selectionEnd;
      if (!findSpoilerAt(v, s, e)) {
        // переносы по краям выделения (тройной клик, выделение строк мышью) — не в спойлер
        while (e > s && v[e - 1] === "\n") e--;
        while (s < e && v[s] === "\n") s++;
        if (s < e && !v.slice(s, e).trim()) { noticeModal("Выделены только пробелы и пустые строки — выделите текст спойлера."); return; }
        const why = splWrapProblem(v, s, e);
        if (why) { noticeModal(why); return; }
      }
      splSel = { start: s, end: e };     // выбор файла уводит фокус — запоминаем выделение
      splMode = { mode: "add" }; splFile.click();
    });
    splListEl.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-spl]"); if (!b) return;
      const name = b.getAttribute("data-name");
      if (b.getAttribute("data-spl") === "del") {
        ta.value = setSplCover(ta.value, name, "");
        pendingInline.delete(name);
        refreshSpl();
        status("Картинка «" + name + "» снята со спойлера (файл в репозитории остаётся).");
      } else {
        splMode = { mode: "replace", name: name }; splFile.click();
      }
    });
    splFile.addEventListener("change", function () {
      const f = splFile.files && splFile.files[0];
      splFile.value = "";
      const mode = splMode;
      readPicked(f, function (ext, mime, b64) {
        const artId = imgOpt.artId || "img";
        if (mode.mode === "replace") {
          // своё имя (<art>_N) — меняем только расширение; чужое/ручное — новое имя,
          // чтобы не перезаписать общий файл docs/img/ другой статьи
          const own = new RegExp("^" + escapeReLite(artId) + "_\\d+\\.", "i").test(mode.name);
          const newName = own ? String(mode.name).replace(/\.[^.]+$/, "") + "." + ext
            : nextInlineName(ta.value, artId, ext, Array.from(pendingInline.keys()));
          ta.value = setSplCover(ta.value, mode.name, newName);
          if (newName !== mode.name) pendingInline.delete(mode.name);
          pendingInline.set(newName, { name: newName, mime: mime, b64: b64 });
          refreshSpl();
          status("Картинка спойлера «" + newName + "» выбрана. «Просмотр» покажет её, «Сохранить» — выложит.");
        } else {
          const newName = nextInlineName(ta.value, artId, ext, Array.from(pendingInline.keys()));
          const r = insertSpoiler(ta.value, splSel.start, splSel.end, newName);
          ta.value = r.text;
          try { ta.focus(); ta.setSelectionRange(r.selStart, r.selEnd); } catch (e) {}
          pendingInline.set(newName, { name: newName, mime: mime, b64: b64 });
          refreshSpl();
          status(r.wrapped
            ? "Спойлер с картинкой «" + newName + "» готов. «Просмотр» покажет его, «Сохранить» — выложит."
            : "Вставлен спойлер с картинкой «" + newName + "» — впишите скрытый текст вместо выделенного.");
        }
      });
    });

    // Аудио: «+ Аудио…» — запись в блок [aud] у курсора (под спойлером — авторское прочтение);
    // «Заменить…» — новые байты той же записи (своё имя <art>_N — то же N, расширение по файлу).
    let audMode = { mode: "add" }, audPos = 0;
    audAddBtn.addEventListener("click", function () {
      audPos = ta.selectionStart;        // выбор файла уводит фокус — запоминаем место
      audMode = { mode: "add" }; audFile.click();
    });
    audListEl.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-aud]"); if (!b) return;
      audMode = { mode: "replace", name: b.getAttribute("data-name") }; audFile.click();
    });
    audFile.addEventListener("change", function () {
      const f = audFile.files && audFile.files[0];
      audFile.value = "";
      const mode = audMode;
      const artId = imgOpt.artId || "aud";
      readAudio(f, function (a) {
        const own = mode.mode === "replace" &&
          new RegExp("^" + escapeReLite(artId) + "_\\d+\\.", "i").test(mode.name);
        const named = own ? Promise.resolve(String(mode.name).replace(/\.[^.]+$/, "") + "." + a.ext)
          : nextAudName(ta.value, artId, a.ext, Array.from(pendingAudio.keys()), opts.previewBase);
        named.then(function (name) {
          const prev = pendingAudio.get(name);
          if (prev && prev.url) { try { URL.revokeObjectURL(prev.url); } catch (e) {} }
          const dur = a.dur ? audMmss(a.dur) : "";
          pendingAudio.set(name, { name: name, mime: a.mime, b64: a.b64,
            json: a.peaks ? JSON.stringify({ v: 1, dur: Math.round(a.dur * 100) / 100, peaks: a.peaks }) + "\n" : "" });
          if (mode.mode === "replace") {
            if (name !== mode.name) pendingAudio.delete(mode.name);
            ta.value = setAudFile(ta.value, mode.name, name, dur);
          } else {
            const r = insertAudLine(ta.value, audPos, name + (dur ? " | " + dur : "") + " | Авторское прочтение");
            ta.value = r.text;
            try { ta.focus(); ta.setSelectionRange(r.selStart, r.selEnd); } catch (e) {}
          }
          refreshAud();
          status("Запись «" + name + "»" + (dur ? " (" + dur + ")" : "") + " готова. «Просмотр» — послушать, «Сохранить» — выложит" +
            (a.peaks ? "" : " (волну посчитать не удалось — плашка будет с ровными столбиками)") + ".");
        }).catch(function (e) { status("Не удалось подобрать имя файла: " + (e.message || e), true); });
      });
    });
  }

  // Прочитать выбранный файл-картинку: валидация формата/размера → cb(ext, mime, b64).
  function readPicked(f, cb) {
    if (!f) return;
    const ext = pickExt(f);
    if (!ext) { status("Формат не поддержан (нужно jpg/png/gif/webp).", true); return; }
    if (f.size > 8 * 1024 * 1024) { status("Файл больше 8 МБ — слишком крупно для коммита.", true); return; }
    const reader = new FileReader();
    reader.onerror = function () { status("Не удалось прочитать файл.", true); };
    reader.onload = function () {
      const res = String(reader.result || "");
      const b64 = res.slice(res.indexOf(",") + 1);
      if (!b64) { status("Пустой файл.", true); return; }
      cb(ext, mimeOf(ext), b64);
    };
    reader.readAsDataURL(f);
  }

  // Прочитать выбранную запись: формат/размер → байты (base64) + длительность и «волна»
  // (decodeAudioData; не вышло — без волны) → cb({ext, mime, b64, dur, peaks}).
  function readAudio(f, cb) {
    if (!f) return;
    const ext = audExt(f);
    if (!ext) { status("Формат записи не поддержан (нужно ogg/opus/mp3/m4a/wav).", true); return; }
    if (f.size > AUD_MAX_BYTES) {
      status("Запись больше 10 МБ — сайт такую не примет. Сожмите её в ogg/opus или mp3 (моно, 64–96 кбит/с).", true);
      return;
    }
    status("Читаю запись…");
    f.arrayBuffer().then(function (buf) {
      const b64 = bytesToB64(new Uint8Array(buf));
      return audioWave(buf.slice(0)).catch(function () { return null; }).then(function (w) {
        cb({ ext: ext, mime: AUD_MIME[ext], b64: b64, dur: w ? w.dur : 0, peaks: w ? w.peaks : null });
      });
    }).catch(function () { status("Не удалось прочитать запись.", true); });
  }

  // невыложённые картинки (обложка + [img] в тексте + обложки [spl]) рендер выдаёт как
  // src="../img/<name>" / url('../img/<name>') (файла ещё нет) → в превью подменяем на data:-URL.
  function swapPreviewImage(html) {
    const pend = [];
    if (pendingImage) pend.push(pendingImage);
    pendingInline.forEach(function (p) { pend.push(p); });
    for (const p of pend) {
      // src обложки может нести кэш-версию (?v=…) — матчим её опционально; кавычки " или '
      const rx = new RegExp('(["\'])\\.\\./img/' + p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '(?:\\?[^"\']*)?\\1', "g");
      html = html.replace(rx, function (m, q) { return q + "data:" + p.mime + ";base64," + p.b64 + q; });
    }
    return html;
  }

  // ── Структурная шапка-плашка (ze-fm) ────────────────────────────────────────
  // Заголовок/дата/тип/тема/ширина/описание — отдельными полями; «хвост» (editor,
  // caps, dropcap, allow_faw, notes_title, audio, zml, неизвестное) — сырьём в
  // свёрнутом «Дополнительно». Источник истины — fmModel; плашка лишь его отражает
  // и правит. Обложка (image) живёт в панели «Иллюстрация» (на той же модели).
  function setupFrontmatterPanel(cfg) {
    const isNew = cfg.mode === "new";
    function optsHtml(list, cur, emptyLabel, labelOf) {
      labelOf = labelOf || function (v) { return v; };
      let has = false, h = '<option value="">' + esc(emptyLabel) + "</option>";
      list.forEach(function (v) {
        if (v === cur) has = true;
        h += '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(labelOf(v)) + "</option>";
      });
      if (cur && !has) h += '<option value="' + esc(cur) + '" selected>' + esc(labelOf(cur)) + "</option>";  // незнакомое значение не теряем
      return h;
    }
    // «old» = оригинальный (старый) html: валиден как frontmatter.theme — boot-резолвер
    // (зеркало resolveDisplay) применяет архивный оверлей; на статьях без архива опция в
    // самом виде убирается, в редакторе оставляем как доступный выбор.
    const themeLabel = function (v) { return v === "old" ? "оригинал (старый html)" : v; };
    const panel = document.createElement("div");
    panel.className = "ze-fm" + (isNew ? "" : " ze-hidden");   // сама плашка = выпадающее тело
    panel.innerHTML =
      '<div class="ze-fm-grid">' +
        '<span class="ze-fm-lbl">Заголовок<b>*</b></span>' +
        '<input type="text" class="ze-fm-f ze-fm-title" placeholder="Название статьи">' +
        '<span class="ze-fm-lbl">Дата<b>*</b></span>' +
        '<input type="date" class="ze-fm-f ze-fm-date"' + (isNew ? "" : " disabled") + ">" +
        '<span class="ze-fm-lbl">Тип</span>' +
        '<select class="ze-fm-f ze-fm-type">' + optsHtml(FM_TYPES, fmModel.type, "— prose —") + "</select>" +
        '<span class="ze-fm-lbl">Тема</span>' +
        '<select class="ze-fm-f ze-fm-theme">' + optsHtml(FM_THEMES, fmModel.theme, "— по умолчанию —", themeLabel) + "</select>" +
        '<span class="ze-fm-lbl">Ширина</span>' +
        '<select class="ze-fm-f ze-fm-width">' + optsHtml(FM_WIDTHS, fmModel.width, "— по умолчанию —") + "</select>" +
        '<span class="ze-fm-lbl">Описание</span>' +
        '<input type="text" class="ze-fm-f ze-fm-summary" placeholder="мета-описание (в тексте не видно)">' +
      "</div>" +
      '<div class="ze-fm-more">' +
        '<button type="button" class="ze-fm-moretoggle" data-act="fmmore">▸ Дополнительно</button>' +
        '<textarea class="ze-fm-rest ze-hidden" spellcheck="false" placeholder="прочие поля шапки, по строке: ключ: значение"></textarea>' +
      "</div>";
    ui.querySelector(".ze-bar").insertAdjacentElement("afterend", panel);
    fmBodyEl = panel;                          // плашка целиком и есть выпадающее тело
    fmSumEl = ui.querySelector(".ze-fm-sum");  // сводка живёт в верхней строке
    fmRestEl = panel.querySelector(".ze-fm-rest");
    fmTitleEl = panel.querySelector(".ze-fm-title");
    const dateEl = panel.querySelector(".ze-fm-date");
    const typeEl = panel.querySelector(".ze-fm-type");
    const themeEl = panel.querySelector(".ze-fm-theme");
    const widthEl = panel.querySelector(".ze-fm-width");
    const sumEl = panel.querySelector(".ze-fm-summary");
    fmTitleEl.value = fmModel.title || "";
    dateEl.value = fmModel.date || "";
    sumEl.value = fmModel.summary || "";
    fmRestEl.value = fmModel.rest || "";
    autoGrowRest();
    syncSummary();
    fmTitleEl.addEventListener("input", function () { fmModel.title = fmTitleEl.value; syncSummary(); });
    if (isNew) dateEl.addEventListener("input", function () { fmModel.date = dateEl.value; syncSummary(); });
    typeEl.addEventListener("change", function () { fmModel.type = typeEl.value; });
    themeEl.addEventListener("change", function () { fmModel.theme = themeEl.value; });
    widthEl.addEventListener("change", function () { fmModel.width = widthEl.value; });
    sumEl.addEventListener("input", function () { fmModel.summary = sumEl.value; });
    fmRestEl.addEventListener("input", function () { fmModel.rest = fmRestEl.value; autoGrowRest(); });
  }
  function autoGrowRest() {
    if (!fmRestEl) return;
    fmRestEl.style.height = "auto";
    fmRestEl.style.height = Math.max(38, Math.min(200, fmRestEl.scrollHeight + 2)) + "px";
  }
  function setFmToggleArrow(open) {
    const tg = ui.querySelector(".ze-fm-toggle");
    if (tg) tg.textContent = (open ? "▾" : "▸") + " Шапка статьи";
  }
  function toggleFmBody() {
    if (!fmBodyEl) return;
    const hidden = fmBodyEl.classList.toggle("ze-hidden");
    setFmToggleArrow(!hidden);
  }
  // Сводка в верхней строке: «· #art · Название · Дата» (слово «Шапка статьи» — в тогле).
  function syncSummary() {
    if (!fmSumEl) return;
    const art = imgOpt && imgOpt.artId;
    const t = (fmModel.title || "").trim(), d = (fmModel.date || "").trim();
    fmSumEl.textContent = (art ? " · #" + art : "") + " · " + (t || "без заголовка") + (d ? " · " + d : "");
  }
  // После preprocess/авто-починки полный ZML заново раскладываем в плашку+тело.
  function applyFull(full) {
    if (!fmModel) { if (full !== ta.value) ta.value = full; return; }
    const sp = splitFrontmatter(full);
    if (sp.inner == null) { ta.value = full; return; }
    fmModel = parseFmModel(sp.inner);
    ta.value = sp.body;
    syncPanelFromModel();
  }
  function syncPanelFromModel() {
    if (!fmBodyEl) return;
    const q = function (s) { return fmBodyEl.querySelector(s); };
    if (q(".ze-fm-title")) q(".ze-fm-title").value = fmModel.title || "";
    if (q(".ze-fm-date")) q(".ze-fm-date").value = fmModel.date || "";
    if (q(".ze-fm-type")) q(".ze-fm-type").value = fmModel.type || "";
    if (q(".ze-fm-theme")) q(".ze-fm-theme").value = fmModel.theme || "";
    if (q(".ze-fm-width")) q(".ze-fm-width").value = fmModel.width || "";
    if (q(".ze-fm-summary")) q(".ze-fm-summary").value = fmModel.summary || "";
    if (fmRestEl) fmRestEl.value = fmModel.rest || "";
    syncSummary();
  }
  function openFmBody() {
    if (!fmBodyEl) return;
    fmBodyEl.classList.remove("ze-hidden");
    setFmToggleArrow(true);
  }
  function validateFm() {
    const t = (fmModel.title || "").trim();
    if (!t) return { message: "Укажите заголовок статьи — без него не сохраняю.",
      focus: function () { if (fmTitleEl) fmTitleEl.focus(); } };
    if (fmCfg.mode === "new" && t === "Новая статья")
      return { message: "Дайте статье настоящее название (не «Новая статья») — без него не сохраняю.",
        focus: function () { if (fmTitleEl) { fmTitleEl.focus(); fmTitleEl.select(); } } };
    if (fmCfg.mode === "new" && !(fmModel.date || "").trim())
      return { message: "Укажите дату статьи (по умолчанию — сегодня)." };
    return null;
  }

  return { close: close };
}

// ── Ожидание деплоя GitHub Pages после сохранения ─────────────────────────────
// Коммит уходит мгновенно, но публичный сайт обновляется через 30–90 с (сборка
// Pages). Показываем модалку «Ожидаем обновление сайта…» со счётчиком секунд и
// кнопкой «Пропустить», и раз в пару секунд тянем целевой URL (cache-bust + no-store) —
// как только отданный сайтом текст совпал с закоммиченным, правка доехала: onReady.
//
// Отказоустойчивость. Деплой Pages иногда падает/зависает («Deployment failed, try
// again later» на стадии syncing_files — гонка частых пушей либо деградация Pages), и
// тогда контент НИКОГДА не совпадёт — прежняя версия ждала бы вечно «у моря погоды».
// Теперь раз в statusEveryMs смотрим РЕАЛЬНЫЙ статус деплоя текущего sha через
// публичный GitHub API (репо открытый, без токена) и:
//   • error/failure                     → сразу перезапускаем деплой;
//   • «нет деплоя» дольше grace          → застрял → перезапускаем;
//   • building/queued/success/unknown    → ждём (content-poll поймает успех за секунды);
//   • страховочный дедлайн attemptMs     → ничего не разрешилось → перезапускаем.
// Перезапуск = POST redeployUrl (воркер делает пустой коммит → новый push → новый
// деплой). Счётчик попыток растёт в окне; максимум maxRetries (деф. 10) — исчерпали,
// показываем состояние fail (правка в репо, появится позже по Ctrl+R). Если
// redeployUrl/repo не заданы (старый вызыватель) — деградируем до простого дедлайн-
// ретрая: ждём attemptMs, перезапуск-нет → всё равно ограничение по попыткам и fail.
//   opts: { url, match(text)->bool, onReady(), onDismiss(), intervalMs,
//           sha, repo:"owner/name", redeployUrl, token, maxRetries, attemptMs }
export function waitForDeploy(opts) {
  opts = opts || {};
  injectStyles();
  const url = String(opts.url || "");
  const match = typeof opts.match === "function" ? opts.match : function () { return false; };
  const intervalMs = opts.intervalMs > 0 ? opts.intervalMs : 2500;      // content-poll
  const attemptMs = opts.attemptMs > 0 ? opts.attemptMs : 150000;       // страховочный дедлайн попытки
  const statusEveryMs = 12000;                                          // как часто спрашиваем статус деплоя
  const maxRetries = opts.maxRetries > 0 ? opts.maxRetries : 10;
  const repo = String(opts.repo || "");
  const redeployUrl = String(opts.redeployUrl || "");
  const token = String(opts.token || "");
  let curSha = String(opts.sha || "");
  const startedAt = Date.now();

  let stopped = false;         // опрос/тики остановлены (успех/пропуск/fail)
  let finished = false;        // окно снято окончательно
  let retry = 0;               // сделано перезапусков деплоя
  let attemptStart = Date.now();
  let checking = false;        // идёт проверка статуса — не запускать вторую
  let retrying = false;        // перезапуск в полёте — не входить в ретрай повторно
  let pollTimer = null, tickTimer = null, statusTimer = null;

  const m = document.createElement("div");
  m.id = "ze-pop";
  m.innerHTML =
    '<div class="ze-pop-card ze-wait-card">' +
      '<p><b>Ожидаем обновление сайта…</b></p>' +
      '<p class="ze-wait-line">Прошло <span class="ze-wait-sec">0</span>&nbsp;с. ' +
        'Страница обновится сама, как только правка появится на сайте.</p>' +
      '<p class="ze-wait-retry ze-hidden">Деплой не завершился — перезапускаю. ' +
        'Попытка <span class="ze-retry-n">0</span> из <span class="ze-retry-max">10</span>…</p>' +
      '<p class="ze-wait-note ze-hidden">Дольше обычного — можно нажать «Пропустить» и ' +
        'обновить страницу позже вручную (Ctrl+R).</p>' +
      '<div class="ze-pop-row">' +
        '<button type="button" class="ze-btn ze-primary" data-w="ok">Пропустить</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(m);
  const secEl = m.querySelector(".ze-wait-sec");
  const noteEl = m.querySelector(".ze-wait-note");
  const retryEl = m.querySelector(".ze-wait-retry");
  const retryNEl = m.querySelector(".ze-retry-n");
  const retryMaxEl = m.querySelector(".ze-retry-max");
  if (retryMaxEl) retryMaxEl.textContent = String(maxRetries);

  function stopTimers() {
    stopped = true;
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
  }
  function teardown() { finished = true; stopTimers(); if (m.parentNode) m.parentNode.removeChild(m); }
  function ready() { if (finished) return; teardown(); if (typeof opts.onReady === "function") opts.onReady(); }
  function dismiss() { if (finished) return; teardown(); if (typeof opts.onDismiss === "function") opts.onDismiss(); }

  // Исчерпаны попытки: окно НЕ снимаем — показываем fail и «Закрыть» (→ dismiss).
  function fail() {
    stopTimers();
    m.innerHTML =
      '<div class="ze-pop-card ze-wait-card">' +
        '<p><b>Не удалось опубликовать правку.</b></p>' +
        '<p>Деплой сайта не прошёл после ' + maxRetries + ' попыток перезапуска ' +
          '(GitHub Pages сейчас недоступен или деградирован). Правка сохранена в ' +
          'репозитории — она появится, когда Pages починится; обновите страницу позже (Ctrl+R).</p>' +
        '<div class="ze-pop-row">' +
          '<button type="button" class="ze-btn ze-primary" data-w="ok">Закрыть</button>' +
        '</div>' +
      '</div>';
  }

  tickTimer = setInterval(function () {
    if (stopped) return;
    const s = Math.round((Date.now() - startedAt) / 1000);
    if (secEl) secEl.textContent = String(s);
    if (retry === 0 && s >= 120 && noteEl) noteEl.classList.remove("ze-hidden");
    // Страховочный дедлайн попытки — в тике (сработает, даже если проверка статуса
    // зависла/недоступна): ничего не разрешилось за attemptMs → перезапуск.
    if (!retrying && (Date.now() - attemptStart) >= attemptMs) doRetry();
  }, 1000);

  // Ранняя проверка статуса деплоя: поймать явный провал БЫСТРЕЕ дедлайна (иначе бы
  // тупо ждали attemptMs «у моря погоды»). Дедлайн-ретрай висит на тике — здесь только
  // error/failure и «деплой так и не появился».
  function statusCheck() {
    if (stopped || checking || retrying) return;
    const attemptElapsed = Date.now() - attemptStart;
    checking = true;
    checkDeployState(repo, curSha).then(function (state) {
      checking = false;
      if (stopped || retrying) return;
      if (state === "error" || state === "failure") { doRetry(); return; }
      if (state === "none" && attemptElapsed >= 45000) doRetry();   // деплой так и не появился → застрял
      // building/queued/success/unknown → ждём (content-poll поймает успех; дедлайн — в тике)
    }).catch(function () { checking = false; });
  }
  statusTimer = setInterval(statusCheck, statusEveryMs);

  function doRetry() {
    if (stopped || retrying) return;
    retry += 1;
    if (retry > maxRetries) { fail(); return; }
    if (retryEl) retryEl.classList.remove("ze-hidden");
    if (noteEl) noteEl.classList.add("ze-hidden");
    if (retryNEl) retryNEl.textContent = String(retry);
    attemptStart = Date.now();   // отсчёт новой попытки
    retrying = true;             // блок повторного входа, пока перезапуск в полёте
    redeploy().then(function (newSha) {
      if (!stopped && newSha) curSha = newSha;   // ждём деплой уже нового (пустого) коммита
    }).catch(function () { /* воркер недоступен → просто ждём/ретраим по дедлайну */ })
      .then(function () { retrying = false; attemptStart = Date.now(); });   // отсчёт с момента реального перезапуска
  }

  // Реальный статус деплоя Pages для sha — через ПУБЛИЧНЫЙ GitHub API (репо открытый,
  // без токена; api.github.com отдаёт CORS `*`). Зовём редко (statusEveryMs) — анонимный
  // лимит 60/час не мешает; при его исчерпании ответ 403 → "unknown" → дедлайн-ретрай.
  // Любая ошибка/пустота → "unknown"/"none". «none» = для sha нет деплоя github-pages.
  function checkDeployState(repoFull, sha) {
    if (!repoFull || !sha) return Promise.resolve("unknown");
    const base = "https://api.github.com/repos/" + repoFull;
    const hdr = { Accept: "application/vnd.github+json" };
    return fetch(base + "/deployments?sha=" + encodeURIComponent(sha) + "&environment=github-pages&per_page=1", { headers: hdr })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (arr) {
        if (!Array.isArray(arr) || !arr.length) return "none";
        return fetch(base + "/deployments/" + arr[0].id + "/statuses?per_page=1", { headers: hdr })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (st) { return (Array.isArray(st) && st.length && st[0].state) ? String(st[0].state) : "unknown"; });
      })
      .catch(function () { return "unknown"; });
  }

  // Перезапуск деплоя: воркер делает пустой коммит в ветку (нужны redeployUrl + token).
  function redeploy() {
    if (!redeployUrl || !token) return Promise.reject(new Error("redeploy не настроен"));
    return fetch(redeployUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ branch: "main" }),
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || "redeploy failed");
        return d.sha;
      });
    });
  }

  function poll() {
    if (stopped) return;
    const bust = url + (url.indexOf("?") < 0 ? "?" : "&") + "_dz=" + Date.now();   // обойти кэш CDN/браузера
    fetch(bust, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (text) {
        if (stopped) return;
        if (text != null && match(text)) { ready(); return; }
        pollTimer = setTimeout(poll, intervalMs);
      })
      .catch(function () { if (!stopped) pollTimer = setTimeout(poll, intervalMs); });
  }
  pollTimer = setTimeout(poll, 500);   // первый опрос почти сразу (правка без изменений уже «доехала»)

  m.addEventListener("click", function (ev) { if (ev.target.closest('[data-w="ok"]')) dismiss(); });
  return { close: dismiss };
}

// ── Свежесть сессии + модальный логин (общий гейт для редакторов) ─────────────
// Перед открытием редактора убеждаемся, что токен не протух: его `exp` (unix-сек)
// зашит в сам токен → читаем локально, без сети. Свежий → resolve(session) сразу.
// Протух/нет токена → показываем модальное окно входа (тот же worker /api/login,
// что и на главной); при успехе обновляем localStorage("ya_session") и резолвим
// свежую сессию. Отмена/Esc → resolve(null): вызывающий редактор НЕ открывает.
// marginSec — запас (деф. 300с): если до истечения меньше, тоже просим перелогин,
// чтобы правка не упёрлась в 401 на «Сохранить».
export function ensureFreshSession(opts) {
  opts = opts || {};
  const worker = String(opts.worker || "").replace(/\/+$/, "");
  const marginSec = opts.marginSec != null ? opts.marginSec : 300;
  const sess = readSession();
  if (sess && sess.token && sessionFresh(sess.token, marginSec)) return Promise.resolve(sess);
  return loginModal({
    worker: worker, prefillNick: sess && sess.nick,
    title: opts.title || "Сессия входа истекла",
    message: opts.message || "Войдите снова, чтобы продолжить правку.",
  });
}

function readSession() {
  try { return JSON.parse(localStorage.getItem("ya_session") || "null"); }
  catch (e) { return null; }
}
// exp зашит в payload токена «<b64url(json)>.<sig>». Берём только число exp — оно
// ASCII, поэтому регэксп по atob-строке надёжен и без utf8-возни вокруг ника.
function tokenExp(token) {
  try {
    let body = String(token).split(".")[0];
    if (!body) return null;
    body = body.replace(/-/g, "+").replace(/_/g, "/");
    while (body.length % 4) body += "=";
    const m = /"exp"\s*:\s*(\d+)/.exec(atob(body));
    return m ? parseInt(m[1], 10) : null;
  } catch (e) { return null; }
}
function sessionFresh(token, marginSec) {
  const exp = tokenExp(token);
  if (exp == null) return false;            // exp не распарсили → считаем несвежим (перелогин безопаснее)
  return exp > (Date.now() / 1000) + marginSec;
}

// Модальное окно входа (общее: «Управление» на главной, «Править» на статье,
// перелогин при протухшей сессии). opts.title/opts.message переопределяют текст.
// При успехе пишет ya_session в localStorage и резолвит {token,nick,role};
// Отмена/Esc → resolve(null).
export function loginModal(opts) {
  opts = opts || {};
  injectStyles();                           // #ze-pop стили могут быть ещё не вставлены (редактор не монтировался)
  return new Promise(function (resolve) {
    const worker = String(opts.worker || "").replace(/\/+$/, "");
    const m = document.createElement("div");
    m.id = "ze-pop";
    m.innerHTML =
      '<div class="ze-pop-card">' +
        '<p><b>' + esc(opts.title || "Вход") + '</b></p>' +
        '<p>' + esc(opts.message || "Введите ник и пароль.") + '</p>' +
        '<div class="ze-login-row"><input class="ze-login-nick" type="text" placeholder="ник" autocomplete="username"></div>' +
        '<div class="ze-login-row"><input class="ze-login-pass" type="password" placeholder="пароль" autocomplete="current-password"></div>' +
        '<div class="ze-login-msg" aria-live="polite"></div>' +
        '<div class="ze-pop-row">' +
          '<button type="button" class="ze-btn" data-l="cancel">Отмена</button>' +
          '<button type="button" class="ze-btn ze-primary" data-l="login">Войти</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
    const nick = m.querySelector(".ze-login-nick");
    const pass = m.querySelector(".ze-login-pass");
    const msg = m.querySelector(".ze-login-msg");
    const loginBtn = m.querySelector('[data-l="login"]');
    if (opts.prefillNick) { nick.value = opts.prefillNick; pass.focus(); } else nick.focus();

    function done(result) { if (m.parentNode) m.parentNode.removeChild(m); resolve(result); }
    function setDisabled(on) { loginBtn.disabled = on; nick.disabled = on; pass.disabled = on; }
    function submit() {
      const n = nick.value.trim(), p = pass.value;
      if (!n || !p) { msg.textContent = "Введите ник и пароль."; return; }
      if (!worker) { msg.textContent = "Не задан адрес сервера входа."; return; }
      msg.textContent = ""; setDisabled(true);
      fetch(worker + "/api/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nick: n, password: p })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d || !res.d.token) throw new Error((res.d && res.d.error) || "ошибка входа");
          const s = { token: res.d.token, nick: res.d.nick, role: res.d.role };
          try { localStorage.setItem("ya_session", JSON.stringify(s)); } catch (e) {}
          done(s);
        })
        .catch(function (e) { setDisabled(false); msg.textContent = (e && e.message) || "ошибка входа"; pass.focus(); pass.select(); });
    }
    m.addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-l]"); if (!b) return;
      if (b.getAttribute("data-l") === "login") submit(); else done(null);
    });
    m.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); submit(); }
      else if (ev.key === "Escape") { ev.preventDefault(); done(null); }
    });
  });
}

// В srcdoc-превью базовый URL = URL родительской (боевой) страницы, поэтому ссылка
// «#foo» резолвится в «<реальный .view.html>#foo» и КЛИК уводит iframe на боевой
// (старый) файл — оглавление/сноски/«↑ наверх» показывали бы СТАРУЮ версию вместо
// правки. Вшиваем в превью перехватчик: клик по a[href^="#"] → скролл ВНУТРИ превью.
var PREVIEW_NAV_SCRIPT =
  '<script>(function(){document.addEventListener("click",function(e){' +
  'var a=e.target.closest?e.target.closest(\'a[href^="#"]\'):null;if(!a)return;' +
  'e.preventDefault();var id=decodeURIComponent((a.getAttribute("href")||"").slice(1));' +
  'var t=id?document.getElementById(id):null;' +
  'if(t)t.scrollIntoView();else window.scrollTo(0,0);},true);})();<\/script>';
function injectPreviewNav(html) {
  return html.indexOf("</body>") >= 0
    ? html.replace("</body>", PREVIEW_NAV_SCRIPT + "</body>")
    : html + PREVIEW_NAV_SCRIPT;
}

// В превью мы УЖЕ внутри редактора → кнопка «✎ Править» (её оживляет ya-edit.js
// внутри iframe) не нужна и не должна быть кликабельной. Прячем её стилем
// (перебивает снятие [hidden] скриптом). Якоря/скролл превью не трогаем.
var PREVIEW_CHROME_STYLE = "<style>.viewbar .vb-edit{display:none!important;}</style>";
function injectPreviewChrome(html) {
  return html.indexOf("</head>") >= 0
    ? html.replace("</head>", PREVIEW_CHROME_STYLE + "</head>")
    : PREVIEW_CHROME_STYLE + html;
}

// srcdoc-превью резолвит относительные пути (../themes/<тема>.css, ../img/…, ../editor/,
// ../config/) от URL РОДИТЕЛЬСКОЙ страницы. У правки статьи родитель = docs/art/NNN.html,
// и пути сходятся сами. У создания статьи родитель = docs/structure.html → ../themes
// уходит в корень репо и оформление темы не подхватывается. opts.previewBase (абсолютный
// URL каталога art/) вставляет <base> ПЕРВЫМ в <head>, чтобы все относительные ссылки вью
// резолвились как из docs/art/. Без previewBase (правка статьи) ничего не вставляем.
function injectPreviewBase(html, base) {
  if (!base) return html;
  var tag = '<base href="' + esc(base) + '">';
  if (html.indexOf("<head>") >= 0) return html.replace("<head>", "<head>" + tag);
  if (html.indexOf("</head>") >= 0) return html.replace("</head>", tag + "</head>");
  return tag + html;
}

// ── frontmatter image: чтение/установка/удаление строки (чистые функции) ───────
function fmBounds(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  return m ? { inner: m[1], end: m[0].length } : null;
}
function getFmImage(text) {
  const b = fmBounds(text); if (!b) return "";
  const lm = /^[ \t]*image[ \t]*:[ \t]*(.*?)[ \t]*$/m.exec(b.inner);
  if (!lm) return "";
  let v = lm[1].trim();
  if ((v[0] === '"' && v.slice(-1) === '"') || (v[0] === "'" && v.slice(-1) === "'")) v = v.slice(1, -1);
  return v;
}
function setFmImage(text, name) {
  const b = fmBounds(text);
  if (!b) return "---\nimage: " + name + "\n---\n" + text.replace(/^\n+/, "");
  let inner = b.inner;
  if (/^[ \t]*image[ \t]*:.*$/m.test(inner)) inner = inner.replace(/^[ \t]*image[ \t]*:.*$/m, "image: " + name);
  else inner = inner.replace(/\s+$/, "") + "\nimage: " + name;
  return "---\n" + inner + "\n---\n" + text.slice(b.end);
}
function removeFmImage(text) {
  const b = fmBounds(text); if (!b) return text;
  const inner = b.inner.replace(/^[ \t]*image[ \t]*:.*\n?/m, "").replace(/\s+$/, "");
  return "---\n" + inner + "\n---\n" + text.slice(b.end);
}
// image_v — кэш-версия обложки (хэш байтов): render добавляет её как ?v= к src обложки
// и og:image, чтобы замена картинки С ТЕМ ЖЕ ИМЕНЕМ была видна (не залипала в кэше) и
// меняла HTML (тогда детектор деплоя её ловит). Зеркало set/removeFmImage для ключа image_v.
function setFmImageVer(text, ver) {
  const b = fmBounds(text);
  if (!b) return "---\nimage_v: " + ver + "\n---\n" + text.replace(/^\n+/, "");
  let inner = b.inner;
  if (/^[ \t]*image_v[ \t]*:.*$/m.test(inner)) inner = inner.replace(/^[ \t]*image_v[ \t]*:.*$/m, "image_v: " + ver);
  else inner = inner.replace(/\s+$/, "") + "\nimage_v: " + ver;
  return "---\n" + inner + "\n---\n" + text.slice(b.end);
}
function removeFmImageVer(text) {
  const b = fmBounds(text); if (!b) return text;
  const inner = b.inner.replace(/^[ \t]*image_v[ \t]*:.*\n?/m, "").replace(/\s+$/, "");
  return "---\n" + inner + "\n---\n" + text.slice(b.end);
}
// Короткий детерминированный хэш байтов картинки (FNV-1a 32-бит по base64) → 8 hex.
// Не криптостойкий — нужен лишь как кэш-версия: одинаковые байты → один хэш (идемпотентно),
// разные → разный ?v=. Math.imul даёт точное 32-битное умножение.
function hashB64(s) {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ("0000000" + h.toString(16)).slice(-8);
}

// ── Структурная шапка: split / parse-в-модель / сериализация (чистые функции) ──
// «Управляемые» ключи (FM_MANAGED) уходят в поля плашки и в панель обложки; ВСЁ
// остальное (editor/edited/caps/dropcap/allow_faw/notes_title/audio/zml/неизвестное)
// — в model.rest ВЕРБАТИМ (строки шапки как есть, сохраняя порядок и оформление).
// Экспортируются ради юнит-тестов round-trip; в браузере используются как обычные.
export function splitFrontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(String(text || ""));
  if (!m) return { inner: null, body: String(text || "") };
  return { inner: m[1], body: String(text).slice(m[0].length) };
}
var FM_MANAGED = ["title", "date", "image", "image_v", "type", "theme", "width", "summary"];
// Списки значений виджетов плашки — на уровне модуля (доступны до тела mountZmlEditor,
// иначе TDZ: setupFrontmatterPanel зовётся в инициализации раньше своей строки в замыкании).
var FM_TYPES = ["prose", "prose_num", "verse", "dialog", "poem"];
var FM_THEMES = ["A_editorial", "B_manuscript", "swiss", "cyberpunk", "ar_deco", "old"];
var FM_WIDTHS = ["wide", "narrow"];
export function parseFmModel(inner) {
  const model = { title: "", date: "", image: "", image_v: "", type: "", theme: "", width: "", summary: "", rest: "" };
  const rest = [], taken = {};
  String(inner || "").split("\n").forEach(function (raw) {
    const line = raw.replace(/\s+$/, "");
    const mm = /^([A-Za-z_][\w-]*)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (mm && FM_MANAGED.indexOf(mm[1]) >= 0 && !taken[mm[1]]) {
      taken[mm[1]] = true;
      let v = mm[2].trim();
      if ((v[0] === '"' && v.slice(-1) === '"') || (v[0] === "'" && v.slice(-1) === "'")) v = v.slice(1, -1);
      model[mm[1]] = v;
    } else {
      rest.push(raw);   // вербатим (включая пустые строки/комментарии/неизвестные ключи)
    }
  });
  model.rest = rest.join("\n").replace(/^\n+/, "").replace(/\n+$/, "");
  return model;
}
export function serializeFm(model) {
  const lines = [];
  function put(k, v) { if (v != null && String(v) !== "") lines.push(k + ": " + v); }
  put("title", model.title);
  put("date", model.date);
  put("image", model.image);
  put("image_v", model.image_v);
  put("type", model.type);
  put("theme", model.theme);
  put("width", model.width);
  put("summary", model.summary);
  if (model.rest && model.rest.trim() !== "") {
    model.rest.split("\n").forEach(function (l) { lines.push(l); });
  }
  return "---\n" + lines.join("\n") + "\n---\n";
}

// ── inline-картинки [img src=…]: чтение/вставка/замена/удаление (чистые функции) ─
// Зеркало IMG_RX рендера: кавыч-сегменты глотаются целиком (`]` внутри cap="…" не рвёт тег).
function imgSrcOfAttrs(s) {
  s = String(s).trim();
  let m = /^=(?:"([^"]*)"|([^\s\]"]+))/.exec(s);              // короткая форма [img="имя"]
  if (m) return (m[1] !== undefined ? m[1] : m[2]).trim();
  m = /(?:^|\s)src=(?:"([^"]*)"|([^\s\]"]+))/.exec(s);        // src=имя (кавыч/голый)
  if (m) return (m[1] !== undefined ? m[1] : m[2]).trim();
  return "";
}
// Все теги [img …] (по одному на строке) → [{name, start, end}] в порядке появления
// (start/end — границы строки тега в text, без завершающего \n).
function scanImgTags(text) {
  const out = [];
  const rx = /^[ \t]*\[img\b((?:"[^"]*"|[^\]"])*)\][ \t]*$/gm;
  let m;
  while ((m = rx.exec(text)) !== null) {
    const name = imgSrcOfAttrs(m[1] || "");
    if (name) out.push({ name: name, start: m.index, end: m.index + m[0].length });
    if (rx.lastIndex === m.index) rx.lastIndex++;              // страховка от пустого матча
  }
  return out;
}
function escapeReLite(s) { return String(s).replace(/[.*+?^${}()|[\]\\-]/g, "\\$&"); }
// Следующее свободное имя <artId>_N.<ext> (N = max существующих +1; учитываются и теги
// в тексте, и уже выбранные, но не сохранённые имена).
function nextInlineName(text, artId, ext, pendingNames) {
  const used = new Set(pendingNames || []);
  scanImgTags(text).forEach(function (t) { used.add(t.name); });
  scanSplCovers(text).forEach(function (n) { used.add(n); });   // общая нумерация с обложками [spl]
  const rx = new RegExp("^" + escapeReLite(artId) + "_(\\d+)\\.", "i");
  let max = 0;
  used.forEach(function (n) { const mm = rx.exec(n); if (mm) max = Math.max(max, parseInt(mm[1], 10)); });
  return artId + "_" + (max + 1) + "." + ext;
}
// Вставить тег [img src=NAME alt=""] отдельным блоком на месте каретки (пустые строки
// вокруг — правило блока ZML §1). → {text, caret}.
function insertImgTag(text, selStart, name) {
  const pos = typeof selStart === "number" ? selStart : text.length;
  const tag = '[img src=' + name + ' alt=""]';
  const b = text.slice(0, pos).replace(/[ \t]+$/, "");
  const a = text.slice(pos).replace(/^[ \t]+/, "");
  const lead = b === "" ? "" : (b.endsWith("\n\n") ? "" : b.endsWith("\n") ? "\n" : "\n\n");
  const trail = a === "" ? "\n" : (a.startsWith("\n\n") ? "" : a.startsWith("\n") ? "\n" : "\n\n");
  return { text: b + lead + tag + trail + a, caret: (b + lead + tag).length };
}
// Снять тег [img …] с данным именем (вместе со своей строкой); схлопнуть 3+ \n до 2.
function removeImgTag(text, name) {
  const t = scanImgTags(text).find(function (x) { return x.name === name; });
  if (!t) return text;
  const after = (t.end < text.length && text[t.end] === "\n") ? t.end + 1 : t.end;
  return (text.slice(0, t.start) + text.slice(after)).replace(/\n{3,}/g, "\n\n");
}
// Переназначить файл тега [img …] (oldName→newName) — литеральная замена имени ВНУТРИ
// самого тега (имя уникально). Для «Заменить…» при смене расширения.
function setImgSrc(text, oldName, newName) {
  if (oldName === newName) return text;
  const t = scanImgTags(text).find(function (x) { return x.name === oldName; });
  if (!t) return text;
  const seg = text.slice(t.start, t.end).split(oldName).join(newName);
  return text.slice(0, t.start) + seg + text.slice(t.end);
}
// ── обложки спойлеров [spl="имя"]…[/spl] (чистые функции; зеркало SPL_* в render.js) ─
// Учитываются только голые имена файлов docs/img/ (URL и пути с «/» — внешние, не наши).
var SPL_COVER_NAME_RX = /^[A-Za-z0-9_-]{1,64}\.(?:jpe?g|png|gif|webp)$/i;
// [spl], [spl="x"], [spl=x], любой регистр; текст — через переносы строк (стихи), как в render.js
var SPL_OPEN_SRC = '\\[spl(?:=(?:"([^"\\n]*)"|([^\\s\\]"]+)))?\\]';
// строка, начатая тегом блока (зеркало PAIRED + img/toc/refs в render.js); «[…]», «[1]» — не теги
var SPL_BLOCK_LINE_RX = /^[ \t]*\[\/?(?:poem|epi|quote|num|mus|shir|aud|subsec|sub|meta|sig|cry|line|ul|dlg|faw|img|toc|refs)\b/i;
// длина спойлера не ограничена: целое стихотворение под спойлером — норма
// исключение: блок [aud]…[/aud] ЦЕЛИКОМ внутри спойлера (авторское прочтение) — зеркало render.js
var SPL_AUD_BLOCK_RX = /(^|\n)([ \t]*\[aud\b[^\]\n]*\][ \t]*\n[\s\S]*?\n[ \t]*\[\/aud\][ \t]*)(?=\n|$)/gi;
function splBlockLines(seg) {
  return String(seg).replace(SPL_AUD_BLOCK_RX, "$1").split("\n").filter(function (l) { return SPL_BLOCK_LINE_RX.test(l); });
}
function splSpanOk(inner) {
  return !splBlockLines(inner).length;
}
function scanSplCovers(text) {
  const out = [];
  String(text).replace(new RegExp(SPL_OPEN_SRC, "gi"), function (m, cq, cb) {
    const c = (cq !== undefined ? cq : cb || "").trim();
    if (SPL_COVER_NAME_RX.test(c) && out.indexOf(c) < 0) out.push(c);
    return m;
  });
  return out;
}
// Сменить обложку у всех [spl="old"]/[spl=old] → [spl="new"]; newName "" → [spl] (обложка по умолчанию).
function setSplCover(text, oldName, newName) {
  const n = escapeReLite(oldName);
  const rx = new RegExp('\\[spl=(?:"\\s*' + n + '\\s*"|' + n + ')\\]', "gi");
  return String(text).replace(rx, newName ? '[spl="' + newName + '"]' : "[spl]");
}
// Спойлер [spl…]…[/spl], внутри которого лежит выделение [s, e] (в т.ч. многострочный) → {a, b, open} | null.
function findSpoilerAt(text, s, e) {
  const rx = new RegExp(SPL_OPEN_SRC + "([\\s\\S]*?)\\[\\/spl\\]", "gi");
  let m;
  while ((m = rx.exec(text)) !== null) {
    const a = m.index, b = a + m[0].length;
    if (a > e) break;
    if (s >= a && e <= b && splSpanOk(m[3])) return { a: a, b: b, open: m[0].length - m[3].length - "[/spl]".length };
  }
  return null;
}
// Можно ли обернуть [s, e) в спойлер: не задевает строку-тег блока ([poem], [/epi], [img …]…).
// → "" (можно) | текст отказа.
function splWrapProblem(text, s, e) {
  const ls = text.lastIndexOf("\n", s - 1) + 1;
  let le = text.indexOf("\n", e); if (le < 0) le = text.length;
  const bad = splBlockLines(text.slice(ls, le))[0];
  if (bad !== undefined)
    return "Спойлер не может захватывать строку-тег блока (здесь: «" + bad.trim().slice(0, 40) +
      "»): выделите строки внутри блока (блок [aud] — только целиком).";
  return "";
}
// Почему [spl] останется сырым текстом (для строки статуса «Просмотра») → "" | подсказка.
function splRawHint(text) {
  const rx = new RegExp(SPL_OPEN_SRC + "([\\s\\S]*?)\\[\\/spl\\]", "gi");
  let m, last = 0;
  while ((m = rx.exec(text)) !== null) {
    const bad = splBlockLines(m[3])[0];
    if (bad !== undefined)
      return "Спойлер не сработал: между [spl] и [/spl] строка-тег блока «" + bad.trim().slice(0, 40) +
        "». Спойлер должен быть внутри одного блока.";
    last = rx.lastIndex;
  }
  return new RegExp(SPL_OPEN_SRC, "i").test(text.slice(last)) ? "Спойлер не сработал: нет закрывающего [/spl]." : "";
}
// Курсор/выделение внутри [spl…]…[/spl] → дать ему обложку name; иначе обернуть
// выделение (пусто → «скрытый текст») в [spl="name"]…[/spl]. → {text, selStart, selEnd, wrapped}.
function insertSpoiler(text, s, e, name) {
  const open = '[spl="' + name + '"]';
  const hit = findSpoilerAt(text, s, e);
  if (hit) {
    const inner0 = hit.a + open.length;
    return { text: text.slice(0, hit.a) + open + text.slice(hit.a + hit.open), wrapped: true,
      selStart: inner0, selEnd: inner0 + (hit.b - hit.a - hit.open - "[/spl]".length) };
  }
  const sel = text.slice(s, e);
  const inner = sel || "скрытый текст";
  const out = text.slice(0, s) + open + inner + "[/spl]" + text.slice(e);
  return { text: out, selStart: s + open.length, selEnd: s + open.length + inner.length, wrapped: !!sel };
}
// ── аудио [aud] (чистые функции; формат строки — SPEC §2.8: «файл | м:сс | подпись») ─
var AUD_MAX_BYTES = 10 * 1024 * 1024;   // CPU-лимит бесплатного воркера: JSON с base64 ~1 мс/МБ
var AUD_MIME = { ogg: "audio/ogg", opus: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav" };
var AUD_NAME_RX = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:mp3|m4a|ogg|opus|wav)$/i;   // = AUD_FILE_RX в render.js
var AUD_DUR_RX = /^(?:\d+:)?\d{1,2}:\d\d$/;
var AUD_OPEN_LINE_RX = /^[ \t]*\[aud\b[^\]\n]*\][ \t]*$/i, AUD_CLOSE_LINE_RX = /^[ \t]*\[\/aud\][ \t]*$/i;
function audExt(file) {
  const m = /\.([A-Za-z0-9]+)$/.exec(file.name || "");
  let e = m ? m[1].toLowerCase() : "";
  if (e === "oga") e = "ogg";
  if (!AUD_MIME[e]) {
    const t = (file.type || "").toLowerCase();
    e = /ogg|opus/.test(t) ? "ogg" : /mpeg|mp3/.test(t) ? "mp3" : /mp4|m4a|aac/.test(t) ? "m4a" : /wav/.test(t) ? "wav" : "";
  }
  return AUD_MIME[e] ? e : "";
}
function audMmss(sec) {
  const s = Math.round(sec), mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, "0");
  return s < 3600 ? Math.floor(s / 60) + ":" + ss : Math.floor(s / 3600) + ":" + String(mm).padStart(2, "0") + ":" + ss;
}
// Файлы записей из блоков [aud] текста (первое поле строки), по порядку, без повторов.
function scanAudNames(text) {
  const out = []; let inA = false;
  String(text).split("\n").forEach(function (l) {
    if (AUD_OPEN_LINE_RX.test(l)) { inA = true; return; }
    if (AUD_CLOSE_LINE_RX.test(l)) { inA = false; return; }
    if (!inA) return;
    const f = l.split(/(?<!\\)\|/)[0].trim();
    if (AUD_NAME_RX.test(f) && out.indexOf(f) < 0) out.push(f);
  });
  return out;
}
// Строки-записи oldName → newName с длительностью dur (поле м:сс заменяется; подписи — как были).
function setAudFile(text, oldName, newName, dur) {
  let inA = false;
  return String(text).split("\n").map(function (l) {
    if (AUD_OPEN_LINE_RX.test(l)) { inA = true; return l; }
    if (AUD_CLOSE_LINE_RX.test(l)) { inA = false; return l; }
    const parts = l.split(/(?<!\\)\|/);
    if (!inA || parts[0].trim() !== oldName) return l;
    const rest = parts.slice(1).map(function (s) { return s.trim(); })
      .filter(function (s) { return s && !(dur && AUD_DUR_RX.test(s)); });
    return /^\s*/.exec(l)[0] + [newName].concat(dur ? [dur] : [], rest).join(" | ");
  }).join("\n");
}
// Вставить запись у курсора: внутри блока [aud] — строкой в этот плейлист, иначе новым блоком
// [aud]…[/aud] на своих строках. Выделяется подпись (её сразу правят). → {text, selStart, selEnd}.
function insertAudLine(text, pos, line) {
  const ls = text.lastIndexOf("\n", pos - 1) + 1;
  let le = text.indexOf("\n", pos); if (le < 0) le = text.length;
  const cur = text.slice(ls, le);
  let inA = false;
  text.slice(0, ls).split("\n").forEach(function (l) {
    if (AUD_OPEN_LINE_RX.test(l)) inA = true; else if (AUD_CLOSE_LINE_RX.test(l)) inA = false;
  });
  let at, ins;
  if (inA && AUD_CLOSE_LINE_RX.test(cur)) { at = ls; ins = line + "\n"; }
  else if (inA || AUD_OPEN_LINE_RX.test(cur)) { at = le; ins = "\n" + line; }
  else if (!cur.trim()) { at = ls; ins = "[aud]\n" + line + "\n[/aud]"; text = text.slice(0, ls) + text.slice(le); }
  else if (pos === ls) { at = ls; ins = "[aud]\n" + line + "\n[/aud]\n"; }
  else { at = le; ins = "\n[aud]\n" + line + "\n[/aud]"; }
  const out = text.slice(0, at) + ins + text.slice(at);
  const lineAt = at + ins.indexOf(line), capAt = line.lastIndexOf(" | ") + 3;
  return { text: out, selStart: lineAt + capAt, selEnd: lineAt + line.length };
}
// Свободное имя <art>_N.<ext>: N не занят в тексте, среди ожидающих и на сайте (../audio/<art>_N.<ext>
// и волна <art>_N.json отвечают 404). base — каталог статьи (previewBase) или адрес страницы.
function nextAudName(text, artId, ext, pend, base) {
  const rx = new RegExp("^" + escapeReLite(artId) + "_(\\d+)\\.", "i"), used = {};
  scanAudNames(text).concat(pend || []).forEach(function (n) { const m = rx.exec(n); if (m) used[+m[1]] = 1; });
  function exists(name) {
    let u; try { u = new URL("../audio/" + name, base || location.href).href; } catch (e) { return Promise.resolve(false); }
    return fetch(u, { method: "HEAD", cache: "no-store" }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  function tryN(n, guard) {
    while (used[n]) n++;
    if (guard > 200) return Promise.reject(new Error("не нашлось свободного номера"));
    const stem = artId + "_" + n;
    return Promise.all([exists(stem + "." + ext), exists(stem + ".json")]).then(function (r) {
      return (r[0] || r[1]) ? tryN(n + 1, guard + 1) : stem + "." + ext;
    });
  }
  return tryN(1, 0);
}
// «Волна» как у tools/aud_prep.py: моно, RMS по 128 корзинам, нормировка по 95-му перцентилю, 0..31.
function audioWave(buf) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return Promise.reject(new Error("нет Web Audio"));
  const ac = new AC();
  return new Promise(function (res, rej) { ac.decodeAudioData(buf, res, rej); }).then(function (ab) {
    const n = 128, nch = ab.numberOfChannels, len = ab.length, ch = [];
    for (let c = 0; c < nch; c++) ch.push(ab.getChannelData(c));
    const step = Math.max(1, Math.floor(len / (n * 4000)));   // ≤ ~0,5 млн отсчётов — быстро и на длинных
    const env = [];
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * len / n), b = Math.max(Math.floor((i + 1) * len / n), a + 1);
      let s = 0, k = 0;
      for (let j = a; j < b && j < len; j += step) {
        let v = 0; for (let c = 0; c < nch; c++) v += ch[c][j];
        v /= nch; s += v * v; k++;
      }
      env.push(Math.sqrt(s / (k || 1)));
    }
    const sorted = env.slice().sort(function (x, y) { return x - y; });
    const ref = sorted[Math.min(n - 1, Math.floor(n * 0.95))] || Math.max.apply(null, env) || 1;
    return { dur: ab.duration, peaks: env.map(function (v) { return Math.min(31, Math.round(v / ref * 31)); }) };
  }).then(function (r) { try { ac.close(); } catch (e) {} return r; },
    function (e) { try { ac.close(); } catch (e2) {} throw e; });
}
function bytesToB64(u8) {
  let bin = "";
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64ToBytes(b64) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
function b64EncodeUtf8(s) { return bytesToB64(new TextEncoder().encode(s)); }
function b64DecodeUtf8(b) { return new TextDecoder("utf-8").decode(b64ToBytes(b)); }
function pickExt(file) {
  const t = (file.type || "").toLowerCase();
  if (t === "image/jpeg") return "jpg";
  if (t === "image/png") return "png";
  if (t === "image/gif") return "gif";
  if (t === "image/webp") return "webp";
  const m = /\.(jpe?g|png|gif|webp)$/i.exec(file.name || "");
  return m ? m[1].toLowerCase().replace("jpeg", "jpg") : "";
}
function mimeOf(ext) {
  return ext === "jpg" ? "image/jpeg" : ext === "png" ? "image/png"
    : ext === "gif" ? "image/gif" : ext === "webp" ? "image/webp" : "application/octet-stream";
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
}

function injectStyles() {
  if (document.getElementById("ze-style")) return;
  const st = document.createElement("style");
  st.id = "ze-style";
  st.textContent =
    "html.ze-lock,html.ze-lock body{overflow:hidden!important;}" +
    "#ze-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;" +
      "background:#1e1e1e;color:#e6e6e6;font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;}" +
    "#ze-root .ze-bar{display:flex;align-items:center;gap:.5em;padding:.55em .8em;" +
      "background:#2a2a2a;border-bottom:1px solid #000;flex:0 0 auto;}" +
    "#ze-root .ze-title{font-weight:600;letter-spacing:.02em;}" +
    "#ze-root .ze-spacer{flex:1 1 auto;}" +
    "#ze-root .ze-imgbar{display:flex;flex-wrap:wrap;align-items:center;gap:.5em;padding:.45em .8em;" +
      "background:#242424;border-bottom:1px solid #000;flex:0 0 auto;font-size:.92em;}" +
    "#ze-root .ze-fm-toggle{font:inherit;font-weight:600;background:none;border:0;color:#e6e6e6;" +
      "cursor:pointer;padding:0;white-space:nowrap;flex:0 0 auto;}" +
    "#ze-root .ze-fm-toggle:hover{color:#fff;}" +
    "#ze-root .ze-fm-sum{color:#9a9a9a;font-family:ui-monospace,Consolas,monospace;font-size:.9em;" +
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;min-width:0;}" +
    "#ze-root .ze-fm{background:#242424;border-bottom:1px solid #000;flex:0 0 auto;font-size:.92em;" +
      "padding:.55em .9em .7em;max-height:56vh;overflow:auto;}" +
    "#ze-root .ze-fm .ze-imgbar{background:transparent;border-bottom:0;border-top:1px solid #3a3a3a;" +
      "padding:.5em 0 0;margin-top:.55em;}" +
    "#ze-root .ze-fm-grid{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.4em .7em;" +
      "align-items:center;max-width:780px;}" +
    "#ze-root .ze-fm-lbl{color:#9a9a9a;justify-self:end;white-space:nowrap;}" +
    "#ze-root .ze-fm-lbl b{color:#e0a0a0;margin-left:.12em;font-weight:600;}" +
    "#ze-root .ze-fm-f{font:inherit;background:#1b1b1b;color:#e6e6e6;border:1px solid #555;" +
      "border-radius:5px;padding:.32em .5em;width:100%;box-sizing:border-box;}" +
    "#ze-root .ze-fm-f:disabled{opacity:.55;cursor:default;}" +
    "#ze-root .ze-fm-more{max-width:780px;margin-top:.6em;}" +
    "#ze-root .ze-fm-moretoggle{font:inherit;background:none;border:0;color:#7db4ff;cursor:pointer;" +
      "padding:0;text-decoration:underline;font-size:.95em;}" +
    "#ze-root .ze-fm-moretoggle:hover{color:#a9ccff;}" +
    "#ze-root .ze-fm-rest{width:100%;box-sizing:border-box;margin-top:.4em;background:#1b1b1b;" +
      "color:#e6e6e6;border:1px solid #555;border-radius:5px;padding:.4em .55em;resize:vertical;" +
      "font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;}" +
    "#ze-root .ze-imglabel{color:#9a9a9a;}" +
    "#ze-root .ze-imgname{color:#d8d8a0;font-family:ui-monospace,Consolas,monospace;}" +
    "#ze-root .ze-imgsep{align-self:stretch;width:1px;background:#444;margin:.1em .35em;}" +
    "#ze-root .ze-inslist{display:flex;flex-wrap:wrap;gap:.4em;align-items:center;}" +
    "#ze-root .ze-insempty{color:#777;}" +
    "#ze-root .ze-thumb{height:28px;width:auto;max-width:56px;object-fit:cover;border-radius:3px;" +
      "vertical-align:middle;margin-right:.35em;background:#222;}" +
    "#ze-root .ze-spllist{display:flex;flex-wrap:wrap;gap:.4em;align-items:center;}" +
    "#ze-root .ze-audlist{display:flex;flex-wrap:wrap;gap:.4em;align-items:center;}" +
    "#ze-root .ze-inschip{display:inline-flex;align-items:center;gap:.4em;background:#2f2f2f;" +
      "border:1px solid #444;border-radius:5px;padding:.12em .55em;}" +
    "#ze-root .ze-inschip code{color:#d8d8a0;font-family:ui-monospace,Consolas,monospace;}" +
    "#ze-root .ze-insnew{color:#9bd39b;font-size:.85em;}" +
    "#ze-root .ze-link{background:none;border:0;color:#7db4ff;cursor:pointer;font:inherit;" +
      "font-size:.9em;padding:0;text-decoration:underline;}" +
    "#ze-root .ze-link:hover{color:#a9ccff;}" +
    "#ze-root .ze-link:disabled{opacity:.5;cursor:default;}" +
    "#ze-root .ze-btn{font:inherit;color:#e6e6e6;background:#3a3a3a;border:1px solid #555;" +
      "border-radius:5px;padding:.35em .9em;cursor:pointer;}" +
    "#ze-root .ze-btn:hover{background:#454545;}" +
    "#ze-root .ze-btn:disabled{opacity:.5;cursor:default;}" +
    "#ze-root .ze-primary{background:#2d6cdf;border-color:#2d6cdf;color:#fff;}" +
    "#ze-root .ze-primary:hover{background:#3a78ea;}" +
    "#ze-root .ze-body{flex:1 1 auto;min-height:0;display:flex;}" +
    "#ze-root .ze-text{flex:1 1 auto;width:100%;border:0;resize:none;outline:none;" +
      "background:#1e1e1e;color:#e6e6e6;padding:1em 1.1em;" +
      "font:14px/1.6 ui-monospace,SFMono-Regular,Consolas,'Liberation Mono',monospace;" +
      "tab-size:2;white-space:pre-wrap;}" +
    "#ze-root .ze-prev{flex:1 1 auto;width:100%;border:0;background:#fff;}" +
    "#ze-root .ze-status{flex:0 0 auto;min-height:1.2em;padding:.3em .9em;background:#2a2a2a;" +
      "border-top:1px solid #000;font-size:.86em;color:#9bd39b;}" +
    "#ze-root .ze-status.ze-err{color:#ff8a8a;}" +
    "#ze-root .ze-hidden{display:none!important;}" +
    "#ze-pop{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;" +
      "justify-content:center;background:rgba(0,0,0,.5);}" +
    "#ze-pop .ze-pop-card{max-width:420px;margin:1em;background:#fff;color:#222;border-radius:10px;" +
      "padding:1.3em 1.5em;box-shadow:0 12px 40px rgba(0,0,0,.35);" +
      "font:15px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;}" +
    "#ze-pop p{margin:0 0 .7em;}" +
    "#ze-pop .ze-pop-row{display:flex;gap:.6em;justify-content:flex-end;margin-top:1em;}" +
    "#ze-pop .ze-btn{font:inherit;border-radius:6px;padding:.4em 1em;cursor:pointer;border:1px solid #bbb;background:#f3f3f3;color:#222;}" +
    "#ze-pop .ze-primary{background:#2d6cdf;border-color:#2d6cdf;color:#fff;}" +
    "#ze-pop .ze-wait-retry{color:#b26a00;font-weight:600;}" +
    "#ze-pop .ze-login-row{margin:.5em 0;}" +
    "#ze-pop .ze-login-row input{width:100%;box-sizing:border-box;font:inherit;padding:.45em .6em;" +
      "border:1px solid #bbb;border-radius:6px;background:#fff;color:#222;}" +
    "#ze-pop .ze-login-msg{min-height:1.1em;color:#b00;font-size:.9em;}" +
    "#ze-pop .ze-hidden{display:none!important;}" +
    "#ze-pop .ze-wait-card .ze-wait-sec{font-weight:700;font-variant-numeric:tabular-nums;}" +
    "#ze-pop .ze-wait-card .ze-wait-note{color:#b00;font-size:.9em;}";
  document.head.appendChild(st);
}
