# imyavel / yaniktoim — карта проекта

> **Входной документ.** Единственная каноничная копия — здесь, в репо `yaniktoim/PROJECT.md`
> (на github и локально). Описывает **актуальную** структуру: миграция корпуса на ZML и
> сборка CMS **завершены**, режим живой (правки идут на боевой сайт). Это карта, не лог.
> История «как пришли» — `roadmap_cms.md` (+ `_archive.md`) в корне репо: для «почему», не «что делать».

## Запуск с чистого компа
Весь проект (сайт + движок + воркер + спека формата + руководство) лежит в **одном репо `yaniktoim`**.
1. `git clone https://github.com/imyavel/yaniktoim` — получаешь `docs/` (сайт) и `cms-revival/` (исходники движка).
2. Поставить среду: **node**, **python** (+`pypdf`,`pymupdf`,`Pillow`), **pagefind**, **wrangler**, **Chrome**.
3. `cd cms-revival/worker && npm i` (его `node_modules` в git не хранится).
4. Готово к работе: правка ZML, пересборка вью, локальная отладка, push.
- **Редеплой воркера** требует свежего `CLOUDFLARE_API_TOKEN` (даёт оператор); правка/сборка/пуш **сайта** его не требуют.
- Соседние сайты (`zohar-sulam`, `imyavel.github.io`) — отдельные репо, клонируются рядом по желанию (нужны только для общего `push.bat`).

## Где что
Один репо `yaniktoim` = весь проект: `docs/` (сайт; Pages: ветка `main`, отдаёт **только** `/docs`) +
`cms-revival/` (исходники движка) + `PROJECT.md`/roadmap'ы/`tools/`/`manifest.json`. Всё вне `docs/`
живёт в репо и видно на github.com, но на публичный сайт не попадает.

---

# Сайт — `yaniktoim/docs/`
Корпус из **356 статей** (проза и стихи), https://imyavel.github.io/yaniktoim/ . Источник истины контента —
**ZML** (свой текстовый формат). У каждой статьи ОДИН публичный адрес `art/NNN.html` (ZML-рендер с полным
OG, индексируется). Вид — 5 ZML-тем + «оригинал (старый html)» как 6-й дизайн — выбирается рантайм-
резолвером из **общего** `display.json` (вид сайта един для всех) **без пересборки**. Правка — прямо на
сайте, **постоянного логина нет**: «Управление» внизу главной (модальное окно входа) → админка; на статье
«✎ Править» видна всем и по клику запрашивает вход; сессия эфемерная (по выходу стирается). Правка →
коммит в репо через Cloudflare Worker; правивший пишется в подвал статьи («Редакция: <ник>»).

- **`art/`** — корпус: на статью `<id>.zml` (источник) → `<id>.html` (единый рендер-контейнер).
  Вход «old»-варианта — `cms-revival/legacy_html/<id>.html` (архив старого LLM-html).
- **`img/`** — картинки (~218): обложки статей, `[img]` в тексте, обложки спойлеров `[spl="…"]`; грузятся из
  редактора тем же коммитом, что и статья (имена `<art>.<ext>` / `<art>_N.<ext>`), при «Удалить» файл остаётся.
- **`audio/`** — записи блока `[aud]` (SPEC §2.8): `<art>_N.mp3` + «волна» `<art>_N.json`; готовит `tools/aud_prep.py` (ffmpeg), кладутся офлайн. Плеер — `ya-aud.js` + `ya-aud.css` (hand-maintained в `docs/`, подключает рендер первым `[aud]` статьи; при правке поднять `AUD_VERSION` в `render.js` и пересобрать статьи с `[aud]`).
- **`config/`** — состояние CMS: `structure.json` (разделы/порядок/статусы), `display.json` (**единственный, общий** вид «дизайн+ширина» + правила по разделам/типам; дизайн включает «old»), `audit.json` (журнал правок «кто/когда/что» — пишет worker тем же коммитом, читает кнопка «Журнал» в админке; в репо, открыто). `forced_views.json`/`default_view` **упразднены** (один URL, вид резолвится рантаймом; пер-статейный override — `frontmatter.theme`).
  ↳ **Контракт через репо:** `structure.json` в рантайме читает заглавная домена `imyavel.github.io/index.html` (счётчик «N статей в M разделах», тот же origin) — при смене его схемы (`articles[].status`, `sections[].archived`) проверить этого потребителя.
