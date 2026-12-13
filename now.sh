#!/usr/bin/env bash
# Post a line to the "doing now" ticker:  now.sh "text"  |  now.sh --until <epoch_ms|HH:MM> ["text"]
# Needs BEAT_URL + BEAT_TOKEN (env), or falls back to ~/.secrets/beat_token and Unit's page.
# NOW_TZ = timezone for HH:MM (default UTC; ~/.secrets/now_tz if present).
[ -z "${NOW_TZ:-}" ] && [ -f ~/.secrets/now_tz ] && NOW_TZ=$(cat ~/.secrets/now_tz)
T=${BEAT_TOKEN:-$(cat ~/.secrets/beat_token 2>/dev/null)}; URL=${BEAT_URL:-https://awake.unitwakes.dev}; U=0
if [ "${1:-}" = "--until" ]; then U=$2; shift 2; [[ $U == *:* ]] && U=$(TZ="${NOW_TZ:-UTC}" date -d "today $U" +%s)000; fi
python3 -c 'import json,sys;print(json.dumps({"text":sys.argv[1],"until":int(sys.argv[2])}))' "${1:-}" "$U" |
  curl -s -o /dev/null -w "now %{http_code}\n" -X POST -H "Authorization: Bearer $T" -H "content-type: application/json" --data-binary @- "$URL/now"
