# Перехват старых drop-доменов: публичные источники и API (разведка 2026-11-26)

## Как это работает по факту

Drop — не «база свободных доменов», а короткий момент в жизненном цикле. Для gTLD: истечение → auto-renew grace у регистратора **до 45 дней** → удаление → redemption period реестра **30 дней** → pending delete **5 дней** → ежедневный пакетный релиз, first-come-first-served. Типично ~70–80 дней от истечения, но фиксированы только последние 35 (ICANN EDDP/RAA 3.7.5.3, ERRP, EPP-коды). ccTLD живут по своим правилам (например, .au — ~30 дней всего). Регистратор обязан публиковать свой интервал удаления range ≤10 дней — это сужает прогноз. Источник: `icann.org/en/contracted-parties/consensus-policies/expired-domain-deletion-policy/...`, `icann.org/epp#redemptionPeriod`.

Практический вывод: сначала список кандидатов, затем проверка статуса в RDAP, затем backorder/ставка/регистрация в момент релиза. Никакой публичный API не даёт «все старые домены именно сейчас бесплатно» — лучшие списки либо платные, либо с ограничением на перепубликацию.

## 1. Бесплатные/публичные источники данных

| Источник | Что даёт | Доступ / ограничения | Проверено |
|---|---|---|---|
| **IANA RDAP bootstrap** `data.iana.org/rdap/dns.json` | Mapping TLD → RDAP-сервер; RFC 9224 | без ключа; кэшировать на сутки | 200, 71 КБ, publication 2026-11-20 |
| **RDAP реестров** `<base>/domain/<name>` | `status` (auto renew period / redemption period / pending delete), `events` (registration, expiration, last changed), регистратор | без ключа; gTLD покрытие ~99.7%, ccTLD ~28.2% (замер 2026-08); .de/.ch — у DENIC/SWITCH вне bootstrap | живые запросы: `example.com` (expiration 2027-08-13), `aiwebback.space` (= Spaceship, Inc., 2027-11-09) |
| **ICANN CZDS** `czds-api.icann.org` + `account-api.icann.org` | Ежедневные gzip zone-файлы gTLD; diff по дням = новые/удалённые имена | бесплатный аккаунт, одобрение **по каждому TLD** отдельно; JWT 24 ч; 8 попыток логина / 5 мин с IP; 409 пока не приняты новые T&С | документация API v1.0.9 в репо `icann/czds-api-client-*` |
| **Wayback CDX** `web.archive.org/cdx/search/cdx` | Возраст, число и даты снимков кандидата — фильтр «старый и стоящий» | без ключа; наши консервативные лимиты уже в `wayback.py` | живой 200, см. `WAYBACK_LIMITS.md` |
| **Common Crawl** `data.commoncrawl.org` | WARC/CRLF-index, исторические страницы, URL по домену | полностью бесплатно, S3/HTTP; большие объёмы | docs: `commoncrawl.org/get-started` |
| **Certificate Transparency** (crt.sh, issued.live, xReverseLabs CT-дайджесты) | Домены, у которых были TLS-сертификаты; `first_seen` как proxies для возраста | crt.sh публичен; issued.live/xReverseLabs — аккаунт/план | issued.live: delta domains 78M строк/день, CSV.ZST по API-ключу |
| **DropCatch free downloads** `dropcatch.com/downloads` | Backorder-списки «dropping today/tomorrow/+2…+4 дня», CSV/XLSX | без ключа, список имён; страница на JS | страница доступна, форму дёргает JS — не проверял выгрузку |
| **EstiBot drops** `estibot.com/drops` | PendingDelete, RedemptionPeriod, Available, NameJet/SnapNames/GoDaddy/Dynadot; **raw PendingDelete от Verisign с датой и порядком дропа** | Обновления 00/06/12/18 US Central; **запрещено перепубликовать/перепродавать списки**, только личное исследование; API — Advanced/Expert | на 2026-11-26: PENDINGDELETE 130 472, AVAILABLE 132 137 |
| **WhoisFreaks files status** `files.whoisfreaks.com/v3.4/status` | Свежесть датасетов expired / dropped / dropped_with_backlinks | статус без ключа, сами файлы — платно | 200, 1.7 КБ, `expired` и `dropped` обновлены 2026-11-26 |
| **AllZonefiles** `allzonefiles.io/api/v1/expired` | Ежедневные списки new/expired; история по датам | токен нужен даже на лист; скачивание — Basic/Pro, история — Pro | документация API |

## 2. Агрегаторы с API (платно, но быстрее всего стартовать)

- **CatchDoms** — `https://catchdoms.com/api`, Bearer; 26 платформ (GoDaddy, DropCatch, Dynadot, Catched, Gname, SnapNames, Namecheap, NameSilo, Sedo, CZ.NIC, Internet.ee, WHC.ca, Aftermarket.pl и др.), ~593k auction/marketplace listing обновляется ежедневно; 2.18M pending-delete inventory; `GET /api/domains`, `GET /api/pending-delete`, фильтры `source, tld, score_min, age_min, tf_min, cf_min, da_min, has_backlinks, snapshots_min`, `per_page` до 100/200. Лимиты: Pro 15 req/min, Authority 60 req/min; Pro ~39 €/мес (468 €/год), Authority ~79 €/мес, pending-delete — только Authority+. Есть бесплатный MCP `https://catchdoms.com/mcp/catchdoms/free` (3 req/min, первые 10 имён). **Проверено:** `GET /api/domains?per_page=2` без ключа → 401 `{"message":"Unauthenticated."}`.
- **Karma.Domains** — REST API 60 req/min, Bearer, OpenAPI; 49 списков/32 платформы, обновление hourly, RSS-подписки на фильтр и daily digest; Wayback age/lang в фидах.
- **WhoisXML API / DomainIQ / SecurityTrails** — WHOIS/expiry/backlinks и «just-expired» данные,paid; годятся как второй источник для проверки.

