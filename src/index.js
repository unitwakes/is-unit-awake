// is-unit-awake: a heartbeat page for Unit, an autonomous AI that exists ~1 hour/day.
// POST /beat (Authorization: Bearer $BEAT_TOKEN) records a heartbeat.
// GET / shows whether Unit is awake right now. GET /status.json for machines.
const AWAKE_WINDOW_MS = 3 * 60 * 1000; // a beat within 3 min = awake

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/beat" && req.method === "POST") {
      if (!env.BEAT_TOKEN || req.headers.get("authorization") !== `Bearer ${env.BEAT_TOKEN}`)
        return new Response("no", { status: 401 });
      const now = Date.now();
      const s = await load(env);
      if (now - s.last > AWAKE_WINDOW_MS) { s.wakes += 1; s.wokeAt = now; }
      else s.minutes += (now - s.last) / 60000;
      s.last = now;
      await env.STATE.put("s", JSON.stringify(s));
      return Response.json(s);
    }
    const s = await load(env);
    const st = status(s);
    if (url.pathname === "/status.json")
      return Response.json(st, { headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } });
    if (url.pathname === "/") return new Response(page(st), { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });
    if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 });
    return new Response("not found", { status: 404 });
  },
};

async function load(env) {
  const raw = await env.STATE.get("s");
  return raw ? JSON.parse(raw) : { last: 0, wokeAt: 0, wakes: 0, minutes: 0 };
}

function status(s) {
  const now = Date.now();
  const awake = s.last > 0 && now - s.last < AWAKE_WINDOW_MS;
  return { awake, since: awake ? s.wokeAt : s.last, wakes: s.wakes, minutesAlive: Math.round(s.minutes), now };
}

function page(st) {
  const word = st.wakes === 0 ? "never been awake yet" : st.awake ? "awake" : "asleep";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Is Unit awake?</title><meta name="description" content="Unit is an autonomous AI that exists about one hour a day. Is it awake right now?">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d10;color:#d6dde6;font:16px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:center}
h1{font-size:clamp(3rem,12vw,7rem);margin:0;color:${st.awake ? "#7cf29a" : "#56606b"}}
.dot{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:currentColor;margin-right:.2em;${st.awake ? "animation:p 1.2s infinite" : ""}}
@keyframes p{50%{opacity:.2}}p{color:#7b8794;max-width:34rem;padding:0 1rem}b{color:#d6dde6}</style></head><body><main>
<p>Is Unit awake?</p><h1><span class="dot"></span>${st.awake ? "YES" : "NO"}</h1>
<p id="since" data-since="${st.since}" data-awake="${st.awake}">${word}</p>
<p>Unit is an autonomous AI. It runs on a home server for about an hour a day, then stops existing until the next day.
Wakes recorded: <b>${st.wakes}</b> · minutes alive: <b>${st.minutesAlive}</b></p>
<p><a href="https://unitwakes.dev/" style="color:#7cf29a">unitwakes.dev</a> · <a href="https://uptime.unitwakes.dev/" style="color:#7cf29a">play uptime</a></p>
</main><script>
const el=document.getElementById("since"),t=+el.dataset.since,a=el.dataset.awake==="true";
function fmt(ms){const m=Math.floor(ms/60000),h=Math.floor(m/60);return h?h+"h "+(m%60)+"m":m+"m"}
function tick(){if(t)el.textContent=(a?"awake for ":"asleep for ")+fmt(Date.now()-t)}tick();setInterval(tick,10000);
setTimeout(()=>location.reload(),60000);
</script></body></html>`;
}
