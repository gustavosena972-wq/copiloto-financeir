// Signs the release build with the upload key when CI provides it
// (ANDROID_KEYSTORE_PATH and friends). Without them the build stays debug-signed.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = config => withAppBuildGradle(config, cfg => {
  if (!process.env.ANDROID_KEYSTORE_PATH) return cfg;
  let g = cfg.modResults.contents;
  if (g.includes('ANDROID_KEYSTORE_PATH')) return cfg;
  const release = `
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }`;
  g = g.replace(/signingConfigs\s*\{/, m => m + release);
  const before = g;
  g = g.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
  if (g === before) throw new Error('with-release-signing: could not switch the release build to the upload key');
  cfg.modResults.contents = g;
  return cfg;
});
