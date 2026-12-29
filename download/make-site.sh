#!/usr/bin/env bash
# usage: make-site.sh APK FOLDER : puts the app file, the update list, the payment page, and the about and privacy pages in the folder that Vercel publishes
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cp "$1" "$2/roshan-gernal-store.apk"
cp "$here"/{about.html,privacy.html,pay.html,pay.css,pay.js,update.json,vercel.json} "$here/../public/core.js" "$here/../public/logo.webp" "$here/../public/mark.webp" "$2/"
