#!/usr/bin/env bash
# Windows 포터블 패키지 빌드 (설치 불필요, 압축 해제 후 DailyTodo.exe 실행)
# 사용법: ./build.sh            → dist/업무체크리스트-win64.zip 생성
set -euo pipefail
cd "$(dirname "$0")"

ELECTRON_VERSION="${ELECTRON_VERSION:-45.6.1}"
ARCH="win32-x64"
CACHE=".cache"
OUT="dist/DailyTodo"
ZIPNAME="electron-v${ELECTRON_VERSION}-${ARCH}.zip"
BASE="https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}"

mkdir -p "$CACHE" dist
if [ ! -f "$CACHE/$ZIPNAME" ]; then
  echo "Electron ${ELECTRON_VERSION} (${ARCH}) 다운로드…"
  curl -fL --retry 3 -o "$CACHE/$ZIPNAME" "$BASE/$ZIPNAME"
  curl -fsL --retry 3 -o "$CACHE/SHASUMS256-${ELECTRON_VERSION}.txt" "$BASE/SHASUMS256.txt"
fi
# 무결성 검증
EXPECTED=$(grep " \*\?${ZIPNAME}\$" "$CACHE/SHASUMS256-${ELECTRON_VERSION}.txt" | awk '{print $1}')
ACTUAL=$(sha256sum "$CACHE/$ZIPNAME" | awk '{print $1}')
[ "$EXPECTED" = "$ACTUAL" ] || { echo "SHA256 불일치"; exit 1; }

rm -rf "$OUT" && mkdir -p "$OUT"
unzip -q "$CACHE/$ZIPNAME" -d "$OUT"
rm -f "$OUT/resources/default_app.asar"
# 한국어·영어 외 언어팩 제거 (용량 절감)
find "$OUT/locales" -name "*.pak" ! -name "ko.pak" ! -name "en-US.pak" -delete
mkdir -p "$OUT/resources/app"
cp app/package.json app/main.js app/preload.js app/index.html app/icon.png "$OUT/resources/app/"
mv "$OUT/electron.exe" "$OUT/DailyTodo.exe"
cp "사용설명서.txt" "$OUT/"

rm -f "dist/DailyTodo-win64.zip"
(cd dist && zip -qr -9 "DailyTodo-win64.zip" DailyTodo)
echo "완료: dist/DailyTodo-win64.zip ($(du -h dist/DailyTodo-win64.zip | cut -f1))"
