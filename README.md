# Fitlix

Fitlix — дневник силовых и кардиотренировок. Начните тренировку в браузере и продолжите на Android. Планы и результаты сохраняются в одном аккаунте с входом по коду из письма.

[Открыть Fitlix](https://fitlix.ru/) · [Скачать APK для Android 8.0 и новее](https://github.com/opusdvs/fitlix/releases/download/v0.1.0/fitlix-0.1.0-3.apk) · [Как установить APK](android/README.md#установка-на-телефон)

## Возможности

- Планируйте занятия в календаре и повторяйте прошлые тренировки.
- Выбирайте упражнения с демонстрациями техники из каталога или добавляйте свои.
- Записывайте вес и повторения в каждом подходе, а для кардио — время и дистанцию.
- Смотрите историю упражнений и сравнивайте результаты с предыдущим занятием.

[Инструкции и сценарии (Runbook)](RUNBOOK.md) · [История изменений](CHANGELOG.md) · [support@fitlix.ru](mailto:support@fitlix.ru)

## Разработка

Для локального запуска используйте [Docker Compose](RUNBOOK.md#локальный-запуск). Перед первой правкой из корня проекта установите Git Hooks и проверьте конфигурацию.

```bash
python3 ci/bootstrap.py
export PATH="$PWD/.tools/bin:$PATH"
lefthook validate
lefthook check-install
```

[Руководство разработчика](docs/development.md) описывает зависимости, Conventional Commits и общие для Lefthook и GitHub Actions проверки. Для запуска без Git используйте `python3 ci/quality.py fast` или `python3 ci/quality.py full`.
