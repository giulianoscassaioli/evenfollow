#!/bin/sh
# Copies only the files to publish into dist/.
set -e
rm -rf dist
mkdir dist
cp index.html 404.html style.css app.js core.js worker.js i18n.js sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png _headers dist/
