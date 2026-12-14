import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// App-link hosts (ACC-3): the same APP_LINK_HOSTS dart-define the app checks.
// Flutter hands the defines to Gradle as comma-separated base64 "KEY=value".
val appLinkHosts: List<String> =
    (project.findProperty("dart-defines") as String?)
        ?.split(",")
        ?.map { String(Base64.getDecoder().decode(it)) }
        ?.firstOrNull { it.startsWith("APP_LINK_HOSTS=") }
        ?.substringAfter("=")
        ?.split(",")
        ?.map { it.trim().lowercase() }
        ?.filter { it.isNotEmpty() }
        .orEmpty()

android {
    // REL-3: the backup and device-transfer rules live in their own resource
    // folder, so main/res/xml stays empty (no network security config there,
    // privacy_manifest_test).
    sourceSets["main"].res.srcDirs("src/main/res", "src/main/res-backup")
    // Kept in step with applicationId below; see the warning there.
    namespace = "com.quanby.einvoicing.dev"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_11.toString()
    }

    defaultConfig {
        // Use a real, unique application id.
        //
        // It was `com.example.mobile`, the Android sample namespace, which Play
        // rejects and which any other app could also claim.
        //
        // Accounting (MOB-3): the store ID. Debug builds add ".dev" (below), so
        // a development build installs beside the store app. The Kotlin
        // namespace stays com.quanby.einvoicing.dev; it is not user-visible.
        //
        // WARNING: this value CANNOT be changed after the first store publish.
        // Changing it produces a different app: existing installs never receive
        // the update, and the old id can never be reused. Decide it once.
        applicationId = "com.quanby.einvoicing"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        // PRD D13 / FND-2: Android 9 (API 28) and later (hardware-backed
        // Keystore). Flutter's default is lower; see docs/support-matrix.md.
        minSdk = 28
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName

        // Three intent-filter slots; unused ones repeat the first host. With
        // no APP_LINK_HOSTS they name a reserved domain nothing can open.
        require(appLinkHosts.size <= 3) { "APP_LINK_HOSTS takes at most 3 hosts" }
        for (slot in 0..2) {
            manifestPlaceholders["appLinkHost$slot"] =
                appLinkHosts.getOrNull(slot) ?: appLinkHosts.firstOrNull() ?: "applinks.invalid"
        }
    }

    signingConfigs {
        create("release") {
            // Real signing material is never committed.
            //
            // Release builds were signed with the DEBUG keystore, whose key is
            // shipped with the Android SDK and identical on every machine.
            // Anyone could produce a build the device would accept as an
            // update to this app.
            //
            // Values come from android/key.properties (gitignored) or, in CI,
            // from the environment. Both are absent on a fresh clone, and the
            // block below leaves the config unsigned rather than silently
            // falling back to debug keys.
            val keyProps = Properties()
            val keyPropsFile = rootProject.file("key.properties")
            if (keyPropsFile.exists()) {
                keyPropsFile.inputStream().use { keyProps.load(it) }
            }

            val storePath = keyProps.getProperty("storeFile")
                ?: System.getenv("ANDROID_KEYSTORE_PATH")
            val storePass = keyProps.getProperty("storePassword")
                ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
            val alias = keyProps.getProperty("keyAlias")
                ?: System.getenv("ANDROID_KEY_ALIAS")
            val aliasPass = keyProps.getProperty("keyPassword")
                ?: System.getenv("ANDROID_KEY_PASSWORD")

            if (storePath != null && storePass != null && alias != null && aliasPass != null) {
                storeFile = file(storePath)
                storePassword = storePass
                keyAlias = alias
                keyPassword = aliasPass
            }
        }
    }

    buildTypes {
        debug {
            // com.quanby.einvoicing.dev: development builds never replace the
            // store app on a device.
            applicationIdSuffix = ".dev"
        }
        release {
            // Signed with the release config when keystore material is
            // present. When it is absent the build fails rather than emitting
            // a debug-signed release — see the check below.
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

// Fail the build rather than ship a release nobody can update.
// Without this, an absent keystore produces an unsigned or debug-signed APK
// that installs fine locally and is rejected — or worse, silently accepted —
// downstream.
tasks.whenTaskAdded {
    if (name.contains("assembleRelease") || name.contains("bundleRelease")) {
        doFirst {
            val cfg = android.signingConfigs.getByName("release")
            if (cfg.storeFile == null) {
                throw GradleException(
                    "Release signing is not configured. Provide android/key.properties " +
                        "(storeFile, storePassword, keyAlias, keyPassword) or the " +
                        "ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / " +
                        "ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD environment variables. " +
                        "Never commit the keystore or its passwords."
                )
            }
        }
    }
}

flutter {
    source = "../.."
}
