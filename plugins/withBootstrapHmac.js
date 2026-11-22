/**
 * Inyecta KMCERO_BOOTSTRAP_HMAC / KMCERO_BOOTSTRAP_KID en el binario nativo
 * (sin prefijo EXPO_PUBLIC → no van al bundle JS).
 *
 * - Android: el módulo `kmcero-keystore` ya lee getenv en build.gradle → BuildConfig.
 *   Este plugin escribe gradle.properties del proyecto app por si el módulo hereda props.
 * - iOS: añade KmceroBootstrapHmac / KmceroBootstrapKid al Info.plist.
 *
 * En EAS: define Secrets `KMCERO_BOOTSTRAP_HMAC` (+ opcional `KMCERO_BOOTSTRAP_KID`).
 */

const { withInfoPlist, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

function readBootstrapEnv() {
  const hmac = String(process.env.KMCERO_BOOTSTRAP_HMAC || '').trim();
  const kid = String(process.env.KMCERO_BOOTSTRAP_KID || 'legacy').trim() || 'legacy';
  return { hmac, kid };
}

/**
 * @param {import('expo/config-plugins').ExpoConfig} config
 */
function withBootstrapHmac(config) {
  const { hmac, kid } = readBootstrapEnv();

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const propsPath = path.join(root, 'android', 'gradle.properties');
      // Solo si ya existe android/ (prebuild). El módulo también lee getenv directamente.
      if (fs.existsSync(path.dirname(propsPath))) {
        let contents = fs.existsSync(propsPath) ? fs.readFileSync(propsPath, 'utf8') : '';
        const lines = contents.split(/\r?\n/).filter((l) => !/^\s*KMCERO_BOOTSTRAP_(HMAC|KID)\s*=/.test(l));
        if (hmac) {
          lines.push(`KMCERO_BOOTSTRAP_HMAC=${hmac}`);
        }
        lines.push(`KMCERO_BOOTSTRAP_KID=${kid}`);
        fs.mkdirSync(path.dirname(propsPath), { recursive: true });
        fs.writeFileSync(propsPath, `${lines.filter(Boolean).join('\n')}\n`, 'utf8');
      }
      return cfg;
    },
  ]);

  config = withInfoPlist(config, (cfg) => {
    if (hmac) {
      cfg.modResults.KmceroBootstrapHmac = hmac;
    } else {
      delete cfg.modResults.KmceroBootstrapHmac;
    }
    cfg.modResults.KmceroBootstrapKid = kid;
    return cfg;
  });

  return config;
}

module.exports = withBootstrapHmac;
