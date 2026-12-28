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
  const all = read('ryder-demo2', {});
  const save = () => write('ryder-demo2', all);
  if (fn === 'ryder_create') {
    const code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    all[code] = { code, name: a.p_name.trim(), pin: a.p_pin, matches: [] }; save();
    return { ok: true, code };
  }
  if (fn === 'ryder_save_hole') {
    const d = Object.values(all).flatMap(r => r.matches).flatMap(m => m.duels).find(x => x.id === a.p_duel);
    if (!d) return { ok: false, error: 'gone' };
    d.scores[a.p_hole] = [a.p_red, a.p_blue]; save(); return { ok: true };
  }
  const db = all[a.p_code];
  if (fn === 'ryder_state') return db ? { code: db.code, name: db.name, matches: db.matches } : null;
  if (!db || a.p_pin !== db.pin) return { ok: false, error: 'pin' };
  if (fn === 'ryder_save_match') {
    const m = a.p_match, old = db.matches.find(x => x.id === m.id);
    const duels = m.duels.map((d, i) => ({ ...d, id: old?.duels[i]?.id ?? 'd' + Date.now() + i, scores: old?.duels[i]?.scores ?? {} }));
    if (old) Object.assign(old, { points: m.points, duels });
    else db.matches.push({ id: 'm' + Date.now(), points: m.points, duels });
  }
  if (fn === 'ryder_delete_match') db.matches = db.matches.filter(m => m.id !== a.p_id);
  if (fn === 'ryder_clear_scores') db.matches.forEach(m => m.duels.forEach(d => { d.scores = {}; }));
  save();
  return { ok: true };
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

export const cached = code => overlay(read('ryder-state-' + code, null));
export async function load(code) {
  const s = await call('ryder_state', { p_code: code });
  if (s) write('ryder-state-' + code, s);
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

// Las Ryders abiertas en este móvil, la última primero.
export const recent = () => read('ryder-recent', []);
export function remember({ code, name }) {
  write('ryder-recent', [{ code, name }, ...recent().filter(r => r.code !== code)].slice(0, 5));
}
