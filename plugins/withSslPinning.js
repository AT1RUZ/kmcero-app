/**
 * TLS pinning Android vía network_security_config (parity despachador F8 / guía 04 §5.13).
 *
 * - EXPO_PUBLIC_ENABLE_TLS_PINNING=true → inyecta XML + android:networkSecurityConfig
 * - Pins desde EXPO_PUBLIC_TLS_PINS (SPKI SHA-256 base64, separados por coma)
 * - Host: EXPO_PUBLIC_TLS_PIN_HOST (default www.kmcero.cu)
 *
 * Sin pins y flag ON → error en prebuild/EAS (no silencioso).
 * Flag OFF → no modifica el manifiesto (la app funciona en Expo Go / túneles).
 */

const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

function parsePins(raw) {
  return String(raw || '')
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function isPinningEnabled() {
  return process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING === 'true';
}

function buildNetworkSecurityXml(host, pins) {
  const pinTags = pins
    .map((pin) => `            <pin digest="SHA-256">${pin}</pin>`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por plugins/withSslPinning.js — no editar a mano en android/ -->
<network-security-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="true">${host}</domain>
        <pin-set>
${pinTags}
        </pin-set>
    </domain-config>

    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;
}

/**
 * @param {import('expo/config-plugins').ExpoConfig} config
 * @param {{ force?: boolean }} [props]
 */
function withSslPinning(config, props = {}) {
  const enabled = props.force === true || isPinningEnabled();
  if (!enabled) {
    return config;
  }

  const pins = parsePins(process.env.EXPO_PUBLIC_TLS_PINS);
  const host = (process.env.EXPO_PUBLIC_TLS_PIN_HOST || 'www.kmcero.cu').trim();

  if (pins.length === 0) {
    throw new Error(
      'withSslPinning: EXPO_PUBLIC_ENABLE_TLS_PINNING=true pero EXPO_PUBLIC_TLS_PINS está vacío. ' +
        'Rellena pins SPKI SHA-256 (base64) o desactiva el flag.',
    );
  }

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const xmlDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/res/xml',
      );
      fs.mkdirSync(xmlDir, { recursive: true });

      // Copia de referencia en config/ (opcional) + XML generado con pins del env.
      const projectXml = path.join(
        cfg.modRequest.projectRoot,
        'config/network_security_config.xml',
      );
      const generated = buildNetworkSecurityXml(host, pins);
      fs.writeFileSync(projectXml, generated, 'utf8');
      fs.writeFileSync(path.join(xmlDir, 'network_security_config.xml'), generated, 'utf8');
      return cfg;
    },
  ]);

  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    app.$['android:usesCleartextTraffic'] = 'false';
    return cfg;
  });

  return config;
}

module.exports = withSslPinning;