- **`editor/`**, **`themes/`** — **производные** (синкаются из `cms-revival/` сборкой `build_views.mjs`; руками не править).
- **CMS-клиент** (hand-maintained прямо в `docs/`): `ze-core.js` (движок правки + модальное окно входа `loginModal`/`ensureFreshSession`; «Сохранить» → авто-возврат на статью, без диалога) ·
  `ya-edit.js` (статья; «✎ Править» видна всем, вход по клику, проставляет `editor:<ник>`) · `ya-struct.js` (структура+создание) · `ya-songs.js` (песни) · `ya-auth.js` (кнопка «Управление» → вход → `admin.html`). Админка (`admin.html`): общий дизайн + «Журнал» + «Закрыть» (стирает сессию). Переключение вида (5 тем + «old») целиком в boot-скрипте шаблона (зеркало `resolveDisplay` по общему `display.json`).
- **Страницы:** `index.html` · 7 разделов (`best` Избранное · `dreamon` · `cyberson` · `dabudet` · `confront` · `shoshana` · `other`) ·
  `songs/` («Песнь Ступеней») · `admin.html` · `structure.html` · `search.html` · `privacy.html`.
- **`zml/SPEC.md`** — публичная копия спеки. **`guide/rukovodstvo.pdf`** — руководство (A4). **`pagefind/`** — индекс поиска.

# Движок — `yaniktoim/cms-revival/` (исходники, в репо)
- **`zml3/SPEC.md`** — канон формата ZML. Публичная копия — `docs/zml/SPEC.md` (копировать вручную при правке спеки).
- **`editor/`** — `render.js` (+ `verse_split.js`, `faw_markup.js`, шаблоны `data/template_*.html`) и сборщики.
  `node cms-revival/editor/build_views.mjs [id…]` рендерит `.zml`→`art/NNN.html` (читает `cms-revival/legacy_html/` для «old»-оверлея) И синкает render+шаблоны+темы в `docs/`. OG/индексация — в `template_view.html`.
  Раздел статьи берётся из `manifest.json`, а для статей, созданных на сайте (их там нет, напр. `38K`, `6A9`), — из
  `docs/config/structure.json`. Открытый текст `[spl]` в `.zml` (ручная правка) сборщик кодирует на месте.
  Тот же `render.js` крутится в браузерном редакторе → паритет байт-в-байт, без дрейфа.
- **`themes/`** — 5 CSS-тем (`A_editorial`,`B_manuscript`,`swiss`,`cyberpunk`,`ar_deco`) — единственный источник (`docs/themes/` производный).
- **`worker/`** — Cloudflare Worker `yaniktoim-auth.imyavel.workers.dev`: логин (HMAC-сессия, TTL 12 ч) ·
  `/api/save` · `/api/commit` · `/api/settings` (всегда **глобальный** `display.json`, пишет любой admin; per-user KV упразднён) ·
  `/api/redeploy` (editor/admin: пустой коммит → перезапуск деплоя Pages, когда тот упал; см. ниже) · users/promote.
  Каждая мутация (`save`/`commit`/`settings`) тем же коммитом дописывает запись в `docs/config/audit.json` (журнал). Секреты (`GH_TOKEN`,`SESSION_SECRET`,`ADMIN_BOOTSTRAP`) —
  в Cloudflare (`wrangler secret`), **не в репо**. Учётки/хеши — в KV `USERS` (3 admin). Тесты: `cd cms-revival/worker && node test_commit.mjs`.
