# Fitlix

Fitlix — дневник тренировок для самостоятельных атлетов. В нём можно будет записывать силовые и кардиотренировки со смартфона, смотреть историю в календаре и сравнивать результаты по упражнениям.

Для v0.1.0 принята архитектура с веб-клиентом на React, TypeScript и Next.js, модульным монолитом на Go и PostgreSQL. Клиент и сервер используют общий [контракт OpenAPI](contracts/openapi.yaml). Страница проверки сервисов доступна локально и на [закрытом staging](https://staging.fitlix.ru). [Как войти и проверить стенд](deploy/README.md#staging).

## Локальный запуск

Понадобятся [Docker Engine 25 или новее](https://docs.docker.com/reference/dockerfile/#healthcheck) и Docker Compose с поддержкой [Watch](https://docs.docker.com/compose/how-tos/file-watch/). Go, Node.js, pnpm и PostgreSQL запускаются в контейнерах. Команда запуска работает из корня репозитория.

```bash
docker compose up --build --watch
```

При первом запуске [настройте доверие к сертификату](#локальный-https) во втором терминале. Откройте **[https://localhost:8443](https://localhost:8443)**. На странице появится сообщение «Все сервисы доступны». Первую проверку выполняет Next.js на сервере. Кнопка «Проверить ещё раз» отправляет запрос из браузера в Go API.

Compose синхронизирует изменения в `web/src` с Next.js и пересобирает API при правках Go. Изменения зависимостей вызывают пересборку соответствующего контейнера. После правок `Caddyfile`, `compose.yaml` или `.env` перезапустите окружение той же командой.

По умолчанию Caddy слушает только `127.0.0.1:8443`. Чтобы сменить порт, скопируйте [`.env.example`](.env.example) в `.env` и укажите `FITLIX_HTTPS_PORT`.

### PostgreSQL и миграции

При запуске Compose ждёт готовности PostgreSQL 18, затем `db-setup` подготавливает роли, а `migrate` применяет новые SQL-файлы. Только после успеха обоих заданий запускается API. В `docker compose ps -a` для этих двух контейнеров ожидается `Exited (0)`. При ошибке проверьте `docker compose logs db-setup migrate`.

На существующем томе сохраните прежний `FITLIX_DB_PASSWORD` администратора `fitlix`. Для API используется `fitlix_api` с паролем `FITLIX_API_PASSWORD`, для миграций — `fitlix_migrator` с `FITLIX_MIGRATOR_PASSWORD`. Значения по умолчанию подходят только для разработки. Пароль задаётся при создании роли. Последующая правка `.env` сама по себе пароль в БД не меняет.

Чтобы посмотреть состояние и вручную применить миграции из текущего образа, выполните

```bash
docker compose run --rm migrate status
docker compose run --rm migrate up
```

Для изменения схемы добавьте в [api/migrations](api/migrations) файл со следующим свободным номером, например `00002_create_users.sql`. Начните с `-- +goose Up`, завершайте SQL-команды точкой с запятой и указывайте схему объекта явно, например `identity.users`. За образец возьмите [первую миграцию](api/migrations/00001_create_module_schemas.sql).

SQL входит в образ при сборке. Без Watch после изменения файлов выполните `docker compose build migrate` перед ручным запуском. [Goose](https://pkg.go.dev/github.com/pressly/goose/v3) применяет каждый файл в транзакции. Команда `status` показывает `pending` или `applied`. После применения сохраняйте файл без изменений. Исправления выпускайте следующей миграцией, совместимой с работающей версией API. Откат приложений сохраняет схему.

### Локальный HTTPS

[Caddy](https://caddyserver.com/docs/running#docker-compose) выпускает сертификат для `localhost`. Скопируйте публичный корневой сертификат из своего контейнера. Закрытые ключи остаются в томе `caddy_data`.

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$HOME/fitlix-local-ca.crt"
curl --cacert "$HOME/fitlix-local-ca.crt" https://localhost:8443/api/v1/health
```

Ожидаемый ответ — `{"status":"ok"}`. Для доверия только в браузере импортируйте этот файл в список доверенных центров сертификации сайтов. В [Chromium](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/cert_management.md) откройте `chrome://settings/certificates`, в Firefox — «Настройки» → «Приватность и защита» → «Сертификаты» → «Просмотр сертификатов» → «Центры сертификации». Перезапустите браузер.

Чтобы установить доверие для всей [Ubuntu](https://ubuntu.com/server/docs/how-to/security/install-a-root-ca-certificate-in-the-trust-store/), выполните следующие команды. Система будет доверять всем сертификатам, выпущенным этим центром. Браузерам с отдельным хранилищем по-прежнему может потребоваться импорт.

```bash
sudo install -m 0644 "$HOME/fitlix-local-ca.crt" /usr/local/share/ca-certificates/fitlix-local-ca.crt
sudo update-ca-certificates
```

Чтобы отозвать доверие, удалите импортированный сертификат из настроек браузера. Если добавляли его в Ubuntu, удалите и системную копию.

```bash
sudo rm /usr/local/share/ca-certificates/fitlix-local-ca.crt
sudo update-ca-certificates --fresh
```

### Проверки

Выполняйте команды во втором терминале при работающем окружении.

| Задача | Команда |
|---|---|
| Проверить готовность четырёх сервисов | `docker compose ps` |
| Посмотреть журналы | `docker compose logs -f` |
| Запустить тесты Go | `docker compose exec api go test ./...` |
| Проверить миграции, транзакции и права в отдельном временном проекте | `./api/tests/migrations.sh` |
| Проверить TypeScript | `docker compose exec web pnpm typecheck` |
| Сверить типы с OpenAPI | `docker compose exec web pnpm api:check` |
| Собрать API | `docker compose build api` |
| Собрать Next.js в отдельном контейнере | `docker compose run --rm --no-deps web pnpm build` |

После изменения `contracts/openapi.yaml` обновите типы в контейнере и скопируйте результат в репозиторий.

```bash
docker compose exec web pnpm api:generate
docker compose cp web:/app/src/shared/api/schema.d.ts web/src/shared/api/schema.d.ts
```

Для проверки сбоя выполните `docker compose stop postgres`. Запрос `GET /api/v1/health` вернёт `503` и `{"status":"unavailable"}`. После `docker compose start postgres` повторите проверку на странице. Когда БД будет готова, API вернёт `200`.

### Остановка и сброс данных

Остановите запуск с `--watch` сочетанием Ctrl+C. Команда `docker compose down` удалит контейнеры и сети, сохранив данные PostgreSQL и сертификаты Caddy.

**Чтобы удалить все данные локальной БД**, после `docker compose down` выполните `docker volume rm fitlix-dev_postgres_data`. При следующем запуске миграции создадут схему заново. Команда `docker compose down -v` удалит также центр сертификации. В таком случае отзовите доверие к старому сертификату и импортируйте новый.

## CI/CD

[GitHub Actions](https://github.com/opusdvs/fitlix/actions/workflows/fitlix.yml) проверяет PR, `main` и теги выпуска. Для слияния в `main` нужен успешный статус `CI`. После слияния и для тегов `vX.Y.Z-rc.N` проверенные образы выкатываются на staging. Доступ к production включается отдельно перед стабильным релизом. [Настройка, проверка и откат](deploy/ci.md).

Для воспроизведения проверок из корня проекта нужны Go 1.27.4 с компилятором C, Node.js 26.13.1, pnpm 12.24.0, Docker с Buildx и Compose. Для инфраструктуры установите actionlint 1.7.12, ShellCheck, Python 3.14 с PyYAML, jq, ansible-core 2.20.1 и Terraform 1.12.2.

```bash
(cd web && pnpm install --frozen-lockfile && pnpm check && pnpm build)
./ci/api.sh
./api/tests/migrations.sh
./ci/infra.sh
(cd web && pnpm exec playwright install --with-deps chromium --only-shell)
./ci/integration.sh
```

Сценарии миграций и браузерных тестов создают отдельные проекты Compose с временными БД. Браузер проверяет серверный рендеринг и повторный запрос из интерфейса при ширине экрана 390 и 1280 пикселей.

## Документация

- [Дорожная карта v0.1.0](docs/roadmap/v0.1.0.md) — сценарии, этапы разработки и критерии приёмки.
- [Staging и production на VPS](deploy/README.md) — установка Docker, запуск стендов, настройка общего Caddy, проверка HTTPS и изоляции.
- [ADR-0001. Архитектура приложения](docs/adr/0001-application-architecture.md) — выбор технологий, альтернативы и схема размещения на одном VPS.
- [ADR-0002. Управление инфраструктурой](docs/adr/0002-infrastructure-automation.md) — создание VPS в Timeweb Cloud через Terraform и [настройка ОС с помощью Ansible](deploy/ansible/README.md).
- [ADR-0003. Сборка, проверки и выпуск](docs/adr/0003-ci-cd.md) — CI/CD в GitHub Actions, хранение образов в GHCR и выкатка по релизному тегу через Docker Compose.
- [ADR-0004. Стенды](docs/adr/0004-environments.md) — локальная разработка, временное окружение CI, изоляция и обновление staging и production на одном VPS.
- [ADR-0005. Локальное состояние Terraform](docs/adr/0005-local-terraform-state.md) — работа с одного компьютера. [Инструкция по настройке, проверке и восстановлению](deploy/terraform/README.md).
- [ADR-0006. Доступ GitHub Actions к VPS](docs/adr/0006-ci-network.md) — WireGuard и ограниченные ключи выкатки.
- [Структура проекта](docs/architecture/project-structure.md) — целевые каталоги, границы модулей, потоки данных и проверки.
