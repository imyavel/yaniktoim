Ты - разработчик.

# ТЗ 01a (доработка ТЗ 01): `enrich_zohar_changes.html` → `archive/`

Решение ведущего по вопросу из твоего отчёта: перенести `enrich_zohar_changes.html` из корня в
`archive/enrich_zohar_changes.html` (рядом с его md; туда же теперь пишет `cms-revival/editor/md2report.py` по умолчанию).

1. `git mv enrich_zohar_changes.html archive/enrich_zohar_changes.html`, содержимое не менять.
2. `git grep -n enrich_zohar_changes.html -- ':!archive' ':!docs/pagefind'` — если где-то вне архива ссылаются на корневой путь,
   поправить на `archive/…`. Внутри самого html старые имена не трогать (это снимок отчёта).
3. Дописать в `tz/01_md_archive_report.md` раздел «Доработка 01a» (что сделано, sha).
4. Commit + push в `main` (через обёртку `gh-run.ps1 -Account imyavel`; при отказе — `git fetch` + `git rebase origin/main`,
   при задетых `docs/art/*.html` — пересборка по ТЗ 01). Сообщение — по-русски, в конце
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Готово, когда в корне репо нет `enrich_zohar_changes.html`, коммит запушен, отчёт дополнен.
