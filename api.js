import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const DEMO = !SUPABASE_URL;

const read = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

async function remote(fn, args = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store', signal: ctl.signal,
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}

// Modo prueba: mismas funciones, guardadas en este móvil.
async function local(fn, a = {}) {
  const db = read('ryder-demo', { pin: null, matches: [] });
  const save = () => write('ryder-demo', db);
  const ok = () => db.pin !== null && a.p_pin === db.pin;
  switch (fn) {
    case 'ryder_state': return { has_pin: db.pin !== null, matches: db.matches };
    case 'ryder_set_pin': if (db.pin !== null) return { ok: false }; db.pin = a.p_pin; save(); return { ok: true };
    case 'ryder_check_pin': return { ok: ok() };
    case 'ryder_save_hole': {
      const d = db.matches.flatMap(m => m.duels).find(x => x.id === a.p_duel);
      if (!d) return { ok: false, error: 'gone' };
      d.scores[a.p_hole] = [a.p_red, a.p_blue]; save(); return { ok: true };
    }
    case 'ryder_save_match': {
      if (!ok()) return { ok: false, error: 'pin' };
      const m = a.p_match, old = db.matches.find(x => x.id === m.id);
      const duels = m.duels.map((d, i) => ({ ...d, id: old?.duels[i]?.id ?? 'd' + Date.now() + i, scores: old?.duels[i]?.scores ?? {} }));
      if (old) Object.assign(old, { points: m.points, duels });
      else db.matches.push({ id: 'm' + Date.now(), pos: db.matches.length + 1, points: m.points, duels });
      save(); return { ok: true };
    }
    case 'ryder_delete_match': if (!ok()) return { ok: false, error: 'pin' }; db.matches = db.matches.filter(m => m.id !== a.p_id); save(); return { ok: true };
    case 'ryder_clear_scores': if (!ok()) return { ok: false, error: 'pin' }; db.matches.forEach(m => m.duels.forEach(d => { d.scores = {}; })); save(); return { ok: true };
  }
}
export const call = DEMO ? local : remote;

// Hoyos apuntados sin cobertura: se guardan aquí y se envían al recuperarla.
const outbox = read('ryder-outbox', {});
export const pending = () => Object.keys(outbox).length;

export function queueHole(duel, hole, red, blue) {
  outbox[`${duel}|${hole}`] = [red, blue];
  write('ryder-outbox', outbox);
}

let sending = null;
export function flush() {
  return (sending ??= (async () => {
    for (const k of Object.keys(outbox)) {
      const v = outbox[k];
      const [p_duel, h] = k.split('|');
      try { await call('ryder_save_hole', { p_duel, p_hole: +h, p_red: v[0], p_blue: v[1] }); }
      catch (e) { if (!(e.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status))) throw e; }
      if (outbox[k] === v) { delete outbox[k]; write('ryder-outbox', outbox); }
    }
  })().finally(() => { sending = null; }));
}

export const cached = () => overlay(read('ryder-state', null));
export async function load() {
  const s = await call('ryder_state');
  write('ryder-state', s);
  return overlay(s);
}

// Lo que aún no se ha enviado se ve ya en este móvil.
export function overlay(s) {
  if (!s) return s;
  s = structuredClone(s);
  const duels = new Map(s.matches.flatMap(m => m.duels).map(d => [d.id, d]));
  for (const [k, v] of Object.entries(outbox)) {
    const [id, h] = k.split('|');
    const d = duels.get(id);
    if (d) d.scores[h] = v;
  }
  return s;
}
