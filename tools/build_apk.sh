#!/usr/bin/env bash
# 게코도니아 크루 APK 수동 빌드 스크립트
# GitHub Actions 를 쓸 수 없는 환경에서 aapt2 + javac + d8 + apksigner 로 직접 빌드한다.
#
# 필요 환경변수
#   JAVA_HOME  JDK 17
#   BT         Android build-tools 디렉터리 (aapt2, d8, zipalign, apksigner 포함)
#   ANDROID_JAR android.jar 경로 (platform android-34)
#
# 사용 예
#   JAVA_HOME=... BT=... ANDROID_JAR=... ./tools/build_apk.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
JAVA_HOME="${JAVA_HOME:?JAVA_HOME required}"
BT="${BT:?BT required}"
ANDROID_JAR="${ANDROID_JAR:?ANDROID_JAR required}"
export PATH="$JAVA_HOME/bin:$PATH"

APP="$ROOT/app/src/main"
OUT="$ROOT/build-apk"
KS="$ROOT/keystore/release.jks"
KS_PASS="geckodonia2026"
KEY_ALIAS="geckodonia"
VERSION_CODE=3
VERSION_NAME="1.1.1"
MIN_SDK=24
TARGET_SDK=34

# 네모닉(MANGOSLAB) 공식 Android SDK 2.0.0 — MIP-001L 블루투스 직결
SDK_AAR="$ROOT/app/libs/NemonicSdk.aar"

rm -rf "$OUT"
mkdir -p "$OUT/compiled" "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/manifest" "$ROOT/keystore"

# 1) aapt2 용 매니페스트 (package 속성 주입 — AGP 스타일 소스는 package 속성을 쓰지 않는다)
python3 - "$APP/AndroidManifest.xml" "$OUT/manifest/AndroidManifest.xml" <<'PY'
import sys
src, dst = sys.argv[1], sys.argv[2]
x = open(src, encoding='utf-8').read()
assert 'package=' not in x.split('>')[0]
x = x.replace('<manifest ', '<manifest package="com.geckodonia.crew" ', 1)
open(dst, 'w', encoding='utf-8').write(x)
PY

# 2) 리소스 컴파일
"$BT/aapt2" compile --dir "$APP/res" -o "$OUT/compiled/res.zip"

# 3) 링크 (R.java 생성 + 리소스 APK)
"$BT/aapt2" link \
  -o "$OUT/base-unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$OUT/manifest/AndroidManifest.xml" \
  --java "$OUT/gen" \
  --min-sdk-version "$MIN_SDK" \
  --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  "$OUT/compiled/res.zip"

# 4) 자바 컴파일 (네모닉 SDK classes.jar 를 클래스패스에 포함)
if [ -f "$SDK_AAR" ]; then
  mkdir -p "$OUT/aar"
  python3 - "$SDK_AAR" "$OUT/aar" <<'PY'
import sys, zipfile
zipfile.ZipFile(sys.argv[1]).extract('classes.jar', sys.argv[2])
zipfile.ZipFile(sys.argv[2] + '/classes.jar').extractall(sys.argv[2] + '/classes')
PY
fi

find "$APP/java" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac --release 8 -encoding UTF-8 -classpath "$ANDROID_JAR:$OUT/aar/classes.jar" -d "$OUT/classes" @"$OUT/sources.txt"

# 5) dex 생성 (앱 클래스 + 네모닉 SDK 클래스)
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
if [ -d "$OUT/aar/classes" ]; then
  find "$OUT/aar/classes" -name '*.class' >> "$OUT/classes.txt"
fi
"$BT/d8" --release --min-api "$MIN_SDK" --lib "$ANDROID_JAR" --output "$OUT/dex" @"$OUT/classes.txt"

# 6) classes.dex 를 APK 에 넣기
python3 - "$OUT/base-unsigned.apk" "$OUT/dex/classes.dex" "$OUT/with-dex.apk" <<'PY'
import sys, zipfile, shutil
src, dex, dst = sys.argv[1:4]
shutil.copyfile(src, dst)
with zipfile.ZipFile(dst, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY

# 7) 정렬
"$BT/zipalign" -p -f 4 "$OUT/with-dex.apk" "$OUT/aligned.apk"

# 8) 서명 키 (없으면 생성 — 이후 빌드도 같은 키로 서명)
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v \
    -keystore "$KS" -storetype JKS \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias "$KEY_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Geckodonia Crew, OU=Crew, O=Geckodonia, L=Seoul, ST=Seoul, C=KR"
fi

# 9) 서명 (v1 + v2 + v3)
"$BT/apksigner" sign \
  --ks "$KS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" --ks-key-alias "$KEY_ALIAS" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --min-sdk-version "$MIN_SDK" \
  --out "$OUT/geckodonia-crew.apk" \
  "$OUT/aligned.apk"

# 10) 검증
"$BT/apksigner" verify --verbose --print-certs "$OUT/geckodonia-crew.apk"
echo "--- v1(JAR) 시그니처 포함 확인 (min-sdk 21 기준 검증) ---"
"$BT/apksigner" verify --verbose --min-sdk-version 21 "$OUT/geckodonia-crew.apk" | head -5
echo "--- 네모닉 SDK 클래스 포함 확인 ---"
"$BT/dexdump" -f "$OUT/dex/classes.dex" 2>/dev/null | grep -c "com/mangoslab/nemonicsdk" || true
"$BT/aapt" dump permissions "$OUT/geckodonia-crew.apk" | head -20
"$BT/aapt" dump badging "$OUT/geckodonia-crew.apk" | head -20
echo "APK: $OUT/geckodonia-crew.apk"
ls -lh "$OUT/geckodonia-crew.apk"
sha256sum "$OUT/geckodonia-crew.apk"
