#!/usr/bin/env bash
# Builds and signs download/roshan-gernal-store.apk.
# Needs JAVA_HOME, ANDROID_HOME, KEYSTORE (file) and KEYSTORE_PASS_FILE (file with the password).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION_CODE=8 VERSION_NAME=2.6
RES=android/res APK=download/roshan-gernal-store.apk
BT="$ANDROID_HOME/build-tools/35.0.0" JAR="$ANDROID_HOME/platforms/android-35/android.jar" J="$JAVA_HOME/bin"
O=android/build; rm -rf $O; mkdir -p $O/gen $O/classes download
# For test/update.py only: an old version that looks for updates at a local address. Sign it with a test key.
if [ -n "${TEST_SITE:-}" ]; then
  VERSION_CODE=1 VERSION_NAME=0.1 APK=download/update-old.apk; cp -r $RES $O/res; RES=$O/res
  sed -i "s|https://[^<]*|$TEST_SITE|; s|>false<|>true<|" $RES/values/site.xml
fi
"$BT/aapt2" compile --dir $RES -o $O/res.zip
"$BT/aapt2" link -I "$JAR" --manifest android/AndroidManifest.xml -A public --java $O/gen --min-sdk-version 26 --target-sdk-version 34 \
  --version-code $VERSION_CODE --version-name $VERSION_NAME -o $O/app.apk $O/res.zip
"$J/javac" -Xlint:-options -encoding UTF-8 --release 11 -cp "$JAR" -d $O/classes $(find android/src $O/gen -name '*.java')
"$J/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$JAR" --output $O $(find $O/classes -name '*.class')
"$J/jar" uf $O/app.apk -C $O classes.dex
"$BT/zipalign" -f 4 $O/app.apk $O/aligned.apk
"$J/java" -jar "$BT/lib/apksigner.jar" sign --ks "$KEYSTORE" --ks-pass "file:$KEYSTORE_PASS_FILE" --out $APK $O/aligned.apk
"$J/java" -jar "$BT/lib/apksigner.jar" verify --print-certs $APK
