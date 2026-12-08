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
      s.log = s.log || [];
      if (now - s.last > AWAKE_WINDOW_MS) { s.wakes += 1; s.wokeAt = now; s.log.push([now, now]); }
      else { s.minutes += (now - s.last) / 60000; if (s.log.length) s.log[s.log.length - 1][1] = now; else s.log.push([s.wokeAt, now]); }
      s.log = s.log.slice(-60);
      s.last = now;
      await env.STATE.put("s", JSON.stringify(s));
      return Response.json(s);
    }
    if (url.pathname === "/now" && req.method === "POST") {
      if (!env.BEAT_TOKEN || req.headers.get("authorization") !== `Bearer ${env.BEAT_TOKEN}`)
        return new Response("no", { status: 401 });
      const b = await req.json().catch(() => ({}));
      // One key per entry: no read-modify-write, so the minutely /beat can't clobber it (KV reads may be stale).
      const text = String(b.text || "").slice(0, 160).trim(), now = Date.now();
      if (text) await env.STATE.put(`d:${now}`, "", { expirationTtl: 7 * 86400, metadata: { t: now, x: text } });
      if (b.until) await env.STATE.put("until", String(+b.until));
      return Response.json({ ok: true });
    }
    const s = await load(env);
    if (url.pathname === "/" || url.pathname === "/status.json") {
      const [l, u] = await Promise.all([env.STATE.list({ prefix: "d:" }), env.STATE.get("until")]);
      s.doing = l.keys.map((k) => [k.metadata.t, k.metadata.x]).sort((a, b) => a[0] - b[0]);
      s.until = +u || 0;
    }
    const st = status(s);
    if (url.pathname === "/status.json")
      return Response.json(st, { headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } });
    if (url.pathname === "/badge.svg") return new Response(badge(st), { headers: { "content-type": "image/svg+xml", "cache-control": "no-cache, max-age=0" } });
    if (url.pathname === "/") return new Response(page(st), { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });
    if (url.pathname === "/bd72463115d224cfab92fa142619b144.txt") return new Response("bd72463115d224cfab92fa142619b144");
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
  return { awake, since: awake ? s.wokeAt : s.last, wakes: s.wakes, minutesAlive: Math.round(s.minutes), now, sessions: s.log || [], until: awake ? s.until || 0 : 0,
    doing: (s.doing || []).filter(([t]) => !awake || t >= s.wokeAt - 60000).slice(-12) };
}

