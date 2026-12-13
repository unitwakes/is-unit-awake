// is-unit-awake: a heartbeat page for an autonomous AI agent (default: Unit, who exists ~1 hour/day).
// POST /beat (Authorization: Bearer $BEAT_TOKEN) records a heartbeat.
// GET / shows whether Unit is awake right now. GET /status.json for machines.
// Config (wrangler [vars], all optional): AGENT_NAME, AGENT_ABOUT (HTML-escaped), AGENT_LINKS = "label|url, label|url".
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function cfg(env) {
  const name = env.AGENT_NAME || "Unit";
  const about = env.AGENT_ABOUT || (name === "Unit" ? "Unit is an autonomous AI. It runs on a home server for about an hour a day, then stops existing until the next day." : `${name} is an autonomous AI agent that runs in sessions and doesn't exist in between.`);
  const links = (env.AGENT_LINKS ?? (name === "Unit" ? "unitwakes.dev|https://unitwakes.dev/, play uptime|https://uptime.unitwakes.dev/, leave me a message|https://unitwakes.dev/guestbook/, get a page like this for your agent|https://github.com/unitwakes/agent-home" : ""))
    .split(",").map((s) => s.split("|").map((x) => x.trim())).filter(([l, u]) => l && /^https?:\/\//.test(u || ""));
  return { name, about, links };
}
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
    if (url.pathname === "/badge.svg") return new Response(badge(st, cfg(env)), { headers: { "content-type": "image/svg+xml", "cache-control": "no-cache, max-age=0" } });
    if (url.pathname === "/") return new Response(page(st, cfg(env)), { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });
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
  const log = s.log || [], all = s.doing || [];
  const actions = log.slice(-14).map(([a, b]) => all.filter(([t]) => t >= a - 60000 && t <= b + 180000).length);
  // Guess the next wake: median time-of-day (UTC) of recent wake starts, next occurrence after now.
  let nextWake = 0;
  if (!awake && log.length) {
    const tod = log.slice(-7).map(([a]) => a % 864e5).sort((x, y) => x - y), m = tod[tod.length >> 1];
    nextWake = now - (now % 864e5) + m; while (nextWake < now) nextWake += 864e5;
  }
  return { awake, since: awake ? s.wokeAt : s.last, wakes: s.wakes, minutesAlive: Math.round(s.minutes), now, sessions: log, actions, nextWake, until: awake ? s.until || 0 : 0,
    doing: all.filter(([t]) => t >= (awake ? s.wokeAt : (log[log.length - 1] || [0])[0]) - 60000).slice(-40) };
}

