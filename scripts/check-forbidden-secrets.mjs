/**
 * CI / local: falla si hay indicios de secretos de backend o DEV_* embebidos
 * en archivos de configuración versionados (06 §8.1 / §9.3).
 *
 * No lee `.env` real (gitignored). Escanea eas.json, app.json, .env.example, package.json,
 * App.tsx, index.ts y el código de src/ y plugins/.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Nombres prohibidos como EXPO_PUBLIC_* en configs versionadas. */
const FORBIDDEN_EXPO_PUBLIC = [
  'EXPO_PUBLIC_JWT_SECRET',
  'EXPO_PUBLIC_DEVICE_PASS_SECRET',
  'EXPO_PUBLIC_HUMAN_PASS_SECRET',
  'EXPO_PUBLIC_PURCHASE_INTENT_SECRET',
  'EXPO_PUBLIC_ALTCHA_HMAC_SECRET',
  'EXPO_PUBLIC_TRANSFERMOVIL_WEBHOOK_SECRET',
  'EXPO_PUBLIC_APP_ATTEST_DEV_BYPASS_TOKEN',
  'EXPO_PUBLIC_KMCERO_BOOTSTRAP_HMAC',
  'EXPO_PUBLIC_OFFICIAL_APP_HMAC',
];

const FORBIDDEN_LINE = [
  /^\s*JWT_SECRET\s*=/,
  /^\s*DEVICE_PASS_SECRET\s*=/,
  /^\s*HUMAN_PASS_SECRET\s*=/,
  /^\s*PURCHASE_INTENT_SECRET\s*=/,
  /^\s*ALTCHA_HMAC_SECRET\s*=/,
  /^\s*TRANSFERMOVIL_WEBHOOK_SECRET\s*=/,
  /^\s*APP_ATTEST_DEV_BYPASS_TOKEN\s*=/,
  /^\s*DATABASE_URL\s*=/,
  /^\s*KMCERO_BOOTSTRAP_HMAC\s*=/,
];

/** Cualquier EXPO_PUBLIC_* con pinta de secreto (quedaría embebido en el bundle). */
const SECRET_LIKE_EXPO_PUBLIC = /\bEXPO_PUBLIC_[A-Z0-9_]*(SECRET|PRIVATE_KEY|PASSWORD|BOOTSTRAP_HMAC)\b/g;

/**
 * Código JS de la app (src/, App.tsx, index.ts): leer secretos de backend vía process.env
 * no tiene sentido en el bundle. Los plugins sí pueden leer KMCERO_BOOTSTRAP_HMAC en build.
 */
const FORBIDDEN_BUNDLE_ENV_READ =
  /process\.env\.(JWT_SECRET|DEVICE_PASS_SECRET|HUMAN_PASS_SECRET|PURCHASE_INTENT_SECRET|ALTCHA_HMAC_SECRET|TRANSFERMOVIL_WEBHOOK_SECRET|APP_ATTEST_DEV_BYPASS_TOKEN|DATABASE_URL|KMCERO_BOOTSTRAP_HMAC|KMCERO_BOOTSTRAP_KID)\b/;

const CONFIG_FILES = ['eas.json', 'app.json', '.env.example', 'package.json'];
const BUNDLE_ROOT_FILES = ['App.tsx', 'index.ts'];
const CODE_DIRS = ['src', 'plugins'];
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json)$/;
const SKIP_DIRS = new Set(['node_modules', 'android', 'ios', 'build', '.expo']);

function walk(relDir, out) {
  const absDir = path.join(root, relDir);
  if (!fs.existsSync(absDir)) return out;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.posix.join(relDir.split(path.sep).join('/'), entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(rel, out);
    } else if (CODE_EXT.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

const codeFiles = [...BUNDLE_ROOT_FILES, ...CODE_DIRS.flatMap((d) => walk(d, []))];
const SCAN_FILES = [...CONFIG_FILES, ...codeFiles];
const isBundleCode = (rel) => BUNDLE_ROOT_FILES.includes(rel) || rel.startsWith('src/');
const errors = [];

for (const rel of SCAN_FILES) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) continue;
  const text = fs.readFileSync(abs, 'utf8');
  for (const key of FORBIDDEN_EXPO_PUBLIC) {
    if (text.includes(key)) {
      errors.push(`${rel}: contiene ${key} (prohibido en bundle / configs)`);
    }
  }
  for (const m of new Set(text.match(SECRET_LIKE_EXPO_PUBLIC) ?? [])) {
    if (!FORBIDDEN_EXPO_PUBLIC.includes(m)) {
      errors.push(`${rel}: ${m} parece un secreto expuesto como EXPO_PUBLIC_*`);
    }
  }
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.trimStart().startsWith('#')) return;
    for (const re of FORBIDDEN_LINE) {
      if (re.test(line)) {
        errors.push(`${rel}:${i + 1}: asignación sospechosa → ${line.trim()}`);
      }
    }
    if (isBundleCode(rel) && FORBIDDEN_BUNDLE_ENV_READ.test(line)) {
      errors.push(`${rel}:${i + 1}: lectura de secreto de backend en el bundle JS → ${line.trim()}`);
    }
  });
}

const easPath = path.join(root, 'eas.json');
if (fs.existsSync(easPath)) {
  const eas = JSON.parse(fs.readFileSync(easPath, 'utf8'));
  for (const [profile, cfg] of Object.entries(eas.build ?? {})) {
    const env = { ...(cfg.env ?? {}) };
    // Perfiles que extienden production heredan APP_ENV vía merge en EAS; comprobar explícito.
    if (String(env.APP_ENV ?? '').toLowerCase() === 'production' || profile === 'production' || profile.startsWith('production-')) {
      const mergedEnv = profile === 'production' || profile.startsWith('production-')
        ? { ...(eas.build?.production?.env ?? {}), ...env }
        : env;
      for (const k of Object.keys(mergedEnv)) {
        if (k.startsWith('EXPO_PUBLIC_DEV_')) {
          errors.push(`eas.json[${profile}]: ${k} no permitido en production`);
        }
      }
      // El JS solo ve EXPO_PUBLIC_APP_ENV: no puede rebajar a un entorno con fallbacks dev.
      const publicEnv = mergedEnv.EXPO_PUBLIC_APP_ENV;
      if (publicEnv !== undefined && String(publicEnv).trim().toLowerCase() !== 'production') {
        errors.push(`eas.json[${profile}]: EXPO_PUBLIC_APP_ENV=${publicEnv} en un perfil production`);
      }
    }
  }
}

try {
  const tracked = execSync('git ls-files .env', {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  if (tracked) {
    errors.push('.env está trackeado por git — quítalo del índice');
  }
} catch {
  // sin git: OK
}

if (errors.length) {
  console.error('check-forbidden-secrets: FALLÓ\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}

console.log('check-forbidden-secrets: OK');
