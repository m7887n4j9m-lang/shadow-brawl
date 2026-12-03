// Shadow Brawl API: оплата Telegram Stars + хранение игроков в Supabase.
// Без внешних библиотек, нужен только Node.js 18+.
const http = require('http');
const crypto = require('crypto');

const clean = v => (v || '').trim().replace(/^["']|["']$/g, '');
const BOT_TOKEN = clean(process.env.BOT_TOKEN).replace(/^bot/i, '');
const SUPABASE_URL = clean(process.env.SUPABASE_URL).replace(/\/+$/, '');
const SUPABASE_KEY = clean(process.env.SUPABASE_KEY);
const WEBHOOK_SECRET = clean(process.env.WEBHOOK_SECRET);
const PORT = process.env.PORT || 3000;
const TEST_PRICE = process.env.TEST_PRICE === '1'; // 1 = все товары по 1 Star (для проверки)
const PUBLIC_URL = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL;

for (const k of ['BOT_TOKEN', 'SUPABASE_URL', 'SUPABASE_KEY', 'WEBHOOK_SECRET']) {
  if (!process.env[k]) console.error('НЕ ЗАДАНА переменная: ' + k);
}

// Каталог товаров (цены и выдача только здесь, на сервере)
const ITEMS = {
  boost: { title: 'Усилитель атаки', desc: '+15% к урону навсегда', price: 15, owned: p => p.boost, grant: () => ({ boost: true }) },
  gems1: { title: 'Горсть кристаллов', desc: '150 кристаллов', price: 30, owned: () => false, grant: p => ({ gems: p.gems + 150 }) },
  xp:    { title: 'Свиток опыта', desc: '+400 опыта', price: 45, owned: () => false,
           grant: p => { const x = (p.xp || 0) + 400, a = 1 + Math.floor(Math.sqrt((p.xp || 0) / 25)), b = 1 + Math.floor(Math.sqrt(x / 25)); let g = 0; for (let l = a + 1; l <= b; l++) g += 20 + 5 * l; return { xp: x, gems: p.gems + g }; } },
  armor: { title: 'Броня', desc: '+10% здоровья навсегда', price: 60, owned: p => p.owned.includes(101), grant: p => ({ owned: [...p.owned, 101] }) },
  gems2: { title: 'Сундук кристаллов', desc: '500 кристаллов', price: 75, owned: () => false, grant: p => ({ gems: p.gems + 500 }) },
  skin:  { title: 'Скин «Лорд Затмения»', desc: 'Эксклюзивный облик', price: 90, owned: p => p.owned.includes(4), grant: p => ({ owned: [...p.owned, 4] }) },
  speed: { title: 'Сапоги ветра', desc: '+8% скорости навсегда', price: 105, owned: p => p.owned.includes(102), grant: p => ({ owned: [...p.owned, 102] }) },
  pass:  { title: 'Brawl Pass: Тень', desc: '+20% кристаллов за бой и 200 кристаллов', price: 120, owned: p => p.pass, grant: p => ({ pass: true, gems: p.gems + 200 }) },
  gems3: { title: 'Гора кристаллов', desc: '1500 кристаллов', price: 150, owned: () => false, grant: p => ({ gems: p.gems + 1500 }) }
};

// ---------- Supabase ----------
function sbHeaders() {
  const h = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SUPABASE_KEY;
  return h;
}
async function sb(path, opt = {}) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/' + path, { ...opt, headers: { ...sbHeaders(), ...(opt.headers || {}) } });
  const t = await r.text();
  if (!r.ok) { const e = new Error('Supabase ' + r.status + ': ' + t); e.status = r.status; throw e; }
  return t ? JSON.parse(t) : null;
}
async function getPlayer(u) {
  let rows = await sb(`players?id=eq.${u.id}&select=*`);
  if (rows[0]) return rows[0];
  rows = await sb('players', {
    method: 'POST',
    headers: { Prefer: 'return=representation,resolution=ignore-duplicates' },
    body: JSON.stringify({ id: u.id, name: u.first_name || 'Player' })
  });
  if (rows && rows[0]) return rows[0];
  return (await sb(`players?id=eq.${u.id}&select=*`))[0];
}
async function updatePlayer(id, patch) {
  const rows = await sb(`players?id=eq.${id}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch)
  });
  return rows[0];
}
const lvl = xp => 1 + Math.floor(Math.sqrt((xp || 0) / 25));
const MAP_COST = [0, 0, 100, 150, 200, 300, 400, 500, 650, 800];
const view = p => ({ gems: p.gems, owned: p.owned, pass: p.pass, boost: p.boost, stars_spent: p.stars_spent, xp: p.xp || 0, maps: p.maps || [0, 1] });

// ---------- Telegram ----------
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const j = await r.json();
  if (!j.ok) throw new Error(method + ': ' + j.description);
  return j.result;
}

// Проверка подписи initData (так мы знаем, что запрос пришёл из Telegram от реального игрока)
function verify(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const str = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(str).digest('hex');
  const a = Buffer.from(calc), b = Buffer.from(hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 86400) return null;
  try { return JSON.parse(p.get('user')); } catch { return null; }
}

// Выдача товара после успешной оплаты (один платёж = одна выдача)
async function fulfill(uid, itemId, sp, from) {
  const item = ITEMS[itemId];
  if (!item) return;
  try {
    await sb('payments', { method: 'POST', body: JSON.stringify({
      charge_id: sp.telegram_payment_charge_id, user_id: Number(uid), item_id: itemId, stars: sp.total_amount }) });
  } catch (e) { if (e.status === 409) return; throw e; } // уже обработан
  try {
    const pl = await getPlayer({ id: Number(uid), first_name: from && from.first_name });
    await updatePlayer(uid, { ...item.grant(pl), stars_spent: (pl.stars_spent || 0) + sp.total_amount });
    console.log('Выдано', itemId, 'игроку', uid);
  } catch (e) {
    await sb(`payments?charge_id=eq.${encodeURIComponent(sp.telegram_payment_charge_id)}`, { method: 'DELETE' }).catch(() => {});
    throw e; // Telegram повторит запрос
  }
}

async function handleUpdate(upd) {
  if (upd.pre_checkout_query) {
    const q = upd.pre_checkout_query;
    let ok = false, msg = 'Товар недоступен';
    try {
      const [uid, itemId] = String(q.invoice_payload).split(':');
      const item = ITEMS[itemId];
      if (item && String(q.from.id) === uid && q.currency === 'XTR') {
        const pl = await getPlayer(q.from);
        if (!item.owned(pl)) ok = true; else msg = 'Этот товар уже куплен';
      }
    } catch (e) { console.error(e.message); }
    await tg('answerPreCheckoutQuery', ok ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false, error_message: msg });
  } else if (upd.message && upd.message.successful_payment) {
    const sp = upd.message.successful_payment;
    const [uid, itemId] = String(sp.invoice_payload).split(':');
    await fulfill(uid, itemId, sp, upd.message.from);
  }
}

// ---------- Онлайн (в памяти) ----------
const online = new Map();
function onlineList() {
  const now = Date.now();
  for (const [k, x] of online) if (now - x.t > 45000) online.delete(k);
  return [...online.values()].map(x => x.name);
}

// ---------- HTTP ----------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', ...CORS });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 100000) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (req.method === 'GET' && req.url === '/api/stats') {
      const r = await fetch(SUPABASE_URL + '/rest/v1/players?select=id&limit=1', { headers: { ...sbHeaders(), Prefer: 'count=exact' } });
      const total = Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
      const l = onlineList();
      return send(res, 200, { players: total, online: l.length, names: l.slice(0, 8) });
    }
    if (req.method === 'GET') return send(res, 200, { ok: true, service: 'shadow-brawl-api' });

    const body = await readBody(req);

    if (req.url === '/webhook') {
      if (req.headers['x-telegram-bot-api-secret-token'] !== WEBHOOK_SECRET) return send(res, 403, { error: 'forbidden' });
      await handleUpdate(body);
      return send(res, 200, { ok: true });
    }

    const user = verify(body.initData);
    if (!user) return send(res, 401, { error: 'Откройте игру через Telegram' });

    if (req.url === '/api/ping') {
      online.set(user.id, { name: user.first_name || 'Игрок', t: Date.now() });
      const l = onlineList();
      return send(res, 200, { online: l.length, names: l.slice(0, 8) });
    }

    if (req.url === '/api/unlock') {
      const id = Number(body.mapId), cost = MAP_COST[id];
      if (cost == null) return send(res, 400, { error: 'Нет такой карты' });
      const pl = await getPlayer(user), maps = pl.maps || [0, 1];
      if (maps.includes(id)) return send(res, 200, view(pl));
      if (pl.gems < cost) return send(res, 402, { error: 'Не хватает кристаллов' });
      return send(res, 200, view(await updatePlayer(user.id, { gems: pl.gems - cost, maps: [...maps, id] })));
    }

    if (req.url === '/api/profile') {
      return send(res, 200, view(await getPlayer(user)));
    }

    if (req.url === '/api/invoice') {
      const item = ITEMS[body.itemId];
      if (!item) return send(res, 400, { error: 'Нет такого товара' });
      const pl = await getPlayer(user);
      if (item.owned(pl)) return send(res, 409, { error: 'Уже куплено' });
      const url = await tg('createInvoiceLink', {
        title: item.title, description: item.desc, payload: `${user.id}:${body.itemId}`,
        currency: 'XTR', prices: [{ label: item.title, amount: TEST_PRICE ? 1 : item.price }]
      });
      return send(res, 200, { invoiceUrl: url });
    }

    if (req.url === '/api/reward') {
      const pl = await getPlayer(user);
      const last = pl.last_reward ? new Date(pl.last_reward).getTime() : 0;
      if (Date.now() - last < 20000) return send(res, 200, view(pl)); // не чаще раза в 20 секунд
      const add = Math.min(100, Math.max(0, Math.floor(Number(body.gems) || 0)));
      const xpAdd = Math.min(150, Math.max(0, Math.floor(Number(body.xp) || 0)));
      const xp1 = (pl.xp || 0) + xpAdd, l0 = lvl(pl.xp || 0), l1 = lvl(xp1);
      let bonus = 0; for (let l = l0 + 1; l <= l1; l++) bonus += 20 + 5 * l;
      const upd = await updatePlayer(user.id, { gems: pl.gems + add + bonus, xp: xp1, last_reward: new Date().toISOString() });
      return send(res, 200, { ...view(upd), l0, l1, bonus });
    }

    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    send(res, 500, { error: 'Ошибка сервера' });
  }
});

try {
  require('./rooms').attach(server, { auth: async m => {
    const user = verify(m.initData); if (!user) return null;
    const pl = await getPlayer(user), maps = pl.maps || [0, 1];
    const map = Number(m.map);
    return { uid: user.id, id: 'u' + user.id, name: String(user.first_name || 'Игрок').slice(0, 14),
      skin: Math.max(0, Math.min(19, Math.floor(Number(m.skin)) || 0)), map: maps.includes(map) ? map : 0,
      boost: !!pl.boost, speed: (pl.owned || []).includes(102), armor: (pl.owned || []).includes(101) };
  } });
} catch (e) { console.error('WebSocket не запущен:', e.message); }

server.listen(PORT, () => {
  console.log('Сервер запущен на порту', PORT);
  const okFormat = /^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(BOT_TOKEN);
  console.log('ПРОВЕРКА BOT_TOKEN: длина ' + BOT_TOKEN.length + ', формат ' + (okFormat ? 'похож на токен' : 'НЕ ПОХОЖ на токен (должно быть: цифры:буквы)'));
  if (BOT_TOKEN) tg('getMe', {}).then(me => console.log('Telegram принял токен, бот: @' + me.username))
    .catch(e => console.error('Telegram НЕ принял токен:', e.message));
  if (PUBLIC_URL && BOT_TOKEN) {
    tg('setWebhook', { url: PUBLIC_URL + '/webhook', secret_token: WEBHOOK_SECRET, allowed_updates: ['message', 'pre_checkout_query'] })
      .then(() => console.log('Webhook установлен:', PUBLIC_URL + '/webhook'))
      .catch(e => console.error('Webhook не установлен:', e.message));
  }
});
