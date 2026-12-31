#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/extension"
out=../accio-imago-extension.zip
temp=$(mktemp -d)
trap 'rm -f "$temp/build.zip"; rmdir "$temp"' EXIT
zip -q -X "$temp/build.zip" manifest.json *.js popup.html popup.css icons/*.png _locales/*/messages.json
zip -q -X -j "$temp/build.zip" ../LICENSE
unzip -tq "$temp/build.zip"
mv "$temp/build.zip" "$out"
