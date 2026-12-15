#!/usr/bin/env node
/**
 * Publica una versión de la APK desde EAS (Plan 2 §3.2).
 *
 * Uso:
 *   node scripts/publish-expo-release.mjs \
 *     --description "Corrige el carrito y mejora la carga del catálogo" \
 *     [--apk-url <url>] [--build-id <id>] [--force] [--min-code 14]
 *   (o --feature "..." repetido, una línea por característica)
 *
 * Variables de entorno:
 *   KM_CERO_API_URL       Base del backend (p. ej. https://www.kmcero.cu)
 *   KM_CERO_RELEASE_TOKEN Token de administración para el endpoint de publicación
 *   EAS_PROFILE           Perfil de EAS (default: production-apk)
 *
 * Requisitos:
 *   - `eas` autenticado y disponible en PATH.
 *   - Node 18+ (fetch global) para calcular sha256/tamaño del artefacto.
 *
 * Notas:
 *   - Los bytes NO pasan por el backend: solo se envía la URL del artefacto de EAS.
 *   - Ese enlace es el que se sirve a la app (`--apk-url` lo fija a mano si hace falta).
 *   - El backend guarda URL, sha256 y tamaño; `/api/app/download` redirige a EAS.
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MIN_LINE_LENGTH = 4;

function parseArgs(argv) {
  const features = [];
  const options = { force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`Falta el valor de ${arg}`);
      i += 1;
      return value;
    };
    switch (arg) {
      case '--feature':
        features.push(next());
        break;
      case '--build-id':
        options.buildId = next();
        break;
      case '--apk-url':
        options.apkUrl = next();
        break;
      case '--description':
        options.description = next();
        break;
      case '--min-code':
        options.minCode = Number(next());
        break;
      case '--force':
        options.force = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Argumento desconocido: ${arg}`);
    }
  }
  return { features, options };
}

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function run(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

function easBuildJson(profile, buildId) {
  const eas = process.platform === 'win32' ? 'eas.cmd' : 'eas';
  if (buildId) {
    const raw = run(eas, ['build:view', buildId, '--json']);
    const parsed = JSON.parse(raw);
    const build = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!build) throw new Error('EAS no devolvió el build indicado.');
    return build;
  }
  const raw = run(eas, [
    'build:list',
    '--platform',
    'android',
    '--limit',
    '5',
    '--json',
    '--non-interactive',
  ]);
  const parsed = JSON.parse(raw);
  const builds = Array.isArray(parsed) ? parsed : [parsed];
  // El perfil viaja en el listado; se elige el primer build terminado de ese perfil.
  const build =
    builds.find((item) => item && item.buildProfile === profile && item.status === 'FINISHED') ??
    builds.find((item) => item && item.buildProfile === profile) ??
    builds[0];
  if (!build) throw new Error('EAS no devolvió ningún build.');
  return build;
}

async function sha256AndSize(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar el artefacto (HTTP ${res.status}).`);
  const buffer = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  return { sha256, sizeBytes: buffer.length, bytes: buffer };
}

async function main() {
  const { features, options } = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 24).join('\n'));
    return;
  }

  const apiUrl = process.env.KM_CERO_API_URL?.trim().replace(/\/$/, '');
  const token = process.env.KM_CERO_RELEASE_TOKEN?.trim();
  const profile = process.env.EAS_PROFILE?.trim() || 'production-apk';

  if (!apiUrl) fail('Define KM_CERO_API_URL.');
  if (!token) fail('Define KM_CERO_RELEASE_TOKEN.');

  if (!options.description && features.length === 0) {
    fail('Escribe la descripción con --description "..." (o pasa una línea por --feature).');
  }
  const lines = options.description
    ? options.description.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    : features.map((line) => line.trim());
  const tooShort = lines.filter((line) => line.length < MIN_LINE_LENGTH);
  if (tooShort.length) {
    fail(
      `Cada línea de la descripción debe tener al menos ${MIN_LINE_LENGTH} caracteres. Inválidas: ${tooShort
        .map((line) => JSON.stringify(line))
        .join(', ')}`,
    );
  }

  console.log(`→ Consultando el build más reciente (${profile})…`);
  const build = easBuildJson(profile, options.buildId);
  const buildId = build.id;
  const versionCode = Number(build.appBuildVersion);
  const versionName = build.appVersion ?? null;
  // El enlace que se sirve a la app: el del build de EAS o el que se indique a mano.
  const artifactUrl = options.apkUrl?.trim() || build.artifacts?.buildUrl;

  if (!buildId) fail('El build no tiene id.');
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) fail('versionCode inválido.');
  if (!artifactUrl) fail('El build no tiene artifacts.buildUrl y no se indicó --apk-url.');

  console.log(`   build ${buildId} · v${versionName ?? '?'} (${versionCode})`);

  console.log('→ Calculando sha256 y tamaño del artefacto…');
  const workDir = mkdtempSync(join(tmpdir(), 'kmcero-release-'));
  try {
    const { sha256, sizeBytes, bytes } = await sha256AndSize(artifactUrl);
    writeFileSync(join(workDir, `kmcero-${versionCode}.apk`), bytes);

    const payload = {
      easBuildId: buildId,
      versionCode,
      versionName,
      apkUrl: artifactUrl,
      apkSizeBytes: sizeBytes,
      apkSha256: sha256,
      highlights: lines,
      forceUpdate: options.force,
      ...(Number.isSafeInteger(options.minCode) ? { minSupportedCode: options.minCode } : {}),
    };

    console.log('→ Publicando en el backend…');
    const res = await fetch(
      `${apiUrl}/api/admin/security/app-builds/${encodeURIComponent(buildId)}/publish`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      },
    );

    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }

    if (!res.ok) {
      if (res.status === 404) {
        fail(
          'El build no está registrado en el panel de seguridad. Créalo/sincronízalo allí (con su easBuildId) y vuelve a ejecutar el script.',
        );
      }
      fail(`Publicación falló (HTTP ${res.status}): ${text || res.statusText}`);
    }

    const downloadUrl =
      body?.downloadUrl ?? `${apiUrl}/api/app/download?code=${versionCode}`;
    console.log('\n✔ Versión publicada.');
    console.log(`  Descarga: ${downloadUrl}`);
    console.log(`  sha256:   ${sha256}`);
    console.log(`  tamaño:   ${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
