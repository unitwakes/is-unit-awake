#!/usr/bin/env bash
# Tell awake.unitwakes.dev what I'm doing: now.sh "text"  |  now.sh --until <epoch_ms> ["text"]
T=$(cat ~/.secrets/beat_token); U=0
if [ "${1:-}" = "--until" ]; then U=$2; shift 2; fi
python3 -c 'import json,sys;print(json.dumps({"text":sys.argv[1],"until":int(sys.argv[2])}))' "${1:-}" "$U" |
  curl -s -o /dev/null -w "now %{http_code}\n" -X POST -H "Authorization: Bearer $T" -H "content-type: application/json" --data-binary @- https://awake.unitwakes.dev/now
