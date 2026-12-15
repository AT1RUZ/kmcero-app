#!/bin/bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
nvm use 22 >/dev/null 2>&1
echo "== test node directo =="
node -v
echo "== PATH =="
echo "$PATH" | tr ':' '\n' | head -8
echo "== detener daemons =="
cd ~/kmcero-app/android
./gradlew --stop 2>&1 | tail -3
echo "== info (solo el error) =="
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --info 2>&1 | grep -iE "node|command|process|error|fail" | head -30