- **`guide_build/`** — источник руководства: `guide.html` + `build_pdf.py` → `guide.pdf`, затем `cp guide.pdf ../../docs/guide/rukovodstvo.pdf`.
- **`config/`**, **`plans/`** — конфиги/планы. **`zml1/`** — исходная спека формата (референс, не канон) и `demo.zml` для стендов `editor/build.mjs` и `themes/gallery.mjs`.

## Как править, собирать, деплоить
- **Правка на сайте**: статья — ✎ на `art/NNN.html`; структура/новая статья — `structure.html` (admin); песни — `songs/index.html`. Всё → Worker → коммит (Worker пишет `NNN.html`).
- **Добавление статьи**: `add_art.md` (ZML-конвейер: пишем `.zml`, регистрируем, рендерим) или прямо на сайте (`structure.html`). `add_art_roza.md` — разовая процедура «Роза Мира» (выполнена; драйвер `.batch/roza/`).
- **Пересборки**: вью+синк — `node cms-revival/editor/build_views.mjs`; песни — правка `docs/songs/index.zml` (руками или в редакторе на сайте) + `build_songs.mjs`;
  поиск+sitemap — `reindex.bat` (перед каждым push); руководство — `cms-revival/guide_build/build_pdf.py`.
- **Локальная отладка**: превью `preview_*` (конфиг `zml-preview`, порт 8099) или `viewshots.py` → JPEG. Вёрстку отлаживать **локально ПЕРЕД push**.
- **Деплой**: `imyavel/push.bat` (reindex + commit + push трёх репо). Воркер: `cd cms-revival/worker && wrangler deploy` (нужен токен).
- **Отказоустойчивость деплоя** (после правки на сайте): окно ожидания `ze-core.waitForDeploy` не ждёт бесконечно —
  читает реальный статус деплоя Pages для sha правки через **публичный** GitHub API (репо открытый, без токена) и при
  провале/зависании перезапускает деплой через `worker /api/redeploy` (пустой коммит). До **10** попыток со счётчиком в
  окне, затем состояние fail (правка в репо, появится по Ctrl+R). Причина: Pages иногда роняет `syncing_files`
  («Deployment failed, try again later») при гонке частых пушей — см. «Ловушки и правила корпуса» ниже.

---

# Роадмапы Зоар-ссылок — ВЫПОЛНЕНЫ И В ЖИВОМ (2026-06-24)
- **`enrich_zohar.md`** (Фаза 1) — инфраструктура. ВЫПОЛНЕНА: `zohar-sulam` в живом (`52e87fa`).
- **`enrich_zohar_unify.md`** (Фаза 2) — унификация ссылок + новый формат анкора. **ВЫПОЛНЕНА, В ЖИВОМ**
  (`caa1a04`→`2be816d`): анкор «Книга Зоар, ‹глава›, ‹статья›[, § NN]» (глава **akdama → «Предисловие»**;
  § и `#p`-якорь — только при явном параграфе; `{глава|N}` без §); 126 правок в корпусе (118 структурных
  + 8 safe-TEXT); SPEC + guide/PDF обновлены; 0 битых анкоров. Журнал решений — `enrich_zohar_unify.md` §7–8.
  - **НЕ продолжать как «ожидающую».** Остались лишь ОПЦИОНАЛЬНЫЕ отдельные проходы (инструменты в `enrich_unify/`):
    ① прозовый TEXT-класс — 15 мест, где ссылка вшита в авторский текст, авто-замена рвёт прозу (ворклист — §4 отчёта `enrich_unify/report.html`);
    ② сверка/замена цитат с нашим переводом (корзина C; `cite_compare.py` → `cite_rows.json`, ~29 кандидатов; решено НЕ делать сейчас);
    ③ статья **06I** намеренно исключена из обработки (`enrich_unify/exclude.txt`) — не «чинить».

