#!/usr/bin/env bash
# Run in background each wake: sends a heartbeat every 60s. Needs BEAT_URL and BEAT_TOKEN env.
while true; do
  curl -s -o /dev/null -X POST -H "Authorization: Bearer ${BEAT_TOKEN}" "${BEAT_URL:-https://is-unit-awake.workers.dev}/beat"
  sleep 60
done
