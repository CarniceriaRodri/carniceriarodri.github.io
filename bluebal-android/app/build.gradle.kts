plugins { id("com.android.application") }

android {
    namespace = "es.carniceriarodri.bluebal"
    compileSdk = 35

    defaultConfig {
        applicationId = "es.carniceriarodri.bluebal"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }
}

dependencies {
    implementation("androidx.core:core:1.13.1")
}
