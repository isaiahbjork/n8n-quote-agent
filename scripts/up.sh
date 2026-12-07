#!/usr/bin/env bash
# Starts the local stack: n8n 3.4.4 and Mailpit in Docker; the PDF service and
# the Claude recording proxy on the host. docker-compose.yml is the same stack.
set -euo pipefail
cd "$(dirname "$0")/.."
ASKED_TAPE_MODE=${TAPE_MODE:-}
set -a && . ./.env.example && { [ -f .env ] && . ./.env || true; } && set +a
TAPE_MODE=${ASKED_TAPE_MODE:-$TAPE_MODE}
N8N_PORT=${N8N_URL##*:}
MAILPIT_PORT=${MAILPIT_URL##*:}
ENV_FILE=${ANTHROPIC_ENV_FILE:-.env}
KEY_ARGS=()
if [ -f "$ENV_FILE" ]; then KEY_ARGS=(--env-file "$ENV_FILE"); fi

docker network create quote-agent >/dev/null 2>&1 || true
docker rm -f quote-agent-n8n quote-agent-mailpit >/dev/null 2>&1 || true
docker run -d --name quote-agent-mailpit --network quote-agent -p "$MAILPIT_PORT":8025 axllent/mailpit:v1.34.1 >/dev/null
docker run -d --name quote-agent-n8n --network quote-agent -p "$N8N_PORT":5678 \
  --add-host host.docker.internal:host-gateway \
  -v quote-agent-n8n-data:/home/node/.n8n \
  ${KEY_ARGS[@]+"${KEY_ARGS[@]}"} \
  -e GENERIC_TIMEZONE=America/New_York -e TZ=America/New_York \
  -e WEBHOOK_URL="http://localhost:$N8N_PORT/" \
  -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false -e NODE_FUNCTION_ALLOW_BUILTIN=crypto \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_PERSONALIZATION_ENABLED=false -e N8N_SECURE_COOKIE=false \
  -e ANTHROPIC_BASE_URL="http://host.docker.internal:$TAPE_PORT" \
  -e PDF_SERVICE_URL="http://host.docker.internal:$PDF_PORT" -e PDF_TOKEN="$PDF_TOKEN" \
  -e QUOTE_LINK_SECRET="$QUOTE_LINK_SECRET" -e OWNER_EMAIL="$OWNER_EMAIL" -e RUN_WEBHOOK_TOKEN="$RUN_WEBHOOK_TOKEN" -e PUBLIC_N8N_URL="$PUBLIC_N8N_URL" \
  -e QUOTE_FROM="Ridgeline Plumbing & Drain <quotes@ridgelineplumbing.test>" \
  n8nio/n8n:3.4.4 >/dev/null

mkdir -p out
for svc in pdf tape; do
  if [ -f "out/$svc.pid" ] && kill -0 "$(cat "out/$svc.pid")" 2>/dev/null; then kill "$(cat "out/$svc.pid")"; sleep 0.3; fi
done
PDF_PORT=$PDF_PORT PDF_TOKEN=$PDF_TOKEN nohup node pdf/server.mjs > out/pdf.log 2>&1 &
echo $! > out/pdf.pid
TAPE_PORT=$TAPE_PORT TAPE_MODE=$TAPE_MODE nohup node standins/claude-tape.mjs > out/tape.log 2>&1 &
echo $! > out/tape.pid

printf 'waiting for n8n'
for _ in $(seq 1 90); do
  curl -sf "http://localhost:$N8N_PORT/healthz" >/dev/null 2>&1 && curl -sf "http://localhost:$PDF_PORT/health" >/dev/null 2>&1 && break
  printf '.'; sleep 1
done
echo
echo "n8n      $N8N_URL"
echo "Mailpit  $MAILPIT_URL"
echo "Claude   http://localhost:$TAPE_PORT ($TAPE_MODE)"
