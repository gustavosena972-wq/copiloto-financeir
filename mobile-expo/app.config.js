// app.json holds the defaults (the test build, package ".beta"). The release
// workflow sets these variables to build the store app instead.
module.exports = ({ config }) => ({
  ...config,
  version: process.env.APP_VERSION || config.version,
  android: {
    ...config.android,
    package: process.env.ANDROID_PACKAGE || config.android.package,
    versionCode: Number(process.env.ANDROID_VERSION_CODE) || config.android.versionCode,
    permissions: ['com.android.vending.BILLING'],
    // Added by libraries, not used here: files go through the system picker and share sheet.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    // Financial data and the session must not go to the phone's Google Drive backup.
    allowBackup: false,
  },
  plugins: [
    ...(config.plugins ?? []),
    // The code shrinker removed classes that WorkManager (reminders) only finds by name, and the app closed on opening.
    ['expo-build-properties', { android: { enableMinifyInReleaseBuilds: false } }],
    './plugins/with-release-signing',
  ],
});
