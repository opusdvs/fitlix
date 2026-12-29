plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.serialization)
}

android {
    namespace = "ru.fitlix.app"
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }

    defaultConfig {
        applicationId = "ru.fitlix.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 3
        versionName = "0.1.0"
        manifestPlaceholders["launcherActivity"] = ".MainActivity"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            manifestPlaceholders["debugSecurityConfig"] = "@null"
            buildConfigField("String", "ORIGIN", "\"https://localhost:8443\"")
        }
        release {
            buildConfigField("String", "ORIGIN", "\"https://fitlix.ru\"")
        }
        create("stage") {
            applicationIdSuffix = ".stage"
            versionNameSuffix = "-stage"
            manifestPlaceholders["launcherActivity"] = ".StageActivity"
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("String", "ORIGIN", "\"https://staging.fitlix.ru\"")
        }
    }

    // A developer can opt in to the local Caddy CA without changing the release trust store.
    if (file("src/localCa/res/raw/fitlix_local_ca.crt").isFile) {
        sourceSets.getByName("debug").res.directories.add("src/localCa/res")
        buildTypes.getByName("debug").manifestPlaceholders["debugSecurityConfig"] = "@xml/local_network_security"
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }

    installation {
        installOptions.add("-r")
    }
}

dependencies {
    val composeBom = platform(libs.compose.bom)
    implementation(composeBom)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.coroutines.android)
    implementation(libs.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.compose.material3)
    debugImplementation(libs.compose.preview)
    debugImplementation(libs.compose.tooling)
    debugImplementation(libs.compose.test.manifest)

    testImplementation(libs.junit)
    testImplementation(libs.mockwebserver)
    testImplementation(libs.coroutines.test)
    androidTestImplementation(composeBom)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.compose.ui.test)
}
