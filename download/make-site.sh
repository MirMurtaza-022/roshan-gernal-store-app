#!/usr/bin/env bash
# usage: make-site.sh APK FOLDER : puts the app file, the update list and the payment page in the folder that Vercel publishes
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cp "$1" "$2/roshan-gernal-store.apk"
cp "$here"/{pay.html,pay.css,pay.js,update.json,vercel.json} "$here/../public/core.js" "$2/"
