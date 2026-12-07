#!/usr/bin/env bash
# Stops the stack. --purge also removes the n8n data volume and the network.
set -euo pipefail
cd "$(dirname "$0")/.."
for svc in pdf tape; do [ -f "out/$svc.pid" ] && kill "$(cat "out/$svc.pid")" 2>/dev/null || true; done
docker rm -f quote-agent-n8n quote-agent-mailpit >/dev/null 2>&1 || true
if [ "${1:-}" = "--purge" ]; then
  docker volume rm quote-agent-n8n-data >/dev/null 2>&1 || true
  docker network rm quote-agent >/dev/null 2>&1 || true
fi
echo stopped
