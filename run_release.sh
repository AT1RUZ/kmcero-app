#!/bin/bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
nvm use 22 >/dev/null 2>&1
cd ~/kmcero-app/android || exit 1
echo "== matando todos los daemons =="
./gradlew --stop >/dev/null 2>&1
pkill -f GradleDaemon 2>/dev/null; sleep 3
echo "== arrancando build con log completo =="
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain > ~/gradle_release.log 2>&1
echo "EXIT=$?" | tee -a ~/gradle_release.log
