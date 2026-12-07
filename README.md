# YKTPULSE Cinema

Русскоязычный каталог фильмов и сериалов с карточками TMDB, поиском, списками пользователя и встроенным плеером с подключаемыми источниками.

## Каталог
- Метаданные, рейтинги, постеры, трейлеры и данные о сериалах.
- Поиск, карточки, рекомендации и списки пользователя.
- Автоматическое обновление каталога через GitHub Actions.

## Встроенный плеер и плагины
- `player-core.js` — ядро поиска источников и воспроизведения.
- `title.js` / `title.html` — карточка фильма или сериала со встроенным плеером.
- `extensions.html` — установка и управление плагинами-источниками.
- Воспроизводятся HTTPS MP4 и HLS-потоки, а также разрешённые внешние embed-плееры.
- Встроенный источник Internet Archive возвращает только записи с подтверждённой открытой лицензией.
- Плагины подключаются JSON-манифестами; произвольный сторонний JavaScript не исполняется.

### Формат манифеста источника
```json
{
  "id": "my-provider",
  "name": "Мой источник",
  "description": "Каталог с правом на встроенное воспроизведение",
  "endpoint": "https://example.org/api/search",
  "allowedDomains": ["cdn.example.org"]
}
```

API источника получает параметры `title`, `year`, `mediaType`, `tmdbId`, `season` и `episode`. Ответ — JSON с массивом `results`. Каждый результат должен содержать `type` (`hls`, `mp4` или `embed`) и HTTPS `url`; дополнительно можно передать `quality`, `audio`, `subtitles` и `externalUrl`. Видео- и субтитровые URL должны принадлежать домену API или одному из `allowedDomains`. API должен разрешать CORS для `https://yktpulse.github.io`.

YKTPULSE не обходит DRM, авторизацию или платный доступ. Подключайте только источники, имеющие право предоставлять соответствующее видео и разрешающие его встраивание. Плагины Lampa, рассчитанные на внутренний объект `window.Lampa`, не являются автоматически совместимыми: для них нужен отдельный адаптер к API YKTPULSE.

## Серверные компоненты
- `tmdb-worker.js` — прокси TMDB; секретный токен хранится в Cloudflare Worker.
- `server/open-video/worker.js` — поиск открытых видеозаписей Internet Archive.

## Проверка и публикация
- GitHub Actions проверяет синтаксис JavaScript, Python и обязательные файлы.
- GitHub Pages должен быть настроен на ветку `main` и `/(root)`.
- Каталог обновляется workflow `Update YKTPULSE cinema catalogue`.

## Источники метаданных
- The Movie Database (TMDB): https://www.themoviedb.org/
- TVmaze API: https://www.tvmaze.com/api
- Internet Archive: https://archive.org/
