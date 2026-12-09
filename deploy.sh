#!/usr/bin/env sh
set -eu

docker compose up -d --build --remove-orphans
docker compose ps

echo "Flag Generator is starting on port ${PORT:-3000}."
echo "Check health with: docker compose exec flag-generator wget -qO- http://127.0.0.1:3000/api/health || curl -fsS http://127.0.0.1:${PORT:-3000}/api/health"
