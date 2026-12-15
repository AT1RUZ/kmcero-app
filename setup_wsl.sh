#!/bin/bash
# ============================================================================
# KM CERO - Setup y build Release universal en WSL (Ubuntu), desde cero
# ----------------------------------------------------------------------------
# Uso:
#   git clone https://github.com/AT1RUZ/kmcero-app && cd kmcero-app
#   bash setup_wsl.sh
#
# Lo que hace:
#   1. Detecta si estas en /mnt/c y ofrece sincronizar a ~/kmcero-app (nativo)
#   2. Instala dependencias del sistema (git, curl, unzip, rsync, OpenJDK 17)
#   3. Instala Node 22 (nvm), pnpm y EAS CLI
#   4. Instala Android SDK (platform 37, build-tools 37.0.0, NDK, CMake)
#   5. Pide EXPO_TOKEN para iniciar sesion en EAS (sin hardcodear)
#   6. pnpm install + eas env:pull + expo prebuild (android)
#   7. Asigna el proximo numero de build (seguido de la historia EAS)
#   8. gradle assembleRelease UNIVERSAL (arm64-v8a, armeabi-v7a, x86, x86_64)
#   9. Copia el APK a Windows (si hay mount) y da el comando de export
#
# Idempotente: lo que ya este instalado se salta.
# ============================================================================
set -u

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="$HOME/.android-sdk"
NODE_MAJOR=22
NPM_GLOBAL_PKGS="pnpm eas-cli"

log()  { echo ""; echo "=== $* ==="; }
ok()   { echo "  [ok] $*"; }
skip() { echo "  [skip] $*"; }
die()  { echo "  [FALLO] $*" >&2; exit 1; }

log "KM CERO - Setup WSL"
echo "  Repo: $REPO_DIR"

