#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../android"

export PATH="${ANDROID_HOME:?Android SDK required}/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
image="system-images;android-${1:?API level required};default;x86_64"
sdkmanager 'platforms;android-37.1' 'build-tools;36.0.0' platform-tools emulator "$image"

# Keep the AVD registration and images in the same directory for both tools.
export ANDROID_AVD_HOME="${RUNNER_TEMP:-$PWD/build}/avd"
mkdir -p "$ANDROID_AVD_HOME" build/emulator
avdmanager create avd --name fitlix --package "$image" --device pixel_5
"$ANDROID_HOME/emulator/emulator" -list-avds | grep -Fx fitlix

"$ANDROID_HOME/emulator/emulator" @fitlix -no-window -no-audio -no-snapshot -no-boot-anim \
    -gpu swiftshader -no-metrics -accel on > build/emulator/emulator.log 2>&1 &
emulator_pid=$!
cleanup() {
    if [[ $? != 0 ]]; then
        timeout 15 adb logcat -d > build/emulator/logcat.log || true
    fi
    kill "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT

wait_for_boot() {
    timeout 300 adb -e wait-for-device shell 'until getprop sys.boot_completed | grep -qx 1; do sleep 2; done'
}
wait_for_boot
if [[ $1 == 37.* ]]; then
    # The API 37 ranchu mapper crashes system_server when the launcher reads
    # recent task thumbnails. Only disable these on this disposable AVD.
    adb -e root
    adb -e wait-for-device shell cmd overlay fabricate --target android --name FitlixTest \
        android:bool/config_disableTaskSnapshots 0x12 1
    adb -e shell cmd overlay enable --user 0 com.android.shell:FitlixTest
    # WindowManager reads this resource at startup.
    adb -e reboot
    wait_for_boot
    adb -e shell cmd overlay lookup android android:bool/config_disableTaskSnapshots | grep -Fx true
fi
adb shell input keyevent 82
# Exercise window insets with a real software keyboard even on AVDs with hw.keyboard=yes.
adb shell settings put secure show_ime_with_hard_keyboard 1
./gradlew connectedDebugAndroidTest

# AGP can exit successfully after an APK installation failure with zero tests.
if ! grep -q '<testcase ' app/build/outputs/androidTest-results/connected/debug/TEST-*.xml; then
    echo "No Android tests ran on API $1" >&2
    exit 1
fi