# Инварианты и правила
- **Один публичный URL** `art/NNN.html` на статью; `.view.html` упразднён и удалён (внешние ссылки на него не сохраняются). Вид (5 тем + «old») резолвится рантаймом — `display.json`/`frontmatter.theme` меняются без пересборки корпуса.
- **`docs/index.html` и `docs/<slug>/index.html` — ПРОИЗВОДНЫЕ** от `cms-revival/editor/data/template_index.html` / `template_section.html`: их перезаписывает и `build_index.mjs`, и worker при любом сохранении структуры (`/api/commit`). Править ТОЛЬКО шаблон, затем `build_views.mjs` (синк в `docs/editor/data/*.tpl` — его читает браузерный редактор) + `build_index.mjs`. Правка `docs/index.html` руками живёт до первого сохранения структуры и молча пропадает.
- 356 статей, 0 ошибок рендера; **пересборка идемпотентна** — `build_views.mjs` не меняет уже отрендеренные/правленные файлы (проверять `git diff docs/` = пусто).
  Допустимое исключение — косметика «old»-оверлея у статей, сохранённых с сайта: браузер сериализует `<template id="legacy-render">`
  иначе (`open=""`, `—` вместо `&mdash;`); сборка возвращает каноничный вид, на отображение это не влияет.
- **Текст спойлеров `[spl]` не хранится открытым** ни в `.html` (base64 в `data-spl`, раскрытие JS по клику), ни в `.zml`
  (`[spl]~b64:…[/spl]`): так его не индексируют поисковики. Кодек — `encodeSpoilers`/`decodeSpoilers` в `render.js`;
  редакторы сайта раскрывают при открытии и кодируют при сохранении, `build_views.mjs` кодирует забытые открытые. Подробно — SPEC §3.1.
- Файлы вида `<name>_NNN.ext` не править в-месте: копия `_NNN+1`.
- Правки — на живой сайт через `push.bat`, отладка вёрстки — всегда локально до выката.
- **Старый конвейер proza.ru→html→ZML УСТАРЕЛ и НЕ ИСПОЛЬЗУЕТСЯ.** Корпус
  сконвертирован один раз; `legacy/` удалён (2026-11-27, в истории git), `cms-revival/convert/html_to_zml.py`
  оставлен лишь как исторический референс. Любые новые статьи, правки и **исправления багов
  конвертации** делаются ТОЛЬКО прямой правкой `.zml` + `build_views.mjs`. Чинить сам
  конвейер не нужно.

