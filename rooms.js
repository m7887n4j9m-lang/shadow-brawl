// Онлайн-комнаты: живые игроки в приоритете, свободные места занимают боты.
const E = require('./engine');
const MAXP = 10, WAIT = 12; // секунд ожидания людей
const rooms = new Set(), byUid = new Map();
const send = (ws, o) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(o)); } catch (e) {} };
const cl = v => Math.max(-1, Math.min(1, Number(v) || 0));
const r1 = v => Math.round(v * 10) / 10;

function openRoom() {
  for (const r of rooms) if (r.state === 'wait' && r.pl.length < MAXP) return r;
  const r = { state: 'wait', pl: [], t0: Date.now(), map: 0, eng: null, tick: 0 };
  rooms.add(r); return r;
}
function startRoom(r) {
  r.state = 'play'; r.eng = E.makeRoom(r.map); r.eng.setup(r.pl);
  const roster = r.eng.ents().map(e => [e.id, e.name, e.skin.idx, e.bot ? 1 : 0]);
  for (const p of r.pl) send(p.ws, { t: 'start', map: r.map, you: p.id, cd: r.eng.cd(), roster });
}
function onClose(ws) {
  const p = ws._p; if (!p) return;
  if (byUid.get(p.uid) === ws) byUid.delete(p.uid);
  p.gone = true; const r = p.room;
  if (r.state === 'wait') { r.pl = r.pl.filter(x => x !== p); if (!r.pl.length) rooms.delete(r); }
  else { const f = r.eng.ents().find(e => e.id === p.id); if (f && f.alive && !p.ended) r.eng.toBot(f); }
}
async function onMsg(ws, raw, ctx) {
  let m; try { m = JSON.parse(raw); } catch (e) { return; }
  if (m.t === 'p') { send(ws, { t: 'p', c: m.c }); return; }
  if (m.t === 'join' && !ws._p && !ws._j) {
    ws._j = true;
    try {
      const pr = await ctx.auth(m); if (!pr) return ws.close();
      const old = byUid.get(pr.uid); if (old && old !== ws) try { old.close(); } catch (e) {}
      byUid.set(pr.uid, ws);
      const r = openRoom(); pr.ws = ws; pr.room = r; pr.ended = false; pr.gone = false;
      if (!r.pl.length) { r.map = pr.map; r.t0 = Date.now(); }
      r.pl.push(pr); ws._p = pr;
      send(ws, { t: 'wait', n: r.pl.length, max: MAXP, left: WAIT });
    } catch (e) { console.error('join:', e.message); try { ws.close(); } catch (x) {} }
    return;
  }
  const p = ws._p; if (!p || p.room.state !== 'play') return;
  const f = p.room.eng.ents().find(e => e.id === p.id); if (!f || !f.alive) return;
  if (m.t === 'in') f.inp = { mx: cl(m.mx), my: cl(m.my) };
  else if (m.t === 'fire') p.room.eng.fire(f);
  else if (m.t === 'sup') p.room.eng.superShot(f);
}
function step() {
  for (const r of rooms) {
    if (r.state === 'wait') {
      const left = WAIT - (Date.now() - r.t0) / 1000;
      if (r.pl.length >= MAXP || left <= 0) startRoom(r);
      else if (++r.tick % 7 === 0) for (const p of r.pl) send(p.ws, { t: 'wait', n: r.pl.length, max: MAXP, left: Math.ceil(left) });
      continue;
    }
    const g = r.eng; g.update(1 / 30); r.tick++;
    const ents = g.ents(), alive = ents.filter(e => e.alive).length;
    for (const p of r.pl) {
      if (p.ended) continue;
      const f = ents.find(e => e.id === p.id);
      if (!f.alive) { p.ended = true; send(p.ws, { t: 'end', win: false, rank: alive + 1, kills: f.kills }); }
      else if (alive <= 1) { p.ended = true; send(p.ws, { t: 'end', win: true, rank: 1, kills: f.kills }); }
    }
    if (r.tick % 2 === 0) {
      const ev = g.events.splice(0);
      for (const p of r.pl) {
        if (p.ended || p.gone) continue;
        const me = ents.find(e => e.id === p.id), vis = ents.filter(e => e.alive && g.sees(me, e));
        send(p.ws, { t: 's', T: r1(g.T()), cd: r1(g.cd()), al: alive,
          e: vis.map(e => [e.id, r1(e.x), r1(e.y), +e.a.toFixed(2), Math.round(e.hp), e.max, e.ammo, +e.rl.toFixed(2), 1, e.kills, e.bush, +e.rev.toFixed(1), +e.sup.toFixed(2)]),
          b: g.bul().map(b => [r1(b.x), r1(b.y), b.c]), o: g.orbs().map(o => [r1(o.x), r1(o.y)]), f: ev });
      }
    }
    if (alive <= 1 || r.pl.every(p => p.ended || p.gone)) rooms.delete(r);
  }
}
setInterval(() => { const t0 = Date.now(); step(); const d = Date.now() - t0; if (d > 30) console.warn('Медленный тик сервера: ' + d + ' мс, комнат: ' + rooms.size); }, 33);
function attach(server, ctx) {
  const { WebSocketServer } = require('ws');
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
  wss.on('connection', ws => { ws.on('message', d => onMsg(ws, String(d), ctx)); ws.on('close', () => onClose(ws)); ws.on('error', () => {}); });
  console.log('Онлайн-комнаты включены (WebSocket /ws)');
}
module.exports = { attach, onMsg, rooms };
