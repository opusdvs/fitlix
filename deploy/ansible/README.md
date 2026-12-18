# Настройка ОС общего VPS Fitlix

По [ADR-0002](../../docs/adr/0002-infrastructure-automation.md) Ansible настраивает Ubuntu 26.04 на общем сервере staging и production. Облачным файрволом управляет Terraform. Порт 22 доступен с машины `work`. Docker Engine и Compose устанавливаем при [подготовке production](../README.md).

| Сценарий | Вход по SSH | Назначение |
|---|---|---|
| [bootstrap.yml](bootstrap.yml) | `root` | Один раз на новом VPS создать администратора и проверить его доступ |
| [site.yml](site.yml) | `fitlix-admin` | Настроить ОС и повторно применять изменения через `sudo` |
| [production.yml](production.yml) | `fitlix-admin` | После настройки ОС установить Docker CE, запустить PostgreSQL production и общий Caddy |
| [staging.yml](staging.yml) | `fitlix-admin` | После [подготовки образов и ключа](../README.md#staging) запустить staging и подключить HTTPS с паролем |
| [delivery.yml](delivery.yml) | `fitlix-admin` | [Подключить CI к подготовленным стендам через WireGuard](../ci.md) |

## Подготовка на work

Сначала [проверьте ключ хоста](../terraform/README.md#проверка-ssh) и сохраните его в `~/.ssh/known_hosts`. При несовпадении ключа остановитесь и сверьте отпечаток через консоль Timeweb Cloud.

Сценарии проверены с `ansible-core` 2.20.1 и Python 3.14. Дополнительные коллекции не нужны. На Ubuntu 26.04 для системной установки используйте `sudo apt-get install --no-install-recommends ansible-core`. На текущей машине `work` Ansible уже установлен для пользователя в `~/.local/opt/ansible-core`, команды доступны в `~/.local/bin`.

Из корня репозитория в Bash перейдите в каталог с [ansible.cfg](ansible.cfg). В выводе `ansible-playbook --version` проверьте путь к этому файлу. Для подключения используем ключ из SSH-агента. Если он уже загружен, пропустите `ssh-add -t`.

```bash
cd deploy/ansible
ansible-playbook --version
export SSH_AUTH_SOCK="/run/user/$(id -u)/openssh_agent"
ssh-add -t 30m ~/.ssh/id_ed25519
ssh-add -T ~/.ssh/id_ed25519.pub
ip=$(terraform -chdir=../terraform output -raw public_ipv4)
ssh-keygen -F "$ip" -f ~/.ssh/known_hosts
options=(-F /dev/null -S none -o ConnectTimeout=10 -o BatchMode=yes
  -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no
  -o HostKeyAlgorithms=ssh-ed25519 -i "$HOME/.ssh/id_ed25519.pub")
ansible-playbook -i "$ip," --syntax-check bootstrap.yml
ansible-playbook -i "$ip," --syntax-check site.yml
```

При ошибке исправьте причину до запуска сценариев. Запятая в `"$ip,"` задаёт inventory из одного адреса. Команда `terraform output` читает локальное состояние. Токен Timeweb для настройки ОС не нужен.

## Первый запуск

Только на новом VPS откройте в отдельном терминале сеанс `root` с проверенным ключом хоста. Сохраните его до окончания [проверки](#проверка). В основном терминале выполните команды из каталога `deploy/ansible`.

```bash
ansible-playbook -i "$ip," bootstrap.yml
ssh "${options[@]}" "fitlix-admin@$ip" 'id -un && sudo -n id -u'
```

Ожидаются `fitlix-admin` и `0`. У администратора заблокирован пароль, а `sudo` даёт полные права без запроса пароля. Роль `admin` управляет всем файлом `authorized_keys` этого пользователя и копирует в него только `~/.ssh/id_ed25519.pub` с `work`. Не используйте этот ключ для CI/CD.

## Применение настроек

Для повторной настройки выполните [команды на work](#подготовка-на-work) и запускайте только `site.yml`. При изменении SSH держите открытым дополнительный сеанс администратора.

```bash
ansible-playbook -i "$ip," site.yml --check
ansible-playbook -i "$ip," site.yml
```

Первый запуск с `--check` показывает ожидаемые изменения. При применении Ansible проверяет вход и `sudo` в отдельном соединении, настраивает пакеты, имя `fitlix`, UTC, синхронизацию через chrony и [ежедневные обновления безопасности Ubuntu](https://ubuntu.com/server/docs/how-to/software/automatic-updates/). Если появился `/run/reboot-required`, запланируйте перезагрузку вручную.

Роль `ssh` проверяет синтаксис и итоговые параметры [OpenSSH](roles/ssh/files/00-fitlix.conf). При изменении файла она перечитывает настройки без остановки службы и заново проверяет доступ администратора с `work`. После этого прямой вход по SSH для `root` закрыт.

На новом сервере можно сразу установить доступные обновления безопасности. Следующие запуски выполнит таймер `apt-daily-upgrade.timer`.

```bash
ansible -i "$ip," all -u fitlix-admin -b -m ansible.builtin.command -a "/usr/bin/unattended-upgrade --verbose"
```

## Проверка

```bash
ssh "${options[@]}" "fitlix-admin@$ip" '
  set -e
  id -un
  sudo -n id -u
  hostname
  sudo -n visudo -c
  sudo -n /usr/sbin/sshd -t
  timedatectl show -p Timezone -p NTPSynchronized
  systemctl is-active ssh.service chrony.service apt-daily.timer apt-daily-upgrade.timer
  apt-config shell update APT::Periodic::Update-Package-Lists \
    upgrade APT::Periodic::Unattended-Upgrade reboot Unattended-Upgrade::Automatic-Reboot
'
ssh "${options[@]}" "root@$ip" true
```

Ожидаются `fitlix-admin`, `0`, `fitlix`, успешные проверки sudo и SSH, `Etc/UTC`, `NTPSynchronized=yes` и четыре строки `active`. Для APT ожидаются `update='1'`, `upgrade='1'`, `reboot='false'`. Последняя команда должна завершиться с `Permission denied (publickey)`. Тайм-аут или ошибка проверки ключа хоста не подтверждают запрет входа.

Сразу повторите `ansible-playbook -i "$ip," site.yml`. Критерий готовности M1 — `changed=0`, `unreachable=0`, `failed=0`. Теперь можно закрыть резервный сеанс.

## Восстановление доступа

При ошибке проверки или применения нового файла SSH Ansible пытается вернуть предыдущую конфигурацию через действующее соединение. Если соединение потеряно, используйте резервный сеанс или [консоль Timeweb Cloud](https://timeweb.cloud/docs/cloud-servers/manage-servers/console) с учётными данными root.

1. Проверьте `sshd -t`, `sshd -T`, `journalctl -u ssh.service` и `visudo -c`. Если причина в новом файле `/etc/ssh/sshd_config.d/00-fitlix.conf`, верните его предыдущую версию из копии с суффиксом `~` в том же каталоге. При первой установке перенесите неисправный файл за пределы `sshd_config.d`. Перед `systemctl reload ssh.service` убедитесь, что `sshd -t` проходит, а парольный и интерактивный входы отключены.
2. Сверьте ключ в `/home/fitlix-admin/.ssh/authorized_keys` с открытым ключом на `work`. Каталог `.ssh` и файл должны принадлежать `fitlix-admin` с правами `0700` и `0600` соответственно. Проверьте правило `/etc/sudoers.d/fitlix-admin` и права `0440`.
3. Проверьте новый вход администратора с `work` и `sudo -n id -u`. Исправьте причину сбоя, повторите `site.yml` и все проверки, включая отказ для root.
