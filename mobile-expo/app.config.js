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
  },
  plugins: [...(config.plugins ?? []), './plugins/with-release-signing'],
});
