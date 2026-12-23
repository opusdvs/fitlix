#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

keys="$HOME/.config/fitlix/android"
store="$keys/fitlix.p12"
password="$keys/password"
if [[ ! -s $store || ! -s $password ]]; then
    echo "Восстановите fitlix.p12 и password из резервной копии в $keys." >&2
    exit 1
fi

# Закрепляем сертификат первой сборки, чтобы обновления принимались поверх неё.
expected=0cd5cc9dfbc6f0b12f69b8a355faa304117b09629b6f9fa6c9b6be004bcbe65a
if [[ -z ${JAVA_HOME:-} ]]; then
    java_path=$(readlink -f "$(command -v java)")
    export JAVA_HOME=${java_path%/bin/java}
fi
if ! cert=$("$JAVA_HOME/bin/keytool" -exportcert -alias fitlix -keystore "$store" \
    -storetype PKCS12 -storepass:file "$password" | sha256sum); then
    echo "Проверьте хранилище Fitlix, пароль и наличие ключа fitlix." >&2
    exit 1
fi
if [[ ${cert%% *} != "$expected" ]]; then
    echo "Сертификат не совпадает с сертификатом Fitlix. Восстановите исходный ключ." >&2
    exit 1
fi

sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
tools="$sdk/build-tools/36.0.0"
analyzer="$sdk/cmdline-tools/latest/bin/apkanalyzer"
if [[ ! -x $analyzer || ! -x $tools/apksigner || ! -x $tools/zipalign ]]; then
    echo "Проверьте ANDROID_HOME и установку Command-line Tools (latest) и Build Tools 36.0.0." >&2
    exit 1
fi
./gradlew :app:assembleRelease
unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
"$tools/zipalign" -c -P 16 4 "$unsigned"

summary=$("$analyzer" apk summary "$unsigned")
read -r package code version <<< "$summary"
if [[ $package != ru.fitlix.app || ! $code =~ ^[0-9]+$ || ! $version =~ ^[a-zA-Z0-9._-]+$ ]] ||
    [[ $("$analyzer" manifest debuggable "$unsigned") != false ]]; then
    echo "Ожидается release APK ru.fitlix.app с отключённой отладкой." >&2
    exit 1
fi

# Предыдущая сборка остаётся доступной до успешной проверки новой.
out=app/build/outputs/signed
mkdir -p "$out"
tmp=$(mktemp -d "$out/.sign.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
apk="fitlix-$version-$code.apk"
"$tools/apksigner" sign --ks "$store" --ks-type PKCS12 --ks-key-alias fitlix \
    --ks-pass "file:$password" --v4-signing-enabled false --out "$tmp/$apk" "$unsigned"
report=$("$tools/apksigner" verify --verbose --print-certs "$tmp/$apk")
if ! grep -Fx "Signer #1 certificate SHA-256 digest: $expected" <<< "$report"; then
    echo "Подпись APK не соответствует сертификату Fitlix." >&2
    exit 1
fi
(cd "$tmp" && sha256sum "$apk" > "$apk.sha256")
mv "$tmp/$apk" "$tmp/$apk.sha256" "$out/"
echo "Готово: $out/$apk и $out/$apk.sha256"
