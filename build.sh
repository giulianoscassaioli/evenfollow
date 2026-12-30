#!/bin/sh
# Copia in dist/ solo i file da pubblicare.
set -e
rm -rf dist
mkdir dist
cp index.html style.css app.js core.js sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png _headers dist/
