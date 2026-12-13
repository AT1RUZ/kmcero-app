/**
 * Regenera icono / splash / adaptive Android desde assets/brand/km-cero-logo.png.
 * Uso: node scripts/generate-brand-icons.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const brand = path.join(root, 'assets', 'brand', 'km-cero-logo.png');
const outDir = path.join(root, 'assets');
const BG = { r: 26, g: 27, b: 46, alpha: 1 }; // #1A1B2E
// Android reserva los bordes para máscaras y animaciones: el logo debe caber
// en la zona segura central de 66/108 del lienzo del icono adaptativo.
const ADAPTIVE_LOGO_RATIO = 0.6;

async function makeTransparentLogo(size) {
  const { data, info } = await sharp(brand)
    .ensureAlpha()
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Negro casi puro del canvas del logo → transparente
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r < 18 && g < 18 && b < 18) {
      data[i + 3] = 0;
    }
  }

  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png();
}

async function compositeOnBg(logoPng, canvasSize, padRatio = 0.14) {
  const inner = Math.round(canvasSize * (1 - padRatio * 2));
  const logoBuf = await logoPng.resize(inner, inner, { fit: 'contain' }).png().toBuffer();
  const left = Math.round((canvasSize - inner) / 2);
  const top = left;
  return sharp({
    create: { width: canvasSize, height: canvasSize, channels: 4, background: BG },
  })
    .composite([{ input: logoBuf, left, top }])
    .png()
    .toBuffer();
}

async function monochromeFromLogo(size) {
  const { data, info } = await sharp(brand)
    .ensureAlpha()
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (r < 18 && g < 18 && b < 18) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
      continue;
    }
    // Cualquier pixel del mark → blanco opaco (silhouette)
    if (a > 20) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }

  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer();
}

async function adaptiveForeground(logoPng, canvasSize) {
  const inner = Math.round(canvasSize * ADAPTIVE_LOGO_RATIO);
  const logoBuf = await logoPng.resize(inner, inner, { fit: 'contain' }).png().toBuffer();
  return sharp({
    create: {
      width: canvasSize,
      height: canvasSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: logoBuf, gravity: 'centre' }])
    .png()
    .toBuffer();
}

async function solidBg(size) {
  return sharp({
    create: { width: size, height: size, channels: 3, background: BG },
  })
    .png()
    .toBuffer();
}

async function main() {
  if (!fs.existsSync(brand)) {
    throw new Error(`Missing brand logo: ${brand}`);
  }

  const transparent = await makeTransparentLogo(1024);
  const icon = await compositeOnBg(transparent.clone(), 1024, 0.12);
  const splash = await compositeOnBg(transparent.clone(), 512, 0.08);
  const favicon = await compositeOnBg(transparent.clone(), 48, 0.1);
  const fg = await adaptiveForeground(transparent.clone(), 1024);
  const bg = await solidBg(1024);
  const mono = await monochromeFromLogo(1024);

  await Promise.all([
    fs.promises.writeFile(path.join(outDir, 'icon.png'), icon),
    fs.promises.writeFile(path.join(outDir, 'splash-icon.png'), splash),
    fs.promises.writeFile(path.join(outDir, 'favicon.png'), favicon),
    fs.promises.writeFile(path.join(outDir, 'android-icon-foreground.png'), fg),
    fs.promises.writeFile(path.join(outDir, 'android-icon-background.png'), bg),
    fs.promises.writeFile(path.join(outDir, 'android-icon-monochrome.png'), mono),
  ]);

  console.log('Brand icons written to assets/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