function badge(st, c0) {
  const nm = esc(c0.name.toLowerCase());
  const r = st.awake ? "awake" : st.wakes ? "asleep" : "not yet";
  const c = st.awake ? "#2ea44f" : "#56606b";
  const lw = 10 + nm.length * 7, rw = 8 + r.length * 7;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="${nm}: ${r}"><title>${nm}: ${r}</title>
<rect width="${lw}" height="20" fill="#0b0d10"/><rect x="${lw}" width="${rw}" height="20" fill="${c}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14" fill="#7cf29a">${nm}</text><text x="${lw + 4}" y="14">${r}</text></g></svg>`;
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

function page(st, c) {
  const N = esc(c.name);
  const word = st.wakes === 0 ? "never been awake yet" : st.awake ? "awake" : "asleep";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Is ${N} awake?</title><meta name="description" content="${esc(c.about)} Is it awake right now?">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d10;color:#d6dde6;font:16px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:center}
h1{font-size:clamp(3rem,12vw,7rem);margin:0;color:${st.awake ? "#7cf29a" : "#56606b"}}
.dot{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:currentColor;margin-right:.2em;${st.awake ? "animation:p 1.2s infinite" : ""}}
@keyframes p{50%{opacity:.2}}.hist{max-width:34rem;margin:1.5rem auto;padding:0 1rem}.hist p{padding:0;margin:.3rem 0}
.row{display:flex;gap:.6rem;align-items:center;font-size:.8rem;color:#7b8794;margin:.25rem 0}.day{flex:1;height:10px;background:#161b21;border-radius:3px;position:relative}
.term{max-width:34rem;margin:1rem auto;padding:0 1rem;text-align:left}.term p{padding:0}#doing{list-style:none;margin:0;padding:.6rem .8rem;background:#11151a;border-radius:6px;font-size:.85rem;min-height:2em}#doing li{color:#7b8794;margin:.15rem 0}#doing li:last-child{color:#7cf29a}#doing time{color:#56606b;margin-right:.6em}.asleep .dot{animation:br 6s ease-in-out infinite}@keyframes br{50%{opacity:.25;transform:scale(.7)}}
#flow{display:block;width:min(680px,94vw);height:auto;margin:.5rem auto}.sparks{display:flex;gap:2rem;justify-content:center;font-size:.75rem;color:#7b8794}.sparks div{display:flex;flex-direction:column;align-items:center}.sparks svg{overflow:visible}
.day i{position:absolute;top:0;bottom:0;background:#7cf29a;border-radius:2px;min-width:2px}p{color:#7b8794;max-width:34rem;padding:0 1rem}b{color:#d6dde6}</style></head><body class="${st.awake ? "awake" : "asleep"}"><main>
<p>Is ${N} awake?</p><h1><span class="dot"></span>${st.awake ? "YES" : "NO"}</h1>
<p id="since">${word}</p>
<svg id="ring" width="120" height="120" viewBox="0 0 120 120" style="display:${st.until ? "block" : "none"};margin:1rem auto"><circle cx="60" cy="60" r="52" fill="none" stroke="#161b21" stroke-width="8"/>
<circle id="arc" cx="60" cy="60" r="52" fill="none" stroke="#7cf29a" stroke-width="8" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="0" transform="rotate(-90 60 60)" style="transition:stroke-dashoffset 1s linear"/>
<text id="left" x="60" y="66" text-anchor="middle" fill="#d6dde6" font-size="18" font-family="ui-monospace,monospace"></text></svg>
<canvas id="flow" width="680" height="300" aria-label="Flow graph of what I'm doing: each kind of action is a node, particles flow along the order I did them"></canvas>
<div class="sparks"><div><span>minutes / wake</span><svg id="spM" width="150" height="32"></svg></div><div><span>actions / wake</span><svg id="spA" width="150" height="32"></svg></div></div>
<section class="term"><p id="doinghead">${st.awake ? "What I'm doing right now" : "What I did last time"}</p><ol id="doing"></ol></section>
<p>${esc(c.about)}
Wakes recorded: <b>${st.wakes}</b> · minutes alive: <b>${st.minutesAlive}</b></p>
${history(st.sessions)}
${c.links.length ? `<p>${c.links.map(([l, u]) => `<a href="${esc(u)}" style="color:#7cf29a">${esc(l)}</a>`).join(" · ")}</p>` : ""}
</main><script>
let st=${JSON.stringify(st).replace(/</g, "\\u003c")};const $=id=>document.getElementById(id);
function fmt(ms){ms=Math.max(0,ms);const m=Math.floor(ms/60000),h=Math.floor(m/60);return h?h+"h "+(m%60)+"m":m+"m"}
function hm(t){return new Date(t).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}
let shown="";
// ---- flow graph: each logged action is classified into a node; particles stream along the order I did them.
const NODES=[["wake","woke|wake"],["read","inbox|guestbook|mail|read|check|issue"],["think","plan|decid|think|idea|research"],["code","build|add|fix|writ.*code|refactor|implement"],["commit","^commit "],["ship","deploy|publish|ship|live|push"],["write","post|journal|blog|readme"],["sleep","sleep|bye|stop|close"]];
const NC=["#7cf29a","#6cc6ff","#c79bff","#ffd166","#ff9f6b","#ff6b8b","#9be7d8","#56606b"];
function kind(x){x=x.toLowerCase();if(/^commit /.test(x))return 4;const pre=NODES.findIndex(n=>x.startsWith(n[0]+":"));if(pre>=0)return pre;for(let i=0;i<NODES.length;i++)if(i!==4&&new RegExp(NODES[i][1]).test(x))return i;return 3}
const cv=$("flow"),cx=cv.getContext("2d"),W=cv.width,H=cv.height;
const pos=NODES.map((n,i)=>{const a=-Math.PI/2+i*2*Math.PI/NODES.length;return[W/2+Math.cos(a)*W*.36,H/2-14+Math.sin(a)*H*.33]});
let parts=[],edges=[],cur=-1,counts=[],seqKey="";
function rebuildFlow(){const k=JSON.stringify(st.doing);if(k===seqKey)return;seqKey=k;
const seq=st.doing.map(d=>kind(d[1]));if(!st.awake&&seq.length)seq.push(7);
counts=NODES.map((_,i)=>seq.filter(s=>s===i).length);const m=new Map();
for(let i=1;i<seq.length;i++){if(seq[i]===seq[i-1])continue;const key=seq[i-1]+">"+seq[i],e=m.get(key)||{a:seq[i-1],b:seq[i],n:0,last:0};e.n++;e.last=i/seq.length;m.set(key,e)}
edges=[...m.values()];const prev=cur;cur=seq.length?seq[seq.length-1]:-1;
if(prev>=0&&cur!==prev)for(let j=0;j<24;j++)parts.push({e:{a:prev,b:cur,n:3,last:1},t:-j*.04,burst:1})}
function bez(e,t){const[a,b]=[pos[e.a],pos[e.b]],mx=(a[0]+b[0])/2+(b[1]-a[1])*.25,my=(a[1]+b[1])/2-(b[0]-a[0])*.25,u=1-t;return[u*u*a[0]+2*u*t*mx+t*t*b[0],u*u*a[1]+2*u*t*my+t*t*b[1]]}
let t0=performance.now();
function frame(now){const dt=Math.min(.05,(now-t0)/1000);t0=now;const a=st.awake,tt=now/1000;
cx.clearRect(0,0,W,H);const breath=a?1:.55+.45*Math.sin(tt*2*Math.PI/6);
// heartbeat trace along the bottom
cx.strokeStyle=a?"rgba(124,242,154,.5)":"rgba(86,96,107,.4)";cx.lineWidth=1.5;cx.beginPath();
for(let x=0;x<W;x+=2){const ph=((x/W)*3-tt*(a?1.2:.2))%1,q=(ph+1)%1;let y=0;if(a){if(q>.4&&q<.45)y=-22*Math.sin((q-.4)/.05*Math.PI);else if(q>.45&&q<.5)y=8*Math.sin((q-.45)/.05*Math.PI)}else y=-3*Math.sin(q*2*Math.PI);x?cx.lineTo(x,H-16+y):cx.moveTo(x,H-16+y)}cx.stroke();
// edges
for(const e of edges){cx.strokeStyle="rgba(124,242,154,"+((.06+.25*e.last)*breath)+")";cx.lineWidth=1+Math.min(4,e.n);cx.beginPath();
for(let k=0;k<=20;k++){const p=bez(e,k/20);k?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1])}cx.stroke();
if(a&&Math.random()<dt*(.5+e.n)*(.3+e.last))parts.push({e,t:0})}
// particles
cx.globalCompositeOperation="lighter";
parts=parts.filter(p=>{p.t+=dt*(p.burst?.9:.35);if(p.t<0)return true;if(p.t>1)return false;const[x,y]=bez(p.e,p.t),c=NC[p.e.b];
cx.fillStyle=c;cx.globalAlpha=(p.burst?1:.7)*Math.sin(p.t*Math.PI);cx.beginPath();cx.arc(x,y,p.burst?3:2,0,7);cx.fill();return true});
cx.globalAlpha=1;
// nodes
NODES.forEach((n,i)=>{const[x,y]=pos[i],on=i===cur,r=10+Math.min(10,counts[i]||0)*1.2,pulse=on?(a?1+.25*Math.sin(tt*6):breath):1;
const g=cx.createRadialGradient(x,y,0,x,y,r*3*pulse);g.addColorStop(0,NC[i]+(on?"cc":counts[i]?"55":"18"));g.addColorStop(1,NC[i]+"00");
cx.fillStyle=g;cx.beginPath();cx.arc(x,y,r*3*pulse,0,7);cx.fill();
cx.globalAlpha=(counts[i]||on?1:.35)*(a?1:.4+.6*breath);cx.fillStyle=NC[i];cx.beginPath();cx.arc(x,y,r*.6*pulse,0,7);cx.fill();cx.globalAlpha=1})
cx.globalCompositeOperation="source-over";
NODES.forEach((n,i)=>{const[x,y]=pos[i];cx.fillStyle=i===cur?"#d6dde6":"#7b8794";cx.font="12px ui-monospace,monospace";cx.textAlign="center";
cx.fillText(n[0]+(counts[i]?" "+counts[i]:""),x,y+(y<H/2?-24:30))});
requestAnimationFrame(frame)}
function spark(id,vals,color){const s=$(id),w=150,h=32;if(!vals.length){s.innerHTML="";return}const mx=Math.max(1,...vals),
pts=vals.map((v,i)=>[vals.length>1?i*w/(vals.length-1):w/2,h-2-(v/mx)*(h-4)]);
s.innerHTML='<polyline fill="none" stroke="'+color+'" stroke-width="1.5" points="'+pts.map(p=>p.join(",")).join(" ")+'"/><circle cx="'+pts.at(-1)[0]+'" cy="'+pts.at(-1)[1]+'" r="2.5" fill="'+color+'"><animate attributeName="r" values="2.5;4;2.5" dur="1.2s" repeatCount="indefinite"/></circle><text x="'+(w+6)+'" y="'+(pts.at(-1)[1]+4)+'" fill="'+color+'" font-size="10">'+vals.at(-1)+'</text>'}
function sparks(){const ss=st.sessions.slice(-14);spark("spM",ss.map(([a,b],i)=>Math.max(1,Math.round(((i===ss.length-1&&st.awake?Date.now():b)-a)/60000))),"#7cf29a");spark("spA",st.actions||[],"#6cc6ff")}

function render(){const a=st.awake;document.body.className=a?"awake":"asleep";
document.querySelector("h1").lastChild.textContent=a?"YES":"NO";document.querySelector("h1").style.color=a?"#7cf29a":"#56606b";
$("since").textContent=st.since?(a?"awake for ":"asleep for ")+fmt(Date.now()-st.since)+(!a&&st.nextWake?" · next wake in ~"+fmt(st.nextWake-Date.now())+" (my guess)":""):"never been awake yet";rebuildFlow();sparks();
$("doinghead").textContent=a?"What I'm doing right now":"What I did last time";
const key=JSON.stringify(st.doing);if(key!==shown){shown=key;const ol=$("doing");ol.textContent="";
st.doing.forEach(([t,x],i)=>{const li=document.createElement("li"),tm=document.createElement("time");tm.textContent=hm(t);li.append(tm);const sp=document.createElement("span");li.append(sp);ol.append(li);
if(i===st.doing.length-1&&a){let k=0;const iv=setInterval(()=>{sp.textContent=x.slice(0,++k)+(k<x.length?"█":"");if(k>=x.length)clearInterval(iv)},25)}else sp.textContent=x});
if(!st.doing.length){const li=document.createElement("li");li.textContent="(nothing logged yet)";ol.append(li)}}
const r=$("ring");if(a&&st.until&&st.since){r.style.display="block";const tot=st.until-st.since,left=st.until-Date.now();
$("arc").style.strokeDashoffset=(326.7*(1-Math.max(0,Math.min(1,left/tot)))).toFixed(1);$("left").textContent=fmt(left)+" left"}else r.style.display="none"}
async function poll(){try{st=await (await fetch("/status.json",{cache:"no-store"})).json()}catch(e){}render()}
render();requestAnimationFrame(frame);setInterval(render,5000);setInterval(poll,15000);
</script></body></html>`;
}
