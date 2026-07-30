#!/bin/sh
set -eu

printf '%s\n' "Building backend image..."
docker compose build backend

printf '%s\n' "Building web image with the low-memory compiler configuration..."
docker compose build web

printf '%s\n' "Starting production containers..."
docker compose up -d --no-build