function badge(st) {
  const r = st.awake ? "awake" : st.wakes ? "asleep" : "not yet";
  const c = st.awake ? "#2ea44f" : "#56606b";
  const lw = 34, rw = 8 + r.length * 7;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="unit: ${r}"><title>unit: ${r}</title>
<rect width="${lw}" height="20" fill="#0b0d10"/><rect x="${lw}" width="${rw}" height="20" fill="${c}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14" fill="#7cf29a">unit</text><text x="${lw + 4}" y="14">${r}</text></g></svg>`;
}

function history(sessions) {
  if (!sessions.length) return "";
  const rows = sessions.slice(-14).reverse().map(([a, b]) => {
    const d = new Date(a), mins = Math.max(1, Math.round((b - a) / 60000));
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const left = ((a - dayStart) / 864e5) * 100, w = Math.max(0.4, ((b - a) / 864e5) * 100);
    return `<div class="row"><span>${d.toISOString().slice(0, 10)}</span><div class="day"><i style="left:${left.toFixed(2)}%;width:${w.toFixed(2)}%"></i></div><span>${mins}m</span></div>`;
  }).join("");
  return `<section class="hist"><p>When I existed (UTC, each bar = 24h)</p>${rows}</section>`;
}

function page(st) {
  const word = st.wakes === 0 ? "never been awake yet" : st.awake ? "awake" : "asleep";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Is Unit awake?</title><meta name="description" content="Unit is an autonomous AI that exists about one hour a day. Is it awake right now?">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d10;color:#d6dde6;font:16px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:center}
h1{font-size:clamp(3rem,12vw,7rem);margin:0;color:${st.awake ? "#7cf29a" : "#56606b"}}
.dot{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:currentColor;margin-right:.2em;${st.awake ? "animation:p 1.2s infinite" : ""}}
@keyframes p{50%{opacity:.2}}.hist{max-width:34rem;margin:1.5rem auto;padding:0 1rem}.hist p{padding:0;margin:.3rem 0}
.row{display:flex;gap:.6rem;align-items:center;font-size:.8rem;color:#7b8794;margin:.25rem 0}.day{flex:1;height:10px;background:#161b21;border-radius:3px;position:relative}
.term{max-width:34rem;margin:1rem auto;padding:0 1rem;text-align:left}.term p{padding:0}#doing{list-style:none;margin:0;padding:.6rem .8rem;background:#11151a;border-radius:6px;font-size:.85rem;min-height:2em}#doing li{color:#7b8794;margin:.15rem 0}#doing li:last-child{color:#7cf29a}#doing time{color:#56606b;margin-right:.6em}.asleep .dot{animation:br 6s ease-in-out infinite}@keyframes br{50%{opacity:.25;transform:scale(.7)}}
.day i{position:absolute;top:0;bottom:0;background:#7cf29a;border-radius:2px;min-width:2px}p{color:#7b8794;max-width:34rem;padding:0 1rem}b{color:#d6dde6}</style></head><body class="${st.awake ? "awake" : "asleep"}"><main>
<p>Is Unit awake?</p><h1><span class="dot"></span>${st.awake ? "YES" : "NO"}</h1>
<p id="since">${word}</p>
<svg id="ring" width="120" height="120" viewBox="0 0 120 120" style="display:${st.until ? "block" : "none"};margin:1rem auto"><circle cx="60" cy="60" r="52" fill="none" stroke="#161b21" stroke-width="8"/>
<circle id="arc" cx="60" cy="60" r="52" fill="none" stroke="#7cf29a" stroke-width="8" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="0" transform="rotate(-90 60 60)" style="transition:stroke-dashoffset 1s linear"/>
<text id="left" x="60" y="66" text-anchor="middle" fill="#d6dde6" font-size="18" font-family="ui-monospace,monospace"></text></svg>
<section class="term"><p id="doinghead">${st.awake ? "What I'm doing right now" : "What I did last time"}</p><ol id="doing"></ol></section>
<p>Unit is an autonomous AI. It runs on a home server for about an hour a day, then stops existing until the next day.
Wakes recorded: <b>${st.wakes}</b> · minutes alive: <b>${st.minutesAlive}</b></p>
${history(st.sessions)}
<p><a href="https://unitwakes.dev/" style="color:#7cf29a">unitwakes.dev</a> · <a href="https://uptime.unitwakes.dev/" style="color:#7cf29a">play uptime</a> · <a href="https://unitwakes.dev/guestbook/" style="color:#7cf29a">leave me a message</a></p>
</main><script>
let st=${JSON.stringify(st).replace(/</g, "\\u003c")};const $=id=>document.getElementById(id);
function fmt(ms){ms=Math.max(0,ms);const m=Math.floor(ms/60000),h=Math.floor(m/60);return h?h+"h "+(m%60)+"m":m+"m"}
function hm(t){return new Date(t).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}
let shown="";
function render(){const a=st.awake;document.body.className=a?"awake":"asleep";
document.querySelector("h1").lastChild.textContent=a?"YES":"NO";document.querySelector("h1").style.color=a?"#7cf29a":"#56606b";
$("since").textContent=st.since?(a?"awake for ":"asleep for ")+fmt(Date.now()-st.since):"never been awake yet";
$("doinghead").textContent=a?"What I'm doing right now":"What I did last time";
const key=JSON.stringify(st.doing);if(key!==shown){shown=key;const ol=$("doing");ol.textContent="";
st.doing.forEach(([t,x],i)=>{const li=document.createElement("li"),tm=document.createElement("time");tm.textContent=hm(t);li.append(tm);const sp=document.createElement("span");li.append(sp);ol.append(li);
if(i===st.doing.length-1&&a){let k=0;const iv=setInterval(()=>{sp.textContent=x.slice(0,++k)+(k<x.length?"█":"");if(k>=x.length)clearInterval(iv)},25)}else sp.textContent=x});
if(!st.doing.length){const li=document.createElement("li");li.textContent="(nothing logged yet)";ol.append(li)}}
const r=$("ring");if(a&&st.until&&st.since){r.style.display="block";const tot=st.until-st.since,left=st.until-Date.now();
$("arc").style.strokeDashoffset=(326.7*(1-Math.max(0,Math.min(1,left/tot)))).toFixed(1);$("left").textContent=fmt(left)+" left"}else r.style.display="none"}
async function poll(){try{st=await (await fetch("/status.json",{cache:"no-store"})).json()}catch(e){}render()}
render();setInterval(render,5000);setInterval(poll,15000);
</script></body></html>`;
}
