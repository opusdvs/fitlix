# Staging и production на VPS

[Staging](https://staging.fitlix.ru) доступен через HTTPS по паролю. В проекте `fitlix-staging` работают Next.js, Go API, PostgreSQL и Mailpit. В `fitlix-production` до первого релиза запущен только PostgreSQL. Отдельный проект `fitlix-caddy` обслуживает оба стенда. Публичный домен production подключаем в M8.

| Каталог на VPS | Содержимое |
|---|---|
| `/opt/fitlix/production` | [БД и закрытая сеть](compose.yaml), [приложения](compose.app.yaml), [инициализация роли](init-db.sql), закрытый файл `.env` |
| `/opt/fitlix/staging` | Свои файлы Compose, [лимиты ресурсов](compose.staging.yaml), `.env`, выбранная пара образов в `images.env`, статика в `static/current` |
| `/opt/fitlix/caddy` | [Проект прокси](caddy/compose.yaml), [маршруты](caddy/Caddyfile), [дополнение для HTTPS](caddy/compose.staging.yaml), [маршрут staging](caddy/staging.caddy.j2), каталог `static` для production |

[Настройка CI/CD, публикация в GHCR и репетиция отката](ci.md)

## Установка и повторный запуск

Сначала [настройте ОС](ansible/README.md) и выполните [подготовку на work](ansible/README.md#подготовка-на-work). Для следующих команд нужны каталог `deploy/ansible`, переменная `ip`, массив `options` и ключ в SSH-агенте из этой инструкции.

```bash
ansible-playbook -i "$ip," --syntax-check production.yml
ansible-playbook -i "$ip," production.yml --check
ansible-playbook -i "$ip," production.yml
```

При `--check` Ansible пропускает установку пакетов из нового репозитория и операции запуска контейнеров. При применении [роль docker](ansible/roles/docker/tasks/main.yml) подключает [официальный APT-репозиторий Docker](https://docs.docker.com/engine/install/ubuntu/) для архитектуры и выпуска Ubuntu на сервере. Ключ проверяется по SHA-256 и указан в `Signed-By` только для этого источника. При конфликте пакетов установка останавливается.

Ansible устанавливает недостающие пакеты. Обновление установленных версий планируйте отдельно с учётом возможного перезапуска Docker. Для журналов новых контейнеров установлен драйвер `local` с ротацией до трёх файлов по 10 МБ. Команды Docker выполняются через `sudo`.

[Роль stack](ansible/roles/stack/tasks/main.yml) создаёт конфигурацию стенда, учётные данные и сеть приложений. [Роль production](ansible/roles/production/tasks/main.yml) запускает PostgreSQL. [Роль caddy](ansible/roles/caddy/tasks/main.yml) проверяет маршруты и запускает общий прокси. Основной `Caddyfile` обновляется через `production.yml`. При повторном запуске роль учитывает установленный на VPS файл `compose.override.yaml` для staging. Версии PostgreSQL и Caddy закреплены по digest. При повторном запуске без правок ожидаются `changed=0`, `unreachable=0`, `failed=0`.

## Настройка входа для production

Перед первой выкаткой версии с авторизацией обновите конфигурацию стенда через `production.yml`. [init-env.sh](init-env.sh) добавляет в закрытый `.env` отдельный случайный ключ `FITLIX_CODE_KEY` для HMAC одноразовых кодов. При повторном запуске ключ сохраняется. Его замена аннулирует неподтверждённые коды, действующие сессии сохраняются.

Перед запуском приложений добавьте параметры внешнего почтового сервиса в `/opt/fitlix/production/.env` через `sudoedit` на VPS. Сохраните владельца `root:root` и права `0600`. Укажите по одной переменной на строку. Для паролей со знаками `$` и `#` используйте одинарные кавычки Compose.

| Переменная | Значение |
|---|---|
| `FITLIX_ORIGIN` | Точный публичный HTTPS-адрес без пути и завершающего слеша. По умолчанию `https://fitlix.ru` |
| `SMTP_HOST` | Имя SMTP-сервера из его сертификата |
| `SMTP_PORT` | По умолчанию `587` с обязательным STARTTLS. Для TLS с начала соединения укажите `465` |
| `SMTP_USER`, `SMTP_PASSWORD` | Учётная запись SMTP для AUTH PLAIN внутри TLS |
| `SMTP_FROM` | Подтверждённый у провайдера адрес отправителя без отображаемого имени |

В production режим отправки по умолчанию — `smtp`. Без параметров провайдера API завершит запуск с ошибкой. Сетевой сбой почты во время работы вернёт `503` при запросе кода. Проверка сессий и доступ к дневнику продолжат работать. Не копируйте секреты production на другие стенды.

## Проверка VPS

```bash
ssh "${options[@]}" "fitlix-admin@$ip" '
  set -e
  for package in docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin; do
    apt-cache policy "$package" | head -6
  done
  systemctl is-enabled docker containerd
  systemctl is-active docker containerd
  sudo -n docker info --format "{{.ServerVersion}} {{.LoggingDriver}}"
  sudo -n docker compose version
  sudo -n docker buildx version
  sudo -n docker ps --format "{{.Names}} {{.Status}} {{.Ports}}"
  curl -fsS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/healthz
  curl -sS -o /dev/null -w "%{http_code}\n" -H "Host: production.localhost" http://127.0.0.1:8080/
'
```

Проверьте источник `https://download.docker.com/linux/ubuntu`, ветку `resolute/stable`, автозапуск и состояние обеих служб. Все контейнеры должны быть `healthy`. Caddy публикует `127.0.0.1:8080` для локальных проверок и после настройки staging также TCP/443. У приложений и PostgreSQL нет опубликованных портов. Проверка самого Caddy возвращает `200`, а запрос страницы до выпуска приложений — `503`.

При первой настройке на Ubuntu 26.04 проверены Docker Engine 29.10.2, Compose 5.8.1 и Buildx 0.39.1.

## Проверка полного стека production

На `work` нужны Docker с Buildx, Terraform с локальным состоянием, Bash, OpenSSL, tar и gzip. Из корня репозитория с тем же SSH-агентом выполните

```bash
./deploy/verify-production.sh
```

[Сценарий на work](verify-production.sh) собирает production-образы `web` и `api` для `linux/amd64` и передаёт их по SSH вместе с конфигурацией из рабочего дерева. [Сценарий на VPS](smoke.sh) использует отдельный проект `fitlix-smoke-<id>` с собственными паролями, базой, сетями, томами и Caddy на свободном порту локального интерфейса. Перед запуском приложений он готовит роли, применяет миграции и проверяет статус первой версии.

Проверка охватывает изоляцию от production, SSR, выдачу CSS через Caddy и ответ `GET /api/v1/health`. При остановке тестовой БД ожидается `503`, после пересоздания контейнера — `200` и сохранённая контрольная запись. Сценарий удаляет временные ресурсы и сверяет состояние постоянных контейнеров и файла секретов.

## Staging

Откройте **[https://staging.fitlix.ru](https://staging.fitlix.ru)**. Логин — `staging`. Пароль хранится на `work` в `~/.config/fitlix/staging/password` с правами `0600`. Для просмотра в личном терминале выполните `cat ~/.config/fitlix/staging/password`. Вводите пароль в диалоге браузера. Caddy получает bcrypt-хеш. Для проверки выкатки Ansible также устанавливает пароль в закрытый файл `/opt/fitlix/staging/proxy-password` с правами `root:root 0600`. Не включайте пароль в URL, логи и команды с аргументами.

### Получение кода на staging

1. Откройте [форму входа](https://staging.fitlix.ru/login) и запросите код на тестовый адрес.
2. Перейдите в [Mailpit на staging](https://mailpit-staging.fitlix.ru/). В диалоге браузера введите логин `staging` и тот же пароль, что и для дневника. SSH-туннель не нужен.
3. Найдите письмо по адресу получателя и введите шесть цифр в форме Fitlix.

**Почтовый ящик общий.** Всем, кто знает пароль staging, доступны письма с кодами входа и удаления аккаунтов. Используйте только тестовые данные. Mailpit хранит до 100 последних писем в течение часа. Внешняя доставка отключена.

До первой выкатки API с авторизацией выполните `staging.yml` из раздела ниже. Для уже подготовленного стенда пропустите `prepare-staging.sh --init`. Ansible добавит ключ `FITLIX_CODE_KEY` и запустит Mailpit в закрытой сети `fitlix-staging_mail`. В этой сети API отправляет письма на `mailpit:1025`, а Caddy направляет HTTPS-запросы к интерфейсу и API почты на `mailpit:8025`. Оба порта доступны только внутри сети Docker. Лимиты Mailpit — 0,10 CPU и 64 МиБ.

### Первая установка и обновление

Сначала подготовьте production по инструкции выше и [проверьте DNS](terraform/README.md#dns-для-staging). Caddy получает сертификаты для обоих поддоменов через [TLS-ALPN-01](https://caddyserver.com/docs/automatic-https#tls-alpn-challenge) на TCP/443. Порт 80 в облачном файрволе закрыт. Дневник и Mailpit, включая их статику и API, требуют [Basic Auth](https://caddyserver.com/docs/caddyfile/directives/basic_auth). После проверки Caddy удаляет `Authorization` и `Proxy-Authorization` перед передачей запросов приложениям.

Из корня репозитория на `work` с [подготовленным SSH-агентом](ansible/README.md#подготовка-на-work) выполните следующие команды.

```bash
./deploy/prepare-staging.sh --init
ip=$(terraform -chdir=deploy/terraform output -raw public_ipv4)
(
  cd deploy/ansible
  ansible-playbook -i "$ip," --syntax-check staging.yml &&
  ansible-playbook -i "$ip," staging.yml --check &&
  ansible-playbook -i "$ip," staging.yml
)
./deploy/verify-staging.sh
```

- При первой установке [prepare-staging.sh](prepare-staging.sh) создаёт закрытый каталог на `work`, случайный пароль, хеш и ключ Ed25519. Для начальной установки сценарий собирает оба production-образа для `linux/amd64`, присваивает теги по идентификаторам образов и передаёт недостающие образы по SSH. Ansible использует локальный `images.env` только при первой установке. Дальше версию выбирает GitHub Actions.
- [Сценарий Ansible](ansible/staging.yml) устанавливает файлы от имени root. [Команда обновления](update-staging.sh) под блокировкой запускает только `fitlix-staging` и меняет ссылку `static/current` после копирования статики из образа Next.js. Параметры образов, конфигурацию и доступ к общему Caddy контролирует администратор.
- Ключ `~/.config/fitlix/staging/id_ed25519` разрешает пользователю `fitlix-staging` только команду `deploy-staging` без аргументов. Порт 22 остаётся доступен только с `work`. Не используйте для выкатки ключ администратора. Внутри WireGuard CI использует отдельный SSH-сервис и ключ.
- Caddy подключён к сетям `fitlix-staging_app`, `fitlix-staging_mail` и `fitlix-production_app`. Он направляет запросы staging к `fitlix-staging-web:3000` и `fitlix-staging-api:8080`. Внутри staging API и PostgreSQL соединяет закрытая сеть `fitlix-staging_database`. Одноразовый контейнер `migrate` подключается только к этой сети. В production свои сеть БД и том.
- Лимиты staging для Next.js, API и PostgreSQL составляют соответственно 0,30 CPU и 384 МиБ, 0,10 CPU и 128 МиБ, 0,20 CPU и 256 МиБ. Контролируйте использование диска через `df -h /`, `sudo docker system df` и `sudo du -sh /opt/fitlix/staging/static/*`. Удаляйте только проверенные неиспользуемые версии статики и образы staging.

### Проверка доступа и изоляции

[verify-staging.sh](verify-staging.sh) сверяет DNS, повторяет обновление с ограниченным ключом, сравнивает историю миграций до и после, проверяет отказы для других команд и входа администратором. [Проверка на VPS](check-isolation.py) сверяет схемы модулей, права API, сети, тома, секреты и лимиты. Она пробует подключиться к PostgreSQL из сетевых пространств контейнеров и проверяет запрет доступа к локальному маршруту production. Проверка не выводит значения секретов.

Без пароля и с неверным паролем оба поддомена должны вернуть `401` для страниц, статики и API. С паролем проверьте интерфейс Mailpit и ответ `GET /api/v1/messages` со списком писем. На [публичной странице](https://staging.fitlix.ru/) проверьте заголовок «Дневник тренировок», ссылку на вход и CSS из текущей сборки. Запрос `GET /api/v1/health` должен вернуть `200` и `{"status":"ok"}`. При подмене `Host` ожидается `421`.

На компьютере и смартфоне откройте [страницу диагностики](https://staging.fitlix.ru/status). Под заголовком «Все сервисы доступны» должна быть подпись «Проверено на сервере». Нажмите «Проверить ещё раз» и убедитесь, что появилась отметка времени проверки из браузера.

**Полный сброс удаляет все данные staging** и временно останавливает его приложения. Используйте только синтетические данные. Для проверки сброса выполните отдельно из корня репозитория на `work` следующую команду.

```bash
./deploy/verify-staging.sh --reset-test-db
```

После проверки имени проекта, подключения и меток тома сценарий создаёт контрольную таблицу, останавливает staging, удаляет только `fitlix-staging_postgres_data` и запускает проект заново. У нового тестового кластера должен быть другой идентификатор. Контрольная таблица должна исчезнуть. В production сравниваются идентификатор кластера, записи о БД и роли, идентификаторы контейнеров, время запуска PostgreSQL и контрольная сумма файла секретов. Если процесс прервётся после удаления тома, повторно запустите `staging.yml`.

### Смена пароля и восстановление прокси

Для смены пароля сохраните текущую пару файлов в защищённом месте. Выполните в корне репозитория на `work` следующие команды, затем проверьте доступ со старым и новым паролями в отдельных приватных окнах.

```bash
(
  set -eu
  umask 077
  dir="$HOME/.config/fitlix/staging"
  openssl rand -hex 20 > "$dir/password.new"
  image=$(awk '/^    image: caddy:/ {print $2}' deploy/caddy/compose.yaml)
  docker run --rm -i --network none "$image" caddy hash-password --algorithm bcrypt \
    < "$dir/password.new" > "$dir/password.hash.new"
  mv "$dir/password.new" "$dir/password"
  mv "$dir/password.hash.new" "$dir/password.hash"
  cd deploy/ansible
  ansible-playbook -i "$ip," staging.yml &&
  ansible-playbook -i "$ip," delivery.yml
)
./deploy/verify-staging.sh
```

После активации production передавайте `-e enable_production=true` при вызове `delivery.yml`. При сбое проверьте `sudo docker logs --tail 50 fitlix-caddy-caddy-1` и исправьте конфигурацию. Перед первой установкой staging на текущем VPS в `/opt/fitlix/caddy-before-staging` сохранены исходные `Caddyfile`, `compose.yaml` и `.env`. Для возврата к локальному маршруту production без публичного staging можно из каталога `/opt/fitlix/caddy` под root переместить `compose.override.yaml` за его пределы, восстановить эти три файла из копии, выполнить `docker compose config --quiet` и `docker compose up -d --force-recreate --wait`. Проверьте `/healthz` через локальный порт. Тома Caddy и PostgreSQL сохраните. Для повторного подключения HTTPS примените исправленный `staging.yml`.

## Миграции на VPS

При первом запуске PostgreSQL на пустом томе [init-db.sql](init-db.sql) создаёт роль API `fitlix`. Для уже существующей БД и для нового тома [setup-db.sh](setup-db.sh) выполняет [общий SQL](setup-db.sql) через `psql` внутри контейнера PostgreSQL. Скрипт создаёт недостающие роли, подготавливает схему `migrations` и выдаёт приложению права через `fitlix_runtime`. На staging этот шаг входит в подготовку стенда через Ansible. В production его выполнит `production.yml` при следующей подготовке стенда.

[Команда обновления staging](update-staging.sh) удерживает блокировку от запуска PostgreSQL до обновления статики. После подготовки ролей она запускает `migrate up` из выбранного образа API. Сервис включён в отдельный профиль Compose для явного запуска. Если команда завершилась ошибкой, прежние приложения и статика остаются на месте.

Чтобы проверить состояние staging, администратор на VPS может выполнить под root

```bash
cd /opt/fitlix/staging
docker compose -p fitlix-staging --env-file .env --env-file images.env \
  -f compose.yaml -f compose.app.yaml -f compose.staging.yaml \
  run --rm --no-deps --pull never -T migrate status
```

Для применённых файлов ожидается `applied`. При сбое проверьте код SQLSTATE, права роли `fitlix_migrator` и состояние БД. Ошибка внутри файла откатывает его транзакцию. Предыдущие успешно применённые файлы сохраняются. Устраните причину и повторите выкатку. [Изменения уже применённой схемы](../README.md#postgresql-и-миграции) выпускайте новым файлом. При возврате к предыдущей совместимой паре образов оставьте БД на текущей версии.

## Данные и восстановление

- [Инициализация секретов](init-env.sh) на VPS создаёт три случайных пароля в отдельном `.env` стенда с правами `root:root 0600`. Если файл создан до появления миграций, Ansible добавляет только `FITLIX_MIGRATOR_PASSWORD`. Пароли администратора `POSTGRES_PASSWORD` и приложения `FITLIX_DB_PASSWORD` сохраняются. API получает только пароль роли `fitlix`, мигратор — только пароль `fitlix_migrator`. Секреты доступны администратору Docker, поэтому не публикуйте полный вывод `docker inspect` или `docker compose config`. Для проверки конфигурации используйте `config --quiet`.
- PostgreSQL хранит данные в томе `fitlix-production_postgres_data`. При сбое проверьте `sudo docker logs --tail 50 fitlix-production-postgres-1` и `sudo docker logs --tail 50 fitlix-caddy-caddy-1`. Исправьте причину и повторите `production.yml`. Не удаляйте том или файл секретов для повторной настройки.
- При утрате `.env` с существующим томом автоматическая генерация блокируется. Восстановите файл с исходными паролями из защищённой копии либо смените пароли затронутых ролей в PostgreSQL и синхронизируйте файл. Изменение одного файла не меняет пароли в созданной БД. Настройка резервного копирования и проверка восстановления данных запланированы на M8.
- Если SSH оборвался при проверке, сверьте имя временного проекта из первой строки сценария с `sudo docker compose ls -a`. Проверьте оставшиеся контейнеры, сети, тома, образы и каталог именно этого проекта перед очисткой. Не используйте глобальную очистку Docker на общем VPS.

## Первый релиз

Перед первым выпуском выполните [активацию production](ci.md#активация-production-перед-первым-выпуском). До этого момента рабочая БД сохраняет исходные роли. Команда выкатки использует образы по digest, запускает миграции и переключает ссылку `/opt/fitlix/caddy/static/current`. Caddy монтирует родительский каталог только для чтения.

Из сети приложений Caddy обращается к `fitlix-production-web:3000` и `fitlix-production-api:8080`. Для SSR Next.js использует `http://api:8080`. Отдельная внутренняя сеть БД соединяет PostgreSQL с API. Из двух приложений только API имеет доступ к этой сети.
