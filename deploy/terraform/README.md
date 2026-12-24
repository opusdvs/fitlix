# Общий VPS Fitlix в Timeweb Cloud

В [main.tf](main.tf) описаны один сервер `fitlix` для staging и production, публичный IPv4 и группа файрвола `fitlix-vps`. Используем существующий проект `services` и открытый ключ `fitlix-admin`. По [ADR-0002](../../docs/adr/0002-infrastructure-automation.md) настройку ОС выполняем отдельно с помощью Ansible.

По [ADR-0005](../../docs/adr/0005-local-terraform-state.md) запускаем Terraform на машине `work` из одной рабочей копии с [локальным backend](backend.tf). Проверки выполнены с Terraform 1.12.2 на Linux.

## Инициализация

Из корня репозитория выполните в Bash следующие команды.

```bash
cd deploy/terraform
umask 077
terraform init
terraform workspace show
terraform fmt -check
terraform validate
```

Рабочее пространство должно быть `default`. Terraform сохраняет состояние ресурсов в `terraform.tfstate` рядом с `backend.tf`. Файл `.terraform/terraform.tfstate` содержит служебные настройки backend.

Если инфраструктура уже создана, а файла состояния нет, **до запуска `apply` восстановите состояние**. При ошибке блокировки дождитесь завершения другого процесса и повторите команду. Не отключайте блокировку через `-lock=false`.

