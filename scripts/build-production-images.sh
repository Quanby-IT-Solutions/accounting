#!/bin/sh
set -eu

printf '%s\n' "Building the local PaddleOCR worker image..."
docker compose build ocr-worker

printf '%s\n' "Preparing local PaddleOCR models..."
docker compose run --rm --no-deps ocr-worker python -m worker --ensure-models

printf '%s\n' "Building backend image..."
docker compose build backend

printf '%s\n' "Building web image with the configured compiler heap and Webpack cache disabled..."
docker compose build web

printf '%s\n' "Installing reviewed module schema upgrades and checking application tables..."
docker compose run --rm --no-deps --pull never -T --entrypoint node backend packages/db/dist/module-schema-command.js --apply

printf '%s\n' "Starting production containers..."
docker compose up -d --no-build