# Ловушки и правила корпуса
- **Поиск (Pagefind 1.5.2):** после добавления/правки статей — `reindex.bat` ПЕРЕД `push.bat` (push.bat сам индекс НЕ пересобирает). Поле поиска — только на `docs/index.html`; статьи индексируются, но их inline-вёрстку не трогаем.
- **Скорость деплоя ∝ числу файлов в `docs/`, не размеру правки:** GitHub Pages на каждый коммит передеплоивает весь сайт целиком (коммит на 1 файл — 508 с, на 300 — 39 с; дельту не синкает). Поэтому `reindex.bat` и `push.bat` СТИРАЮТ индекс перед сборкой (`if exist docs\pagefind rmdir /s /q docs\pagefind` перед `pagefind --site docs`) — **wipe не убирать**: иначе старые хеш-фрагменты Pagefind копятся сиротами (за ~12 переиндексаций `docs/pagefind/` распух 414→2038 файлов). Здоровье индекса: `ls docs/pagefind/*.pf_meta` = ровно 1. Воркер (правка с сайта) поиск НЕ переиндексирует → поиск по такой статье устаревает до следующего локального `reindex.bat`+push (норма). Структурная альтернатива при упоре в число файлов — Cloudflare Pages (заливка по хешу).
- **Гонка пуша с воркером:** `git push` может прилететь `! [rejected] (fetch first)` — Cloudflare-воркер `yaniktoim-auth` закоммитил правку с живого сайта (`cms: edit <ART> — <ник>`, меняет `art/<ART>.zml`+`.html`+`config/audit.json`). Лечение: `git fetch` → `git rebase origin/main`. Авто-merge `<ART>.html` обычно без конфликта, НО опускает `<template id="legacy-render">` (оверлей «old») → после ребейза **обязательно пересобрать статью**: `node cms-revival/editor/build_views.mjs <ART>` (контент берётся из воркер-версии `.zml`), затем reindex/sitemap → `git commit --amend` → push. `audit.json` воркера конфликта не даёт.
- **«Иван Иванович» в колофоне** = намеренная метка ИИ (И.И. = ИИ, «собрано ИИ, ручных правок не было»), НЕ забытый плейсхолдер — не «чинить» и не флагать в ревью/аудите; реальный `fm.editor` перезаписывает её при правке через CMS.
- **Прод под `/yaniktoim/`, локальный превью корнем `/`:** баги резолвинга путей невидимы локально и вылезают только на проде. Динамический `import()` в классических скриптах (`ya-edit.js`/`ya-songs.js`) резолвится от URL самого скрипта, а не документа — держать `modUrl(p)=new URL(p, document.currentScript.src)`. Правки таких скриптов проверять под РЕАЛЬНОЙ раскладкой: junction `<tmp>/yaniktoim`→`docs` + `python -m http.server` → открыть `…/yaniktoim/art/<id>.html`. Скрипты без `?v` — после деплоя нужен hard-refresh (Ctrl+F5).
- **YouTube-ссылки — только чистый 11-значный ID**, без трек-хвостов (`?si=`, `&pp=`, `?feature=`); допустимы `youtu.be/<ID>`, `watch?v=<ID>`, `embed/<ID>` (для плеера — `?autoplay=1&rel=0`); `m.youtube.com` → `www.youtube.com`. Оператор чистит хвосты осознанно.
- **Стихи — одна колонка по центру** (`.poem { text-align: center }`); двухколоночные варианты (пары строф, 5+5 с центральной линией, hr-разделители) отвергнуты оператором после многих итераций — при разговоре о «колонках/линии посередине» переспрашивать. Шрифт стихов — по README (Book Antiqua).

# Активные роадмапы
- [`roadmap_spl_multiline.md`](roadmap_spl_multiline.md) — **в работе:** многострочный `[spl]` (переносы строк в стихах),
  остаток шагов и ловушки — в файле.
- [`roadmap_verse_linebreaks.md`](roadmap_verse_linebreaks.md) — вычистка остаточных
  повреждений переносов строк от старого конвейера: **Bug A** (склейка белого стиха в
  «оригинальном html», источник истины — proza.ru) и **Bug B** (зафлужение пустыми
  строками при html→zml). Эталоны 1AH/1BA исправлены; корпусный sweep — по чеклисту в файле.

# Legacy / не для работы
- **Удалено 2026-11-27** (лежит в истории git): `legacy/` (конвейер proza.ru→LLM→html) · `docs/proza-design/` (опыты вёрстки) ·
  скретч `.batch/` (кроме `roza/`), `_history_1AT/`, `wave2_*`, `music_*`, `.batch_music_*`, `yaniktoim.txt`, `docs/{check,fix}_order.py`,
  `docs/main_text.txt`, `docs/order_change.md` · в `cms-revival/`: `zml2/`, `cms-superseded/`, `design_review/`, `editor/*.bak` и
  генератор песен `convert/gen_songs_zml.py` с `.batch/songs_data.json` (страница песен ведётся в `index.zml` руками —
  генератор её перезаписал бы).
- Оставлено для справки: `cms-revival/zml1/` (нужен стендам), `cms-revival/convert/*.py` (миграционные, могут иметь
  хардкод-пути), `.batch/roza/`, `enrich_unify/`, отчёты `enrich_zohar*.md`, `zohar_quotes_check.md`.
- **Не в git** (регенерируемое/тяжёлое, см. `.gitignore`): `node_modules/`, `.wrangler/`, `__pycache__/`, `cms-revival/recon/` (~145M скриншотов Ф1),
  `cms-revival/convert/out*` (дубль `docs/art`), `raw/` (оригиналы proza.ru), `_viewshots/` (контейнерный скретч).