Git игнорирует планы `*.tfplan`, состояние, локальные `.tfvars` и каталог `.terraform/`. Храните [файл версий провайдеров](https://developer.hashicorp.com/terraform/language/files/dependency-lock) `.terraform.lock.hcl` в Git.

## Создание VPS

1. В локальном `terraform.tfvars` задайте `work_ipv4 = "192.0.2.1"`, заменив пример публичным IPv4 сервера `work` из панели Timeweb Cloud. Маску `/32` добавляет Terraform. Порт 22 будет доступен только с этого адреса. По [конфигурации staging](staging.tf) порт TCP/443 доступен для HTTPS со всех IPv4. [Подключение CI](ci.tf) добавляет UDP/51820 для WireGuard. [Правило для production](production.tf) открывает TCP/80 для перенаправления на HTTPS. Нужен доступ к существующей зоне `fitlix.ru` в Timeweb Cloud.
2. Проверьте, что `~/.ssh/id_ed25519.pub` соответствует ключу `fitlix-admin` и закрытый ключ доступен через SSH-агент. В переменную окружения `TWC_TOKEN` передайте [токен Timeweb Cloud](https://timeweb.cloud/my/api-keys). Пример для локального файла `~/token` с правами `0600` приведён ниже.
3. Проверьте стоимость Cloud-30 и публичного IPv4 в [калькуляторе Timeweb Cloud](https://timeweb.cloud/prices). Конфигурация проверяет ID и цену тарифа сервера. Адрес оплачивается отдельно с момента выделения, даже если для сервера не нашлось свободного узла.

Для нового VPS один раз добавьте случайное значение для проверки ключа хоста. Не меняйте его при повторных запусках для этого сервера. Храните `terraform.tfvars` в защищённом месте вместе с материалами для восстановления.

```bash
if ! grep -q '^host_check_nonce' terraform.tfvars; then
  printf 'host_check_nonce = "%s"\n' "$(openssl rand -hex 32)" >> terraform.tfvars
fi
terraform fmt terraform.tfvars
```

Для работы с облаком и проверки плана выполните следующие команды.

```bash
export TWC_TOKEN="$(<"$HOME/token")"
export SSH_AUTH_SOCK="/run/user/$(id -u)/openssh_agent"
ssh-add -t 30m ~/.ssh/id_ed25519
ssh-add -T ~/.ssh/id_ed25519.pub
terraform plan -out=fitlix.tfplan
```

Для первого запуска ожидаются девять новых ресурсов — VPS на Ubuntu 26.04 LTS, IPv4 в той же зоне `spb-3`, файрвол с политикой `DROP`, входящие правила TCP/22, TCP/80, TCP/443 и UDP/51820 и две A-записи для `staging.fitlix.ru` и `mailpit-staging.fitlix.ru`. Для добавления HTTP к готовому стенду ожидается только создание `twc_firewall_rule.http`. Существующую [корневую запись](#dns-для-production) обновляем отдельно. Убедитесь, что план сохраняет существующие ресурсы. Применяйте только проверенный план.

```bash
terraform apply fitlix.tfplan
terraform output -raw server_id
terraform output -raw public_ipv4
```

После записи состояния сделайте [резервную копию](#резервная-копия), в том числе при частичном выполнении. Если применение прервалось, сопоставьте `terraform state list` с ресурсами в облаке. Перед повтором сформируйте новый план. Не создавайте дубликат сервера или адреса.

Если при привязке файрвола Timeweb вернул `409 Resource server ... is busy`, дождитесь состояния `on` у сервера. Сверьте ID группы `fitlix-vps` в панели и в `terraform state show twc_firewall.fitlix`. Если Terraform пометил группу как `tainted`, но она создана с политикой `DROP`, пуста и ни к чему не привязана, выполните `terraform untaint twc_firewall.fitlix`. Сохраните копию состояния и проверьте новый план. Ожидаются привязка группы к VPS и создание правила SSH. До применения правила файрвол не ограничивает входящие соединения.

## DNS для production

Сверьте IP из `terraform output -raw public_ipv4` с адресом сервера `fitlix`. В [редакторе DNS Timeweb Cloud](https://timeweb.cloud/docs/domains/dns-records-management) обновите существующую A-запись корня `fitlix.ru` при смене адреса VPS. Не добавляйте второй адрес. На этом домене `www.fitlix.ru` следует за корневой записью. Для обоих имён ожидается единственный IPv4 VPS без AAAA. Сохраните почтовые записи и поддомены других стендов.

В текущем состоянии Terraform учитывает поддомены staging. Для существующей A-записи корня команда `terraform import` с [провайдером 1.8.9](https://github.com/timeweb-cloud/terraform-provider-timeweb-cloud/blob/v1.8.9/docs/resources/dns_rr.md#import) завершилась с ошибкой `required parameter not present: zone_id`. Поэтому после смены адреса проверяйте оба имени отдельно, даже если план пуст.

```bash
terraform output -raw public_ipv4 && echo
for ns in $(dig +short NS fitlix.ru); do
  echo "$ns"
  for host in fitlix.ru www.fitlix.ru; do
    dig +norecurse +noall +answer @"$ns" "$host" A
    dig +norecurse +noall +answer @"$ns" "$host" AAAA
  done
done
getent ahostsv4 fitlix.ru www.fitlix.ru
```

Дождитесь совпадения ответов и проверьте [публичный маршрут Caddy](../README.md#домен-и-https). При расхождении сравните серийные номера зоны командой `dig +short @"$ns" fitlix.ru SOA` и оставшееся время кеширования у резолвера.

## DNS для staging

Перед [настройкой staging](../README.md#staging) сверьте ответ каждого авторитетного сервера и резолвера на `work` с адресом VPS.

```bash
terraform output -raw public_ipv4 && echo
for ns in $(dig +short NS fitlix.ru); do
  echo "$ns"
  dig +short @"$ns" staging.fitlix.ru A
  dig +short @"$ns" mailpit-staging.fitlix.ru A
done
getent ahostsv4 staging.fitlix.ru mailpit-staging.fitlix.ru
```

Обновление записей и истечение отрицательного кеша занимают время. Если в журнале Caddy появилась ошибка `NXDOMAIN`, дождитесь согласованных ответов DNS и автоматического повтора выпуска сертификата. Не пересоздавайте запись и VPS.

## Проверка SSH

В панели проверьте привязку IPv4 к `fitlix` и группу `fitlix-vps`. До первой перезагрузки запустите `./verify-host.sh` на `work`. При создании VPS Terraform передаёт случайное значение через API Timeweb. При первом запуске cloud-init вычисляет SHA-256 этого значения и ключа хоста Ed25519. [Скрипт](verify-host.sh) сравнивает результат с локальным расчётом, сохраняет подтверждённый ключ в `known_hosts` и проверяет вход по ключу администратора.

Если SSH уже доступен, но файл `/run/fitlix-host-check` ещё не появился, дождитесь окончания cloud-init и повторите проверку. После перезагрузки временный файл исчезнет. Если ключ не был сохранён, сверьте отпечаток через [консоль Timeweb Cloud](https://timeweb.cloud/docs/cloud-servers/manage-servers/console) командой `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` перед доверием новому ключу. При несовпадении остановитесь.

До [настройки ОС через Ansible](../ansible/README.md) для проверки используйте `root`. После применения `site.yml` вход по SSH для root закрыт. В дальнейшем используйте `fitlix-admin`. Скрипт `verify-host.sh` предназначен только для первоначальной проверки нового VPS.

```bash
ip=$(terraform output -raw public_ipv4)
login=fitlix-admin  # до настройки ОС укажите root
ssh -F /dev/null -S none -o StrictHostKeyChecking=yes -o BatchMode=yes -o IdentitiesOnly=yes \
  -o HostKeyAlgorithms=ssh-ed25519 -o UpdateHostKeys=no -i ~/.ssh/id_ed25519.pub "$login@$ip" \
  'id -un && hostname && nproc && cat /etc/os-release && free -h && lsblk'
terraform plan -detailed-exitcode
```

Ожидаются выбранный пользователь, имя узла `fitlix`, Ubuntu 26.04 LTS, 1 vCPU, около 2 ГБ памяти и системный диск 30 ГБ. Повторный план должен завершиться с кодом `0` без изменений. После работы выполните `unset TWC_TOKEN`.

При создании этого VPS Timeweb назначил пароль root, хотя в Terraform задано `is_root_password_required = false`. Парольный вход по SSH отключён. В состоянии Terraform остаются секреты, в том числе данные доступа к консоли.

При смене адреса `work` обновите `work_ipv4` в `terraform.tfvars`, проверьте, что план меняет только правило SSH, и примените его с `work`. Проверьте новое соединение перед закрытием текущего сеанса и обновите копию состояния.

## Резервная копия

Файл `terraform.tfstate.backup` хранит предыдущую версию на том же диске. После каждого изменения состояния дождитесь завершения Terraform и зашифруйте актуальный файл с помощью [age](https://github.com/FiloSottile/age). Храните проверенную копию вне `work`.

После подключения staging проверенная зашифрованная копия состояния и переменных также размещена на VPS в `/var/backups/fitlix/terraform` с доступом только для root. Ключ расшифровки остаётся за пределами VPS. При потере сервера для восстановления понадобится независимая копия.

### Перенос на личный компьютер

На `work` один раз создайте ключ восстановления. Сохраните его в менеджере паролей отдельно от копий. Для последующих копий используйте тот же ключ.

```bash
umask 077
mkdir -p ~/.config/age
age-keygen -o ~/.config/age/fitlix.key
```

Выполните из `deploy/terraform` на `work`.

```bash
(
  set -euo pipefail
  umask 077
  key="$HOME/.config/age/fitlix.key"
  backup_dir="$HOME/fitlix-backups"
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  mkdir -p -m 700 "$backup_dir"
  for ext in tfstate tfvars; do
    file="$stamp.$ext.age"
    test -s "terraform.$ext"
    test ! -e "$backup_dir/$file"
    age -r "$(age-keygen -y "$key")" -o "$backup_dir/$file" "terraform.$ext"
    age -d -i "$key" "$backup_dir/$file" | cmp - "terraform.$ext"
    (cd "$backup_dir" && sha256sum "$file" | tee "$file.sha256")
  done
)
```

На личном компьютере подставьте метку времени из имён проверенных файлов и SSH-адрес машины `work`. В примере используется псевдоним из локального SSH-конфига.

```bash
umask 077
stamp=20261218T120000Z
scp "work:fitlix-backups/$stamp.*" . &&
  sha256sum -c "$stamp.tfstate.age.sha256" "$stamp.tfvars.age.sha256"
```

На macOS для сверки можно заменить `sha256sum` на `shasum -a 256`. Убедитесь, что ключ восстановления доступен при потере `work`.

### Копия с паролем на отдельном носителе

Укажите существующий каталог на подключённом отдельном носителе. Сохраните пароль в менеджере паролей отдельно от копии.

```bash
set -o pipefail
backup_dir="/media/$USER/BACKUP/fitlix"
backup="$backup_dir/$(date -u +%Y%m%dT%H%M%SZ).tfstate.age"
test -s terraform.tfstate && test ! -e "$backup" &&
  age -p -o "$backup" terraform.tfstate &&
  age -d "$backup" | cmp - terraform.tfstate
```

При проверке введите пароль повторно. Код возврата `0` означает, что расшифрованная копия совпала с рабочим файлом. При ошибке сохраните предыдущую проверенную копию и повторите резервное копирование.

## Восстановление

Остановите операции Terraform. В инициализированном каталоге укажите путь к последней проверенной копии. Сначала расшифруйте её в отдельный файл и проверьте список ресурсов. Для копии с паролем уберите аргумент `-i "$HOME/.config/age/fitlix.key"`.

```bash
umask 077
backup="/media/$USER/BACKUP/fitlix/20261218T120000Z.tfstate.age"
candidate=$(mktemp ./terraform.tfstate.restore.XXXXXX) &&
  age -d -i "$HOME/.config/age/fitlix.key" "$backup" > "$candidate" &&
  terraform state list -state="$candidate"
```

Продолжайте только после успешной расшифровки и сверки списка с ресурсами Fitlix. Если текущий файл повреждён, предварительно переименуйте его, например в `terraform.tfstate.damaged`, сохранив прежние копии. Если утрачен `terraform.tfvars`, восстановите его из копии с той же меткой времени командой `age -d -i "$HOME/.config/age/fitlix.key" -o terraform.tfvars "${backup%.tfstate.age}.tfvars.age"`. Перед проверкой плана снова задайте `TWC_TOKEN`.

```bash
test -s "$candidate" && test ! -e terraform.tfstate &&
  mv "$candidate" terraform.tfstate && terraform plan
```

Если план предлагает создать уже существующий VPS, заменить или удалить ресурсы, выясните причину расхождений до `apply`. Восстановление файла меняет только сведения Terraform об инфраструктуре.

## Проверка без VPS

Из `deploy/terraform` скопируйте только `backend.tf` во временный каталог. Выполняйте дальнейшие шаги **только в нём**. [Встроенный ресурс `terraform_data`](https://developer.hashicorp.com/terraform/language/resources/terraform-data) не требует ключей облака.

```bash
workdir=$(mktemp -d) && cp backend.tf "$workdir/" && cd "$workdir" && pwd
```

Создайте во временном каталоге файл `test.tf`.

```hcl
variable "revision" { type = number }

resource "terraform_data" "check" {
  input = var.revision
}
```

1. Выполните `terraform init`, `terraform fmt -check` и `terraform validate`. Запустите `terraform apply -var=revision=1` и подтвердите запись словом `yes`.
2. Запустите `terraform apply -var=revision=2` и оставьте запрос подтверждения открытым.
3. Во втором терминале перейдите в каталог, который вывел `pwd`. Команда `terraform apply -lock-timeout=0s -var=revision=2` должна завершиться с ошибкой `Error acquiring the state lock`.
4. В первом терминале ответьте `no`. Во втором повторите команду и подтвердите запись. Проверьте, что `terraform show` выводит `input = 2`, а `terraform show terraform.tfstate.backup` — `input = 1`.
5. Во временном каталоге восстановите первую версию командой `cp terraform.tfstate.backup terraform.tfstate`. Для `terraform plan -var=revision=1` изменений нет, для `terraform plan -var=revision=2` ожидается одно обновление. После проверки удалите временный каталог.
