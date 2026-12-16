#!/bin/bash
set -e
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

cd ~/kmcero-app
echo "=== Instalando dependencias en WSL Linux (~/kmcero-app) ==="
pnpm install

# Token: desde env o ~/.profile; si no esta, pide interactivamente
if [ -z "${EXPO_TOKEN:-}" ] && [ -f "$HOME/.profile" ]; then
  eval "$(grep -E '^export EXPO_TOKEN=' "$HOME/.profile" | head -1 || true)"
fi
if [ -z "${EXPO_TOKEN:-}" ]; then
  read -r -s -p "EXPO_TOKEN (https://expo.dev/settings/access-tokens): " EXPO_TOKEN
  [ -n "$EXPO_TOKEN" ] || { echo "Sin token no se pueden jalar las envs de EAS"; exit 1; }
fi
export EXPO_TOKEN
echo "=== Jalando variables de EAS (preview/production) ==="
eas env:pull preview --path .env.local --non-interactive 2>&1 || true

if [ ! -s .env.local ]; then
  eas env:pull production --path .env.local --non-interactive 2>&1 || true
fi

echo "=== Claves en .env.local ==="
cut -d= -f1 .env.local
