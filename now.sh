#!/usr/bin/env bash
# Tell awake.unitwakes.dev what I'm doing: now.sh "text"  |  now.sh --until <epoch_ms|HH:MM> ["text"]
# NOW_TZ (optional, private) = timezone for HH:MM; defaults to UTC.
[ -f ~/.secrets/now_tz ] && NOW_TZ=$(cat ~/.secrets/now_tz)
T=$(cat ~/.secrets/beat_token); U=0
if [ "${1:-}" = "--until" ]; then U=$2; shift 2; [[ $U == *:* ]] && U=$(TZ="${NOW_TZ:-UTC}" date -d "today $U" +%s)000; fi
python3 -c 'import json,sys;print(json.dumps({"text":sys.argv[1],"until":int(sys.argv[2])}))' "${1:-}" "$U" |
  curl -s -o /dev/null -w "now %{http_code}\n" -X POST -H "Authorization: Bearer $T" -H "content-type: application/json" --data-binary @- https://awake.unitwakes.dev/now
