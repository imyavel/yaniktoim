# Отчёт по ТЗ 01: исторические md → `archive/`, закрытие роадмапа «[mus] → песни»

Исполнитель — разработчик, 2026-11-29. Результат: **сделано полностью**, исключение одно (`enrich_zohar_changes.html`, см. «Не сделано / на решение»).

## Коммиты
1. `5debe5cc` — `git mv` 19 файлов (содержимое без правок) + правка ссылок вне `archive/` + удаление `roadmap_mus_songs.md` + `PROJECT.md`.
2. Коммит с этим отчётом (`git log -1 -- tz/01_md_archive_report.md`) — правка относительных ссылок внутри `archive/enrich_zohar.md` + отчёт.

Если push потребовал ребейза поверх `cms: …`-коммитов воркера, sha выше могли смениться — актуальные: `git log --oneline -3`.

## Перенесено (`git mv`, путь `archive/<прежний путь>`)
- корень: `add_art_roza.md`, `enrich_zohar.md`, `enrich_zohar_changes.md`, `enrich_zohar_unify.md`, `roadmap_cms.md`,
  `roadmap_cms_archive.md`, `roadmap_url_unification.md`, `zohar_quotes_check.md`;
- `cms-revival/convert/`: `_autonomous_plan_20260612.md`, `audit_generalizability_001.md`, `operator_decisions_001.md`,
  `operator_decisions_002.md`, `term_investigation_001.md`, `visual_tail_review_001.md`;
- `cms-revival/plans/`: `admin_display_PLAN.md`, `roadmap_1_base_DONE.md`, `roadmap_2_content-mgmt_PLAN.md`,
  `roadmap_3_freeze.md`, `roadmap_designexp_zml2-themes_FROZEN.md`. В `git ls-files cms-revival/plans` больше ничего не было,
  пустой каталог удалён.

Удалён: `roadmap_mus_songs.md`.

## Поправленные ссылки (файл:строка, после коммита 1)
- `PROJECT.md:6` — шапка: `archive/roadmap_cms.md` (+ `_archive.md`).
- `PROJECT.md:61` — `cms-revival/plans/` больше нет: «**`config/`** — конфиги (прежние планы `plans/` — в `archive/cms-revival/plans/`)».
- `PROJECT.md:65` — `archive/add_art_roza.md`.
- `PROJECT.md:80,81,84` — `archive/enrich_zohar.md`, `archive/enrich_zohar_unify.md` (×2).
- `PROJECT.md:113–114` — новое правило в «Инварианты и правила» (последний пункт раздела, рядом с правилом о добавлении статей):
  автодобавление `[mus]` — **не делать** (решение оператора 2026-11-29), галерею выравнивает агент: `songs_drift.mjs` + `add_art.md` §5.
- `PROJECT.md` «Активные роадмапы» — пункт `roadmap_mus_songs.md` удалён.
- `PROJECT.md:140–142` (Legacy) — из «Оставлено для справки» убраны `enrich_zohar*.md`/`zohar_quotes_check.md`; добавлена строка:
  исторические md — в `archive/` (структура путей сохранена).
- `README.md:20` — `archive/roadmap_cms.md`, `archive/roadmap_cms_archive.md`.
- `cms-revival/README.md`: строка таблицы `plans/` убрана (папки нет); `:56–57` — фраза, что `plans/` и `convert/*.md`
  перенесены в `archive/cms-revival/`; `:60,61,64,65` — пути роадмапов `archive/cms-revival/plans/…`; `:96–97` — «(ныне `archive/cms-revival/plans/`)».
- `cms-revival/zml3/SPEC.md:9,856` и `docs/zml/SPEC.md:9,856` — `imyavel/roadmap_cms.md` (Статусы 06-09…06-10) →
  `archive/roadmap_cms_archive.md`: эти «Статусы» фактически лежат в `_archive.md` (grep `06-09`: 7 вхождений там, 0 в `roadmap_cms.md`).