# ----------------------------------------------------------------------------
# 0) Verificacion minima del entorno y Auto-Sincronizacion
# ----------------------------------------------------------------------------
log "0/9 Verificando entorno y sincronizacion"
if [[ "$REPO_DIR" == /mnt/c/* ]]; then
  echo "  [!] Estas ejecutando desde /mnt/c (Windows Mount). Esto hara el build MUY LENTO."
  echo "  Se recomienda sincronizar a ~/kmcero-app (Linux nativo)."
  read -r -p "  Quieres sincronizar este repo a ~/kmcero-app y seguir alli? [Y/n] " SYNC_NOW
  if [ "${SYNC_NOW:-y}" != "n" ] && [ "${SYNC_NOW:-y}" != "N" ]; then
    log "Sincronizando a ~/kmcero-app..."
    mkdir -p ~/kmcero-app
    # rsync incremental, saltando carpetas pesadas/generadas
    rsync -av --exclude node_modules --exclude android --exclude .expo --exclude .git --exclude .gradle --exclude '*/build' --exclude .pnpm-store --delete "$REPO_DIR/" ~/kmcero-app/
    echo "  [ok] Sincronizado. Saltando al repo en Linux..."
    # Volvemos a lanzar el script pero ya en la ruta de Linux
    exec bash ~/kmcero-app/setup_wsl.sh "$@"
  fi
fi
grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null || echo "  [aviso] No parece WSL (seguire de todas formas)."
[ -f "$REPO_DIR/app.json" ] || die "No encuentro app.json en $REPO_DIR. Ejecuta este script desde la raiz del repo."

# ----------------------------------------------------------------------------
# 1) Dependencias del sistema
# ----------------------------------------------------------------------------
log "1/9 Dependencias del sistema"
APT_PKGS=(git curl unzip rsync openjdk-17-jdk-headless)
MISSING=()
for p in "${APT_PKGS[@]}"; do
  command -v "$(basename "$p")" >/dev/null 2>&1 || MISSING+=("$p")
done
command -v java >/dev/null 2>&1 || MISSING+=("openjdk-17-jdk-headless")
if [ "${#MISSING[@]}" -gt 0 ]; then
  echo "  Instalando: ${MISSING[*]}"
  sudo apt-get update -qq && sudo apt-get install -y -qq "${MISSING[@]}" \
    || die "No se pudieron instalar paquetes con apt (se pidio sudo)."
else
  skip "todo ya instalado"
fi

# ----------------------------------------------------------------------------
# 2) Node 22 (nvm) + pnpm + EAS CLI
# ----------------------------------------------------------------------------
log "2/9 Node ${NODE_MAJOR} + pnpm + EAS CLI"
export NVM_DIR="$HOME/.nvm"
if [ ! -s "$NVM_DIR/nvm.sh" ]; then
  echo "  Instalando nvm..."
  curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash || die "No se pudo instalar nvm."
fi
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh"
if ! nvm ls "$NODE_MAJOR" >/dev/null 2>&1; then
  echo "  Instalando node ${NODE_MAJOR}..."
  nvm install "$NODE_MAJOR" || die "No se pudo instalar node ${NODE_MAJOR}."
fi
nvm alias default "$NODE_MAJOR" >/dev/null 2>&1
nvm use "$NODE_MAJOR" >/dev/null
ok "node $(node -v)"
for pkg in $NPM_GLOBAL_PKGS; do
  if ! command -v "$pkg" >/dev/null 2>&1; then
    echo "  Instalando $pkg global..."
    npm install -g "$pkg" || die "No se pudo instalar $pkg."
  fi
done
ok "pnpm $(pnpm -v) / eas $(eas --version 2>/dev/null || echo n/d)"

# ----------------------------------------------------------------------------
# 3) Android SDK
# ----------------------------------------------------------------------------
log "3/9 Android SDK en $SDK_DIR"
if [ ! -d "$SDK_DIR/cmdline-tools" ]; then
  echo "  Descargando commandline-tools..."
  mkdir -p "$SDK_DIR/cmdline-tools"
  curl -fsSL -o /tmp/clt.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip \
    || die "No se descargo commandline-tools."
  unzip -q -o /tmp/clt.zip -d "$SDK_DIR/cmdline-tools" || die "No se descomprimio commandline-tools."
  mv -f "$SDK_DIR/cmdline-tools/cmdline-tools" "$SDK_DIR/cmdline-tools/latest" 2>/dev/null || true
fi
export ANDROID_HOME="$SDK_DIR"
SDKMGR="$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"
echo "  Instalando paquetes SDK..."
yes | "$SDKMGR" --licenses >/dev/null 2>&1 || true
"$SDKMGR" "platforms;android-37" "build-tools;37.0.0" "ndk;27.1.12297006" "cmake;3.22.1" >/dev/null \
  || die "sdkmanager fallo al instalar paquetes."
ok "SDK listo"
mkdir -p "$REPO_DIR/android"
echo "sdk.dir=$SDK_DIR" > "$REPO_DIR/android/local.properties"

# ----------------------------------------------------------------------------
# 4) Expo/EAS: token e inicio de sesion
# ----------------------------------------------------------------------------
log "4/9 Sesion EAS (EXPO_TOKEN)"
if [ -z "${EXPO_TOKEN:-}" ] && [ -f "$HOME/.profile" ]; then
  eval "$(grep -E '^export EXPO_TOKEN=' "$HOME/.profile" | head -1 || true)"
fi
if [ -z "${EXPO_TOKEN:-}" ]; then
  echo "  Se requiere un token de Expo/EAS ( https://expo.dev/settings/access-tokens )"
  read -r -s -p "  EXPO_TOKEN: " EXPO_TOKEN; echo ""
  [ -n "$EXPO_TOKEN" ] || die "Sin token no se pueden jalar las variables de entorno de EAS."
  read -r -p "  Guardar EXPO_TOKEN en ~/.profile? [Y/n] " SAVE
  if [ "${SAVE:-y}" != "n" ] && [ "${SAVE:-y}" != "N" ]; then
    { grep -v '^export EXPO_TOKEN=' "$HOME/.profile" 2>/dev/null; echo "export EXPO_TOKEN=$EXPO_TOKEN"; } > "$HOME/.profile.new"
    mv "$HOME/.profile.new" "$HOME/.profile"
  fi
fi
export EXPO_TOKEN
eas build:list --json > /dev/null 2>&1 || die "EXPO_TOKEN invalido o sin conexion."
ok "Sesion EAS activa"

# ----------------------------------------------------------------------------
# 5) Dependencias del proyecto + variables de entorno
# ----------------------------------------------------------------------------
log "5/9 pnpm install + eas env:pull"
cd "$REPO_DIR"
pnpm install 2>/dev/null || die "pnpm install fallo."
if [ ! -s .env.local ]; then
  eas env:pull preview --path .env.local --non-interactive 2>&1 || \
    eas env:pull production --path .env.local --non-interactive 2>&1 || true
fi
ok "Proyecto listo"

# ----------------------------------------------------------------------------
# 6) expo prebuild
# ----------------------------------------------------------------------------
log "6/9 expo prebuild --platform android"
npx expo prebuild --platform android || die "expo prebuild fallo."

# ----------------------------------------------------------------------------
# 7) Numero de build: seguir la secuencia de EAS
# ----------------------------------------------------------------------------
log "7/9 Asignando numero de build"
NEXT_BUILD=1
if eas build:list --json > /tmp/kmcero_builds.json 2>/dev/null; then
  NEXT_BUILD="$(node -e "
    const j = require('/tmp/kmcero_builds.json');
    let max = 0;
    for (const b of j) if (b.platform === 'ANDROID') max = Math.max(max, parseInt(b.appBuildVersion || 0, 10));
    console.log(max + 1);
  " 2>/dev/null || echo 1)"
fi
sed -i -E "s/^(\s*)versionCode .*/\1versionCode ${NEXT_BUILD}/" android/app/build.gradle
ok "versionCode -> ${NEXT_BUILD}"

# ----------------------------------------------------------------------------
# 8) Build Release UNIVERSAL
# ----------------------------------------------------------------------------
log "8/9 gradle assembleRelease (todas las ABIs)"
cd "$REPO_DIR/android"
./gradlew assembleRelease || die "El build de Gradle fallo."
APK="$REPO_DIR/android/app/build/outputs/apk/release/app-release.apk"

# ----------------------------------------------------------------------------
# 9) Export y reporte final
# ----------------------------------------------------------------------------
log "9/9 Export y reporte"
WIN_DIR="/mnt/c/Carpeta Principal/Programacion/Tecnomatica/kmcero-app"
if [ -d "$WIN_DIR" ]; then
  cp -f "$APK" "$WIN_DIR/KMCERO-release-dev.apk"
  APK_WIN="$WIN_DIR/KMCERO-release-dev.apk"
else
  APK_WIN="$APK"
fi

VERSION="$(node -p "require('$REPO_DIR/app.json').expo.version" 2>/dev/null || echo n/d)"
echo ""
echo "============================================================================"
echo "  KM CERO - Build lista"
echo "----------------------------------------------------------------------------"
echo "  Version app : $VERSION"
echo "  Build #     : $NEXT_BUILD"
echo "  APK (Win)   : $APK_WIN"
echo "  Comando manual: cp $APK '$APK_WIN'"
echo "============================================================================"
