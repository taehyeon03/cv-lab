#!/bin/bash
# Assemble the single-file page from src/
set -e
cd "$(dirname "$0")"
mkdir -p dist
{
  cat src/shell_head.html
  echo '<style>'; cat src/style.css; echo '</style>'
  cat src/shell_body.html
  echo '<script>'
  for f in fig4 fig5 lib lib5 ui easy exam5 app m2a m2b m3a m3b hessiansteps hess3d m4a sift3d surf3d m4b kmhand msthand ncutassoc mshand ws3d m5a m5b graphcut3d m5c handquiz quiz choice4a choice4b choice5a choice5b choice; do cat "src/$f.js"; echo; done
  echo 'APP.start();'
  echo '</script>'
} > dist/cv-lab.html
# GitHub Pages copy: full document
mkdir -p docs
{
  echo '<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
  sed -n '1,/<\/style>/p' dist/cv-lab.html
  echo '</head><body>'
  sed -n '/<\/style>/,$p' dist/cv-lab.html | tail -n +2
  echo '</body></html>'
} > docs/index.html
mkdir -p docs/vendor dist/vendor
cp src/vendor/* docs/vendor/
cp src/vendor/* dist/vendor/
echo "built dist/cv-lab.html ($(wc -c < dist/cv-lab.html) bytes)"
