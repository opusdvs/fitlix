package ru.fitlix.app

import android.app.Activity
import android.os.Build
import android.os.Bundle
import androidx.test.runner.AndroidJUnitRunner

class FitlixTestRunner : AndroidJUnitRunner() {
    override fun callActivityOnCreate(activity: Activity, icicle: Bundle?) {
        super.callActivityOnCreate(activity, icicle)
        // API 37's ranchu mapper aborts system_server when the test activity
        // moves to the background and TaskSnapshotPersister reads its buffer.
        if (Build.VERSION.SDK_INT == 37 && Build.HARDWARE == "ranchu") {
            activity.setRecentsScreenshotEnabled(false)
        }
    }
}