- `docs/ya-edit.js:41` — только текст комментария: `archive/roadmap_url_unification.md §70`.
- `tools/add_artid_search.py:8` (docstring) — `archive/roadmap_cms.md`.
- `.batch/roza/roza_run.py:4` (docstring) — `archive/add_art_roza.md`.
- `cms-revival/editor/md2report.py:1` (docstring) и **`:92` (код, путь по умолчанию)** — `archive/enrich_zohar_changes.md`;
  выход пишется рядом с входом (`src.with_suffix(".html")`), т. е. теперь в `archive/enrich_zohar_changes.html`.
- `cms-revival/convert/html_to_zml.py:3` (docstring) — `archive/cms-revival/convert/audit_generalizability_001.md`.
- Сверх известного списка ТЗ (нашлись grep'ом по имени без расширения / в отслеживаемых `.bak`):
  `cms-revival/editor/build_zohar_index.py:1` (`§2.2 archive/enrich_zohar.md`), `cms-revival/editor/scan_zohar_mentions.py:1`
  (`Фаза 2 Зоар-ссылок (archive/enrich_zohar_unify.md)`), `cms-revival/convert/html_to_zml_v2_pre_fnreview.py.bak:3`,
  `cms-revival/convert/html_to_zml_v3_pre_richnum.py.bak:3` — всё docstring'и.
- Внутри архива (коммит 2): `archive/enrich_zohar.md:40(×2),64,66,262,263` — markdown-ссылки на неперенесённые
  `cms-revival/editor/render.js` и `cms-revival/zml3/SPEC.md` из нового места вели бы в `archive/cms-revival/…` →
  `../cms-revival/…`. Ссылки *между* перенесёнными файлами правки не потребовали: структура путей сохранена, а других
  относительных markdown-ссылок в перенесённых файлах нет (`roadmap_1_base_DONE.md:320` `](zml/237.zml…)` был битым и до переноса —
  не трогал; `enrich_zohar.md:302` — шаблон формата в бэктиках, не ссылка).

## Проверки
- `py_compile` (`python -X utf8 -m py_compile`): OK — `tools/add_artid_search.py`, `.batch/roza/roza_run.py`,
  `cms-revival/editor/md2report.py`, `cms-revival/convert/html_to_zml.py`, `cms-revival/editor/build_zohar_index.py`,
  `cms-revival/editor/scan_zohar_mentions.py`; оба `.bak` — `compile()` OK. Созданные проверкой `__pycache__` удалены. Конвейеры не запускались.
- CRLF рабочей копии сохранены (правки через Edit/побайтово; у SPEC после sed — перевыгрузка из индекса).
- `git ls-files '*.md'` вне `archive/` и `docs/pagefind/`:
  ```
  PROJECT.md
  README.md
  add_art.md
  cms-revival/README.md
  cms-revival/themes/THEME_CONTRACT.md
  cms-revival/worker/README.md
  cms-revival/zml1/SPEC.md
  cms-revival/zml3/SPEC.md
  docs/themes/README.md
  docs/zml/SPEC.md
  enrich_unify/report.md
  roadmap_verse_linebreaks.md
  tz/01_md_archive.md
  ```
  (+ этот отчёт `tz/01_md_archive_report.md`).
- `cmp cms-revival/zml3/SPEC.md docs/zml/SPEC.md` — идентичны.
- `git log --follow archive/roadmap_cms.md`:
  ```
  5debe5cc 2026-11-29 Исторические md → archive/, закрыт роадмап [mus] → песни
  ae74d635 2026-09-14 docs: перенос ловушек корпуса из памяти Claude — …
  f009fae0 2026-06-22 revision: удалить .view.html полностью (вместо редирект-заглушек)
  f768b345 2026-06-21 docs: url-unification — PROJECT.md, roadmap_cms, guide(PDF), add_art*, admin
  3dd5a25a 2026-06-21 repo: внести cms-revival (…) + roadmap'ы в репо
  ```
  Все 19 переносов в коммите 1 — 100 % сходства (`git diff --stat -M`: 0 строк изменений).
- `git diff --stat 2aaefd9b HEAD -- docs`: только `docs/ya-edit.js | 2 +-` (одна строка комментария) и `docs/zml/SPEC.md | 4 ++--`.
- `git grep` по 19 именам (с расширением и без) вне `archive/`, `docs/pagefind/` и `tz/01_md_archive.md` (ТЗ перечисляет старые имена) —
  строки, где вхождение указывает на `archive/…`, помечены `ok`:
  ```
  ok  add_art_roza | .batch/roza/roza_run.py:4:CLAUDE.md на время проекта переименован (см. archive/add_art_roza.md) — агенты чистые.
  ok  add_art_roza | PROJECT.md:65:… `archive/add_art_roza.md` — разовая процедура «Роза Мира» …
  ok  audit_generalizability_001 | cms-revival/convert/html_to_zml.py:3:вариант B аудита `archive/cms-revival/convert/audit_generalizability_001.md`).
  ok  audit_generalizability_001 | cms-revival/convert/html_to_zml_v2_pre_fnreview.py.bak:3:вариант B аудита `archive/cms-revival/convert/audit_generalizability_001.md`).
  ok  audit_generalizability_001 | cms-revival/convert/html_to_zml_v3_pre_richnum.py.bak:3:вариант B аудита `archive/cms-revival/convert/audit_generalizability_001.md`).
  ok  enrich_zohar | PROJECT.md:80:- **`archive/enrich_zohar.md`** (Фаза 1) — инфраструктура. …
  ok  enrich_zohar | PROJECT.md:81:- **`archive/enrich_zohar_unify.md`** (Фаза 2) — …
  ok  enrich_zohar | PROJECT.md:84:  … Журнал решений — `archive/enrich_zohar_unify.md` §7–8.
  ok  enrich_zohar | PROJECT.md:142:- **Исторические md** (…, отчёты `enrich_zohar*.md`, `zohar_quotes_check.md`) — в `archive/` (…)
  ok  enrich_zohar | cms-revival/editor/build_zohar_index.py:1:"""§2.2 `archive/enrich_zohar.md` — пересобрать zohar_index.json …
  ok  enrich_zohar | cms-revival/editor/md2report.py:1:"""Мини-конвертер archive/enrich_zohar_changes.md → .html …
  ok  enrich_zohar | cms-revival/editor/md2report.py:92:    src = … else Path("archive/enrich_zohar_changes.md")
  ok  enrich_zohar | cms-revival/editor/scan_zohar_mentions.py:1:"""Фаза 2 Зоар-ссылок (`archive/enrich_zohar_unify.md`) — сканер …
  ok  enrich_zohar_unify | PROJECT.md:81, PROJECT.md:84, cms-revival/editor/scan_zohar_mentions.py:1 (те же строки)
  ok  enrich_zohar_changes | cms-revival/editor/md2report.py:1, :92 (те же строки)
  ok  roadmap_1_base_DONE | cms-revival/README.md:60:1. `archive/cms-revival/plans/roadmap_1_base_DONE.md` — …
  ok  roadmap_2_content-mgmt_PLAN | cms-revival/README.md:61:2. `archive/cms-revival/plans/roadmap_2_content-mgmt_PLAN.md` — …
  ok  roadmap_3_freeze | cms-revival/README.md:64:3. `archive/cms-revival/plans/roadmap_3_freeze.md` — …
  ok  roadmap_designexp_zml2-themes_FROZEN | cms-revival/README.md:65:4. `archive/cms-revival/plans/roadmap_designexp_zml2-themes_FROZEN.md` — …
  ok  roadmap_cms | PROJECT.md:6:> История «как пришли» — `archive/roadmap_cms.md` (+ `_archive.md`): …
  ok  roadmap_cms | README.md:20:| История решений («почему так») | `archive/roadmap_cms.md`, `archive/roadmap_cms_archive.md` |
  ok  roadmap_cms | cms-revival/zml3/SPEC.md:9:по одной в `archive/roadmap_cms_archive.md` (Статусы 2026-06-09…06-10); …
  ok  roadmap_cms | cms-revival/zml3/SPEC.md:856:`archive/roadmap_cms_archive.md` (Статусы 06-09…06-10), …
  ok  roadmap_cms | docs/zml/SPEC.md:9, docs/zml/SPEC.md:856 (те же строки)
  ok  roadmap_cms | tools/add_artid_search.py:8:… See archive/roadmap_cms.md "Открытые задачи".
  ok  roadmap_cms_archive | README.md:20, cms-revival/zml3/SPEC.md:9,856, docs/zml/SPEC.md:9,856 (те же строки)
  ok  roadmap_url_unification | docs/ya-edit.js:41:  // … (archive/roadmap_url_unification.md §70). Снимаем
  ok  zohar_quotes_check | PROJECT.md:142 (та же строка)
  BAD enrich_zohar | enrich_zohar_changes.html:1:…<title>enrich_zohar_changes</title>…
  BAD enrich_zohar | enrich_zohar_changes.html:7:<h1>enrich_zohar — отчёт об изменениях (для приёмки)</h1>
  BAD enrich_zohar | enrich_zohar_changes.html:9:…по итогам автономного прохода по <code>enrich_zohar.md</code>…
  ```
  Имена `_autonomous_plan_20260612`, `operator_decisions_001/002`, `term_investigation_001`, `visual_tail_review_001`,
  `admin_display_PLAN` вне `archive/` не встречаются.

## Не сделано / на решение оператора
- **`enrich_zohar_changes.html`** (корень) — не трогал: это не md, в список 19 файлов не входит, а его текст — вывод `md2report.py`
  из архивного `enrich_zohar_changes.md` (заголовок и упоминание `enrich_zohar.md` — не ссылки, относительно своего md они верны).
  После правки `md2report.py` новая генерация ляжет в `archive/enrich_zohar_changes.html`, а корневой файл станет устаревшим дублем.
  Рекомендация: `git mv enrich_zohar_changes.html archive/` (и в этом случае все 3 «BAD»-строки уйдут в архив) — по «да» оператора.
- Других «лишних» md не нашлось: всё, что осталось вне `archive/`, — рабочие документы, `roadmap_verse_linebreaks.md`, `enrich_unify/report.md` и `tz/`.
  Из прочих исторических артефактов в репо есть `enrich_unify/report.html` (пара к `report.md`, артефакт инструментов) — по ТЗ не трогал.
- Текстовые (не markdown-ссылки) упоминания путей внутри перенесённых документов оставлены как есть: это летопись,
  а относительно своего нового места пути между перенесёнными файлами по-прежнему верны.

## Доработка 01a (ТЗ `tz/01a_md_archive_html.md`, решение ведущего)
- `9a70cdc9` — `git mv enrich_zohar_changes.html archive/enrich_zohar_changes.html`, содержимое без правок (100 % сходства;
  `git log --follow` ведёт к прежней истории, `9c700231`). Корневого `enrich_zohar_changes.html` больше нет; html лежит рядом
  со своим md, туда же по умолчанию пишет `cms-revival/editor/md2report.py`.
- `git grep -n enrich_zohar_changes.html -- ':!archive' ':!docs/pagefind'` — ссылок на корневой путь в коде и документах нет;
  совпадения только в этом отчёте (раздел ТЗ 01 выше описывает состояние до 01a — оставлен как есть). Внутри html старые имена
  не трогал (снимок отчёта). Три строки «BAD» из проверки ТЗ 01 теперь внутри `archive/` — вне архива по 19 именам все вхождения
  указывают на `archive/…`.
- Тем же коммитом, что и этот раздел, в репо добавлен файл ТЗ `tz/01a_md_archive_html.md` (лежал неотслеживаемым; ТЗ 01 ведущий
  коммитил так же).
