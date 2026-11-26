# AiWebBack.space

Web Restoration Studio: поиск полезных старых сайтов, проверка истории в Wayback Machine и восстановление того, что стоит сохранить.

## Состав

- `app.js`, `index.html`, `style.css`, `mark.svg` — статический фронтенд (изменять не нужно: он уже ждёт контракт `/api/scan`).
- `wayback.py` — клиент CDX/Availability с консервативным rate limiting, парсером и CLI (`python3 wayback.py scan example.com`).
- `dropwatch.py` — бесплатный монитор жизненного цикла домена через IANA RDAP bootstrap + RDAP реестров.
- `scan_service.py` — сборка DNS/HTTP/RDAP/Wayback в JSON-контракт, который потребляет `app.js`.
- `server.py` — локальный JSON API: `GET /api/config`, `POST /api/scan`.
- `drop_pipeline.py` — ежедневный отчёт drop-кандидатов по RDAP + Wayback.
- `WAYBACK_LIMITS.md`, `DROP_SOURCES.md`, `DEPLOY.md` — разведка API, лимитов и инструкции запуска.

## Быстрые команды

```bash
python3 -m unittest test_wayback test_dropwatch test_scan_service test_server test_drop_pipeline -q
python3 wayback.py scan example.com --limit 10 --format markdown
python3 dropwatch.py example.com aiwebback.space --format csv
python3 drop_pipeline.py --file domains.txt --only-actionable --format csv
AWB_HOST=127.0.0.1 AWB_PORT=8791 python3 server.py
```

## Границы

`/api/recover`, `/api/publish`, `/api/rewrite` не реализованы; `/api/config` честно сообщает frontend'у `rewrite:false, publish:false`. Платные API и автоматические бэкордеры/ставки не подключены — нужен аккаунт и явное подтверждение покупки. Ключи хранятся только в профильном `.env` с режимом `600`.