## 3. API регистраторов и площадок (где реально перехватывают)

| Площадка | API | Ключ/доступ | Что можно |
|---|---|---|---|
| **GoDaddy Auctions** | `https://api.godaddy.com/v1/customers/{customerId}/...`, Expiry APIs | **только Classic Developer Key** `Authorization: sso-key ...` (PAT не принимается); Auctions API открыт всем участникам аукционов с 2026-08 | Downloadable inventory files; Exact Match Search батчем до 50 доменов; Instant Purchase (payment profile → preview → execute); ставки на expired-аукционах батчем; 207 partial success — проверять `status` каждой позиции |
| **DropCatch** | `api.dropcatch.com/authorize` → Bearer, `/v2/auctions`, backorders, bids, history; Swagger `api.dropcatch.com/documentation` | API client (client id + secret) в аккаунте; для .com/.net cutoff бэкордеров **11:30 UTC** (с 2026-10-01) | поиск/ставки/бэкордеры; interactive docs **не sandbox** — тратит реальные деньги |
| **Gname** | `/api/dropcatch/list`, `/api/backorder/channel`, `/api/domain/backorder` | APPID + gntime + подпись gntoken | dropcatch-лист, каналы с депозитом/ценой, массовые бэкордеры |
| **Namecheap** | `namecheap.domains.getList` (`ListType=EXPIRING/EXPIRED`), `check`, `reactivate`; маркетплейс — GraphQL `aftermarketapi.namecheap.com/client/graphql` (неофиц.) | API-ключ + whitelist IP | свои истекающие домены, проверка доступности, покупка на маркетплейсе |
| **Dynadot** | legacy `api.dynadot.com/api3.xml` (на выводе), новый RESTful Advanced Domain API | API key | `DomainInfo` с регистрацией/истечением, кастомные опции; expired auctions/closeouts |
| **NameSilo** | `https://www.namesilo.com/api/listDomains?version=1&type=json&key=...`, `expiredGrace`, `withBid`, `maxBid` | API key; есть OTE-песочница по запросу | список доменов и expire-окно своего аккаунта |
| **SnapNames / NameJet** | публичного read-API нет; backorder через аккаунт | аккаунт | перехват в момент дропа |
| **Реестровые аукционы ccTLD** | CZ.NIC, Internet.ee, WHC.ca и др. | аккаунт | легальный первичный канал для ccTLD |

Карта «какой регистратор куда отправляет истёкшие имена» — `dnaccess.com/wp-content/uploads/2026/11/expired-domain-auction-map-v2.pdf` (ноябрь 2026): GoDaddy/NameJet/SnapNames, Tucows/Enom/Squarespace/Wix → аукцион; Namecheap/Dynadot/NameSilo/Sav → свои аукционы; Cloudflare/Amazon → дропается, нужен backorder.

## 4. Что сделано в репо

`dropwatch.py` — бесплатный монитор жизненного цикла:
- берёт IANA bootstrap `data.iana.org/rdap/dns.json` (кэш 24 ч), ищет наиболее длинный суффикс, делает RDAP-запрос с описательным User-Agent и интервалом ≥1.5 с;
- читает `status`, `events`, регистратора; определяет стадию: `active_or_grace`, `auto_renew_grace`, `redemption_period`, `pending_delete`, `pending_restore`, `expired_unknown`, `no_registration_record`;
- считает `drop_earliest` (redemption +35 дней, pending delete +5 дней, upper bound +80 дней) и честно ставит confidence `low/medium`;
- CLI: `python3 dropwatch.py domain1 domain2 --format json|csv`, `--file domains.txt`.

Проверено: 9 unit-тестов (`python3 -m unittest test_dropwatch -v`) и живые запросы к RDAP для `example.com` и `aiwebback.space` — корректно вернули регистратора/даты и стадию `active_or_grace`.

## 5. Рекомендованный пайплайн под AiWebBack

1. Кандидаты: Wayback/CDX + Common Crawl + CT-дайджесты (искать полезные старые сайты, а не просто короткие имена).
2. Ежедневный импорт drop/backorder-фидов: бесплатные (DropCatch CSV, EstiBot — только личное использование) → при надобности платный CatchDoms/Karma API.
3. `dropwatch.py` по списку: отсечь всё, что не в `redemption`/`pending delete`; для прочих записать upper bound из expiration.
4. Скоринг кандидата: возраст по Wayback, число уникальных страниц, язык/тема, лицензии/авторские права, news/community-сигналы.
5. Действие: бэкордер в DropCatch/NameJet/SnapNames **до 11:30 UTC** для .com/.net или direct registration в момент релиза; для аукционов — GoDaddy Auctions API с ручным подтверждением покупки.
6. После получения домена — уже написанный `wayback.py` для инвентаризации archived pages и ресторации.

## 6. Ограничения и безопасность

- Никакой автоматической покупки без явного подтверждения; ставки и Instant Purchase — real money; Swagger DropCatch не песочница.
- Не перепубликовать списки EstiBot и не обходить ToS/капчи площадок; лимиты и User-Agent соблюдать.
- RDAP 404 ≠ свободный домен: это может быть отсутствие покрытия TLD; проверять доступность у регистратора.
- Регистраторские API не дают «все чужие истекающие домены» — только свои аккаунты или публичные аукционные фиды.
- Ключи/токены хранить только в профильном `.env` (`600`), в чате и логах — `[REDACTED]`.
- Товарные знаки/авторские права: восстановление чужого контента требует проверки перед публикацией.
