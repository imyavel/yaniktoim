# yaniktoim — «Путь Восходящей Звезды»

Сайт корпуса произведений Элиягу Бар Малей (проза и стихи, 7 разделов + «Песнь Ступеней»):
**https://imyavel.github.io/yaniktoim/** (GitHub Pages, ветка `main`, папка `docs/`).

Источник истины контента — текстовый формат **ZML** (`docs/art/<id>.zml`); страница статьи
`docs/art/<id>.html` собирается движком `cms-revival/editor/render.js`. Править можно прямо на
сайте (кнопка «✎ Править», вход по учётке) — правка уходит коммитом в этот репозиторий через
Cloudflare Worker.

## С чего начать

| Что | Где |
|---|---|
| Карта проекта: структура, сборка, деплой, инварианты, ловушки | [`PROJECT.md`](PROJECT.md) — **входной документ** |
| Спецификация формата ZML | [`cms-revival/zml3/SPEC.md`](cms-revival/zml3/SPEC.md) (публичная копия — `docs/zml/SPEC.md`) |
| Руководство автора (PDF, A4) | `docs/guide/rukovodstvo.pdf`, источник — `cms-revival/guide_build/guide.html` |
| Темы оформления и их контракт | `cms-revival/themes/` (`THEME_CONTRACT.md`) |
| Worker (вход, сохранение, коммит) | `cms-revival/worker/` (`README.md`) |
| История решений («почему так») | `archive/roadmap_cms.md`, `archive/roadmap_cms_archive.md` |

## Быстрые команды

```bash
node cms-revival/editor/build_views.mjs [id…]   # .zml → art/NNN.html + синк движка в docs/
reindex.bat                                     # поиск (Pagefind) + sitemap — перед push
```

Подробности, требования к окружению и порядок выката — в `PROJECT.md`.

> Прежний README описывал первый конвейер proza.ru → LLM → html (май 2026). Он устарел;
> и README, и сам конвейер (`legacy/`, удалён 2026-11-27) сохранены в истории git.
