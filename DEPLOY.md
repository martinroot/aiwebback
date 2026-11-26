# Запуск локального API

```bash
cd /home/hermesdev/aiwebback
AWB_HOST=127.0.0.1 AWB_PORT=8791 python3 server.py
```

Порт 8791 выбран потому, что 8787 на этой VPS уже занят другим сервисом; менять чужой сервис нельзя. Порт переопределяется через `AWB_PORT`.

Проверка:

```bash
curl -sS http://127.0.0.1:8791/api/config
```

Ожидается: `{"rewrite": false, "publish": false, "dropwatch": true}`.

Проверка живого сканирования:

```bash
curl -sS -X POST -H 'Content-Type: application/json' \
  -d '{"domain":"example.com"}' http://127.0.0.1:8791/api/scan | python3 -m json.tool
```

# Nginx (выполняет пользователь с root)

Добавить в блок `server` для `aiwebback.space` в `/etc/nginx/sites-enabled/aiwebback.space`:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:8791/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 60s;
}
```

Затем:

```bash
nginx -t && systemctl reload nginx
```

Проверка снаружи:

```bash
curl -sS https://aiwebback.space/api/config
```

Ожидается тот же JSON. До применения сниппета API доступен только локально на `127.0.0.1:8791`.

# Ежедневный отчёт кандидатов

```bash
cd /home/hermesdev/aiwebback
python3 drop_pipeline.py --file /path/to/domains.txt --only-actionable --format csv --out /home/hermesdev/aiwebback/candidates.csv
```

`candidates.csv` не коммитится: путь добавлен в `.gitignore`.

# Что не реализовано

`/api/recover`, `/api/publish`, `/api/rewrite` по-прежнему отсутствуют; фронтенд получает `{"rewrite":false,"publish":false}` от `/api/config` и отключает соответствующие действия. Реальные ставки и бэкордеры не автоматизируются — это отдельная задача с явным подтверждением пользователя.
