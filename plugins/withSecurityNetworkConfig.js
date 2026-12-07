/**
 * Cleartext HTTP Android (05 §6.2).
 *
 * Android 9+ bloquea `http://` por defecto. Este plugin pone
 * `android:usesCleartextTraffic=true` solo cuando `APP_ENV !== 'production'`.
 * En production permanece estrictamente en `false` (sin bypass).
 *
 * Compatible con `withSslPinning.js`: si el pinning está activo, ese plugin
 * fuerza cleartext=false y `networkSecurityConfig` (debe ir *después* en app.json).
 */

const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

function resolveAppEnv() {
  return String(process.env.APP_ENV ?? process.env.EXPO_PUBLIC_APP_ENV ?? 'production')
    .trim()
    .toLowerCase();
}

/**
 * @param {import('expo/config-plugins').ExpoConfig} config
 * @param {{ isProd?: boolean }} [props]
 */
function withSecurityNetworkConfig(config, props = {}) {
  const env = resolveAppEnv();
  const isProd =
    typeof props.isProd === 'boolean' ? props.isProd : env === 'production';

  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    // Production: nunca cleartext. Dev/preview: permitir LAN / emulador http://
    app.$['android:usesCleartextTraffic'] = isProd ? 'false' : 'true';
    return cfg;
  });
}

module.exports = withSecurityNetworkConfig;
