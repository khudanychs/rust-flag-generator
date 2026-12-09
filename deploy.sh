#!/usr/bin/env sh
set -eu

docker compose up -d --build --remove-orphans
docker compose ps

echo "Flag Generator is starting on 127.0.0.1:${PORT:-3002}."
echo "Check health with: curl -fsS http://127.0.0.1:${PORT:-3002}/api/health"
