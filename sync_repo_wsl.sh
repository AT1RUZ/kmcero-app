#!/bin/bash
# Sincroniza el repo desde Windows -> WSL y corre el build release universal.
# USO (desde Windows, en la raiz del repo):
#   Get-Content -Raw sync_repo_wsl.sh | wsl -d Ubuntu -- bash -c "tr -d '\r' > ~/sync_repo_wsl.sh && bash ~/sync_repo_wsl.sh"
# USO (una vez copiado en WSL):
#   bash ~/sync_repo_wsl.sh
set -e
echo "=== Syncando cambios de Windows -> WSL (~/kmcero-app) ==="
WIN_REPO="/mnt/c/Carpeta Principal/Programacion/Tecnomatica/kmcero-app"
cd "$WIN_REPO"
rsync -av \
  --exclude node_modules \
  --exclude android \
  --exclude .expo \
  --exclude .git \
  --exclude .gradle \
  --exclude '*/build' \
  --exclude .pnpm-store \
  --delete \
  "$WIN_REPO/" \
  ~/kmcero-app/

echo "=== Sincronizacion completa ==="
echo "=== Arrancando build release universal (arm64-v8a, armeabi-v7a, x86, x86_64) ==="
source ~/.nvm/nvm.sh && nvm use 22 >/dev/null
cd ~/kmcero-app/android
if ! ./gradlew assembleRelease; then
  echo "BUILD FALLO - revisa el log de arriba"
  exit 1
fi

# Sacar el APK a Windows
APK_SRC=~/kmcero-app/android/app/build/outputs/apk/release/app-release.apk
APK_DST="$WIN_REPO/KMCERO-release-dev.apk"
cp -f "$APK_SRC" "$APK_DST"
echo ""
echo "=== APK universal (todas las arquitecturas) copiado a Windows ==="
ls -lh "$APK_DST"
echo ""
echo "Para repetirlo manualmente en el futuro:"
echo "  cp $APK_SRC '$APK_DST'"
