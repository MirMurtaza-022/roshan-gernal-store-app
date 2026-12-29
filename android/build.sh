#!/usr/bin/env bash
# Builds and signs download/roshan-gernal-store.apk.
# Needs JAVA_HOME, ANDROID_HOME, KEYSTORE (file) and KEYSTORE_PASS_FILE (file with the password).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION_CODE=10 VERSION_NAME=2.8
RES=android/res APK=download/roshan-gernal-store.apk
BT="$ANDROID_HOME/build-tools/35.0.0" JAR="$ANDROID_HOME/platforms/android-35/android.jar" J="$JAVA_HOME/bin"
O=android/build; rm -rf $O; mkdir -p $O/gen $O/classes download
# For test/update.py only: an old version that looks for updates at a local address. Sign it with a test key.
if [ -n "${TEST_SITE:-}" ]; then
  VERSION_CODE=1 VERSION_NAME=0.1 APK=download/update-old.apk; cp -r $RES $O/res; RES=$O/res
  sed -i "s|https://[^<]*|$TEST_SITE|; s|>false<|>true<|; s|\(drive_test_key\">\)|\1test|" $RES/values/site.xml
fi
# Google's sign-in library and its parts, for the Drive backup. The checksums in libs.txt must match.
L=android/libs; mkdir -p $L $O/lib
while read -r sum url; do
  f=$L/${url##*/}
  [ -f "$f" ] || curl -fsSL --retry 5 --retry-all-errors "$url" -o "$f"
  echo "$sum  $f" | sha256sum -c --quiet
done < android/libs.txt
"$BT/aapt2" compile --dir $RES -o $O/res.zip
EXTRA='' LAYERS=() RULES=(--pg-conf android/keep.pro)
for f in $(awk '{print $2}' android/libs.txt); do
  f=${f##*/} n=${f%.*} D=$O/lib/${f%.*}
  if [[ $f = *.jar ]]; then cp $L/$f $O/lib/$n.jar; continue; fi
  mkdir $D; unzip -q $L/$f -d $D; cp $D/classes.jar $O/lib/$n.jar
  if [ -s $D/proguard.txt ]; then RULES+=(--pg-conf $D/proguard.txt); fi
  if [ -s $D/R.txt ]; then EXTRA+=":$(sed -n 's/.*package="\([^"]*\)".*/\1/p' $D/AndroidManifest.xml | head -1)"; fi
  if [ -n "$(find $D/res -type f 2>/dev/null | head -1)" ]; then "$BT/aapt2" compile --dir $D/res -o $D/res.zip; LAYERS+=(-R $D/res.zip); fi
done
# The library has texts and pictures for many languages and screens. The app shows only its own.
"$BT/aapt2" link -I "$JAR" --manifest android/AndroidManifest.xml -A public --java $O/gen --extra-packages "${EXTRA#:}" --auto-add-overlay -c en,ur \
  --min-sdk-version 26 --target-sdk-version 34 --proguard $O/manifest.pro \
  --version-code $VERSION_CODE --version-name $VERSION_NAME -o $O/app.apk "${LAYERS[@]}" -R $O/res.zip
LIBS=$(printf '%s:' $O/lib/*.jar)
"$J/javac" -Xlint:-options -encoding UTF-8 --release 11 -cp "$JAR:$LIBS" -d $O/classes $(find android/src $O/gen -name '*.java')
"$J/jar" cf $O/own.jar -C $O/classes .
# R8 removes the parts of the libraries that the app does not use.
"$J/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$JAR" --pg-conf $O/manifest.pro "${RULES[@]}" --output $O $O/own.jar $O/lib/*.jar
ls $O/*.dex
"$J/jar" uf $O/app.apk -C $O classes.dex
"$BT/zipalign" -f 4 $O/app.apk $O/aligned.apk
"$J/java" -jar "$BT/lib/apksigner.jar" sign --ks "$KEYSTORE" --ks-pass "file:$KEYSTORE_PASS_FILE" --out $APK $O/aligned.apk
"$J/java" -jar "$BT/lib/apksigner.jar" verify --print-certs $APK
