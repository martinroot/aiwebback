# Wayback Machine: API и лимиты (проверено 2026-11-26)

## Эндпоинты

| API | Endpoint | Что даёт |
|---|---|---|
| Availability JSON | `https://archive.org/wayback/available?url=<url>[&timestamp=<14 цифр>]` | Ближайший снимок (`archived_snapshots.closest`: `timestamp`, `url`, `status`); если ничего нет — `{"archived_snapshots":{}}`. |
| CDX Server | `https://web.archive.org/cdx/search/cdx?url=<url>&output=json&...` | Индекс захватов: `urlkey,timestamp,original,mimetype,statuscode,digest,length`. Первая строка JSON — заголовок полей. |
| Memento / replay | `https://web.archive.org/web/<timestamp>/<original>` | Сам архивный-relay; для восстановления контента. |
| Save (SPN2) | `https://web.archive.org/save/<url>` | Отправка URL на сохранение; limits ниже. |

Ключевые параметры CDX: `fl=` ( порядок полей ), `filter=[!]field:regex` (можно несколько, AND), `collapse=timestamp:N|urlkey|digest` (N = 4 год, 6 месяц, 8 день, 10 час; держит **первый** захват в группе), `from=`/`to=` (1–14 цифр, включительно), `limit=N` и `limit=-N` (последние N), `matchType=exact|prefix|host|domain`, `showResumeKey=true` + `resumeKey=` (постранично без offset), `page=`/`pageSize=` (пагинация; число страниц даёт `showNumPages=true`), `showDupeCount`, `showSkipCount`. Максимум одного запроса: 150 000 строк.

## Лимиты — что документально, а что наблюдение

- Официальная страница API (`archive.org/help/wayback_api.php`) **не публикует числовых квот** для Availability/CDX.
- Официальный гайд `archive.org/developers/bots.html`: обязательный описательный `User-Agent` (имя, версия, модель для AI-агентов), задержки между запросами, уважение `429` и `Retry-After`, кэширование, batch endpoints, экспоненциальный backoff.
- Популярная клиентская библиотека `wayback` (edgi-govdata-archiving) ставит дефолты **0.4 запроса/с для CDX** (~24/мин) и **8/с для Memento**, как 80% от «жёстких лимитов», о которых им сообщили в IA; при 429 без `Retry-After` рекомендует паузу 60 с. Это не официальная документация IA, а консервативная практика.
- SPN2 (save): 3 запроса/мин анонимно, 7/мин с авторизацией (по отдельному документу API; см. issue internetarchive/wayback#274).
- Availability: единой числовой квоты нет. В issue #274 (сентябрь 2026) описаны 12 подряд 429, включая первый запрос, и восстановление через несколько дней — троттлинг эпизодический/зависящий от нагрузки, а не фиксированный per-IP quota.
- IA блог от 2026-09-15: защита от высокочастотного автоматического трафика иногда блокирует и легитимных пользователей; при 429 — подождать и повторить, не обходить блокировку сменой IP.
- Практика 2026: датацентровые IP часто получают 429 на первый же CDX-запрос; обход блокировки сменой IP не рекомендуется — нужны backoff и, для больших объёмов, связь с info@archive.org.

## Наш живой тест с VPS (2026-11-26, ~17:30 UTC)

- `GET /wayback/available?url=example.com` → **200**, 0.49 c, closest snapshot `20261126123230`.
- `GET /cdx/search/cdx?url=example.com&...&limit=6` → **200**, 2.59 c, JSON с заголовком; в ответных заголовках `x-rl: 0` — сервер считает наш лимит не исчерпанным.
- 429 за время теста не получено; запросы делались последовательно.

## Реализация в `wayback.py`

`WaybackClient` (только stdlib):
- описательный `AiWebBackBot/1.0 (+https://aiwebback.space)` на каждый запрос;
- последовательный rate limiter: CDX ≥2.5 с между запросами (~24/мин), Availability ≥5 с;
- in-memory кэш ответов TTL 600 с (повторные запросы не идут в сеть);
- `Retry-After` (секунды или HTTP-date) уважается; 5xx/сетевые ошибки — backoff 1,2,4… с; 4xx (кроме 429) не ретрайсятся;
- после 3×429 подряд — circuit breaker с паузой (минимум 1 с, дальше по `Retry-After`/60 с) и `RateLimited` вместо новых запросов;
- **никакой ротации IP и параллельных запросов**.

Парсер:
- `parse_cdx()` читает JSON по заголовку (не предполагает фиксированный порядок полей), превращает `statuscode`/`length` в int, отделяет `resumeKey`, считает битые строки;
- `parse_availability()` возвращает closest snapshot или `None`;
- `scan()` строит отчёт по домену: страницы (latest snippet по URL), таймлайн по годам, closest homepage snapshot, флаг `partial` и `resume_key` для продолжения;
- CLI: `scan`, `cdx`, `availability`; форматы `json`, `csv`, `markdown`; `--out` для файла; `--pages N` для продолжения по resumeKey.

Проверка: `python3 -m unittest test_wayback -v` — 12 тестов (парсинг, resume key, 429/breaker, retry, кэш, scan) прошли; живой `scan example.com --limit 8` вернул 8 страниц, 2 года и partial=true.

## Что не сделано

- Frontend `/api/scan` на сайте сейчас отдаёт 404 — бэкенд в репо отсутствует; новый CLI-механизм и библиотека к UI не подключены.
- Нет сохранения отчётов в БД и нет фоновой очереди заданий.
- Запросы snapshot HTML (реальный рейв) и извлечение контента не реализованы — здесь только индекс и метаданные.
