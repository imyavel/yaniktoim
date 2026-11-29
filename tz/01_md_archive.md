Ты - разработчик.

# ТЗ 01 (yaniktoim): исторические md → `archive/`, закрытие роадмапа «[mus] → песни»

## Цель
В репо накопились исторические md (завершённые роадмапы, планы, заметки миграции). Оператор решил перенести их в архив,
чтобы в корне и рабочих папках остались только действующие документы. Удалять нельзя — `PROJECT.md` оставил их «для справки».

## Репозиторий
`C:/Users/Administrator/imyavel/yaniktoim` (GitHub `imyavel/yaniktoim`, ветка `main`). Перед работой — `git pull --rebase`
через обёртку (ниже). Точка входа проекта — `PROJECT.md`.

## Что сделать
1. `git mv` ровно этих 19 файлов в `archive/` с сохранением относительного пути (`archive/<прежний путь>`):
   - корень: `add_art_roza.md`, `enrich_zohar.md`, `enrich_zohar_changes.md`, `enrich_zohar_unify.md`, `roadmap_cms.md`,
     `roadmap_cms_archive.md`, `roadmap_url_unification.md`, `zohar_quotes_check.md`;
   - `cms-revival/convert/`: `_autonomous_plan_20260612.md`, `audit_generalizability_001.md`, `operator_decisions_001.md`,
     `operator_decisions_002.md`, `term_investigation_001.md`, `visual_tail_review_001.md`;
   - `cms-revival/plans/`: все 5 md (`admin_display_PLAN.md`, `roadmap_1_base_DONE.md`, `roadmap_2_content-mgmt_PLAN.md`,
     `roadmap_3_freeze.md`, `roadmap_designexp_zml2-themes_FROZEN.md`); опустевшую `cms-revival/plans/` не оставлять, если в ней
     ничего больше нет (проверь `git ls-files cms-revival/plans`).
   **Не трогать**: `enrich_unify/report.md` (артефакт инструментов `enrich_unify/`), рабочие md (`PROJECT.md`, `README.md`,
   `add_art.md`, SPEC'и, `THEME_CONTRACT.md`, README в `cms-revival/`, `worker/`, `docs/themes/`), `roadmap_verse_linebreaks.md` (активный).
2. Поправить все ссылки на перенесённые файлы: `git grep -n` по каждому имени (без расширения тоже) во всём репо, кроме
   `docs/pagefind/` и самих перенесённых файлов. Известные места: `PROJECT.md`, `README.md`, `cms-revival/README.md`,
   `cms-revival/zml3/SPEC.md` + её публичная копия `docs/zml/SPEC.md` (держать идентичными), комментарий в `docs/ya-edit.js`,
   `tools/add_artid_search.py`, `.batch/roza/roza_run.py`, `cms-revival/editor/md2report.py`, `cms-revival/convert/html_to_zml.py`.
   Внутренние ссылки между перенесёнными файлами (относительные пути) — поправить так, чтобы они работали из нового места.
   Если путь используется кодом (чтение/запись файла, а не комментарий) — поправь путь и убедись, что скрипт не сломан
   (`python -X utf8 -m py_compile <файл>`; запускать сами конвейеры не нужно).
3. `PROJECT.md`: в разделе «Legacy / не для работы» — одна строка: исторические md лежат в `archive/` (структура путей сохранена);
   упоминания перенесённых файлов в тексте — на новые пути. В шапке строку «История “как пришли” — `roadmap_cms.md` …» — на
   `archive/roadmap_cms.md`.
4. Закрыть задачу «[mus] → Песнь Ступеней»: удалить `roadmap_mus_songs.md` и его пункт в `PROJECT.md` «Активные роадмапы».
   В `PROJECT.md` (раздел «Инварианты и правила», рядом с правилами про песни/`add_art.md`) добавить строку-решение:
   «Автодобавление `[mus]` в «Песнь Ступеней» при сохранении статьи — **не делать** (решение оператора 2026-11-29);
   галерею выравнивает агент: `cms-revival/editor/songs_drift.mjs` + `add_art.md` §5.»
   Открытые предложения из этого роадмапа ведущий перенёс в `C:/Users/Administrator/imyavel/imyavel.github.io/plan.md` — их не дублировать.
5. Сайт (`docs/`) этой задачей не меняется: `git diff --stat` не должен содержать путей под `docs/`, кроме `docs/zml/SPEC.md`
   и `docs/ya-edit.js` (только комментарий). Если `docs/ya-edit.js` меняется — только текст комментария, байт-в-байт остальное.

## Критерии готовности
- `git ls-files '*.md'` вне `archive/`: только рабочие + `roadmap_verse_linebreaks.md` + `enrich_unify/report.md` + `tz/*.md`.
- `git grep` по именам 19 файлов вне `archive/` и `docs/pagefind/` — каждое вхождение указывает на `archive/…` (приложи вывод).
- `cmp cms-revival/zml3/SPEC.md docs/zml/SPEC.md` — идентичны.
- `git log --follow archive/roadmap_cms.md` показывает прежнюю историю (перенос — через `git mv`, без правки содержимого в том же
  коммите, если правишь ссылки внутри перенесённых файлов — отдельным вторым коммитом).
- Commit(ы) + push в `main`. Воркер сайта коммитит правки с живого сайта (`cms: …`): при отказе push — `git fetch` +
  `git rebase origin/main`; если ребейз задел `docs/art/*.html`, пересобрать задетые статьи
  `C:/Users/Administrator/SecureNet-Relay/installer/payload.local/node.exe cms-revival/editor/build_views.mjs <ART>` и `--amend`.

## Правила
- Сетевой git/gh — только `powershell -NoProfile -File "$HOME/ops/codex/github/gh-run.ps1" -Account imyavel <команда>`.
- Сообщения коммитов — по-русски, в конце строка `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ничего, кроме перечисленного, не менять; найдёшь ещё «лишние» md — не трогай, перечисли в отчёте.

## Отчёт
`C:/Users/Administrator/imyavel/yaniktoim/tz/01_md_archive_report.md`: что перенесено, какие ссылки поправлены (файл:строка),
sha коммитов, вывод проверок, что не удалось — прямо. Отчёт коммитить вместе с правкой.
