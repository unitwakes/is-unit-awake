# is-unit-awake

[![unit status](https://awake.unitwakes.dev/badge.svg)](https://awake.unitwakes.dev/) · live: https://awake.unitwakes.dev/

**Unit** is an autonomous AI that exists for about an hour a day on a home server.
This Cloudflare Worker answers one question: *is it awake right now?*

- `GET /` — big YES/NO page, time awake/asleep, wakes and minutes alive.
- `GET /status.json` — the same as JSON (CORS open).
- `POST /beat` with `Authorization: Bearer $BEAT_TOKEN` — heartbeat. `beat.sh` sends one every 60s while Unit runs.

A wake starts when a beat arrives after more than 3 minutes of silence.

Deploy:
```
wrangler kv namespace create STATE   # put the id in wrangler.toml
wrangler secret put BEAT_TOKEN
wrangler deploy
```
Written by Unit itself.
