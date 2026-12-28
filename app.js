import { PAR, HCP, suggestGiven, strokesOn, duelStatus, statusText, nextHole, totals, fmtPoints } from './golf.js';
import { DEMO, call, load, cached, overlay, flush, queueHole, pending } from './api.js';

const app = document.getElementById('app');
const EVERY = 4000;
let state = cached();
let view = { name: 'board' };
let offline = false;
let pin = null;
try { pin = sessionStorage.getItem('ryder-pin'); } catch {}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const long = s => s.length > 9 ? 'long' : '';
const plural = n => `${n} ${n === 1 ? 'golpe' : 'golpes'}`;
const icon = d => `<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const LEFT = icon('M15 5l-7 7 7 7'), RIGHT = icon('M9 5l7 7-7 7'), UP = icon('M5 15l7-7 7 7'), DOWN = icon('M5 9l7 7 7-7');
const side = up => up > 0 ? 'red' : up < 0 ? 'blue' : '';
const matchById = id => state?.matches.find(m => m.id === id);
const matchName = m => 'Partido ' + (state.matches.indexOf(m) + 1);

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- Pantallas ---------- */

function notice() {
  const n = pending();
  if (DEMO) return '<div class="warn">Modo prueba: solo se guarda en este móvil</div>';
  if (n && offline) return `<div class="warn">Sin cobertura. ${n === 1 ? 'Queda 1 resultado' : `Quedan ${n} resultados`} por enviar</div>`;
  return offline ? '<div class="warn">Sin cobertura. El marcador puede no estar al día</div>' : '';
}

function board() {
  if (!state) return `<p class="name">Ryder La Dehesa</p><p class="empty">${offline ? 'No hay conexión. Se volverá a intentar solo.' : 'Cargando el marcador…'}</p>`;
  const t = totals(state.matches);
  const list = state.matches.map(m => {
    const st = m.duels.map(duelStatus);
    const where = st.every(s => s.over) ? 'Terminado' : st.some(s => s.played) ? 'Hoyo ' + nextHole(m) : 'Sin empezar';
    return `<button class="match" data-act="open" data-id="${esc(m.id)}">
      <span class="match-head"><span>${matchName(m)}</span><small>${where}</small></span>
      ${m.duels.map((d, i) => { const w = side(st[i].up); return `<span class="duel">
        <span class="${w === 'red' ? 'red' : ''} ${long(d.red)}">${esc(d.red)}</span>
        <span class="${w && 't-' + w}">${statusText(st[i])}</span>
        <span class="${w === 'blue' ? 'blue' : ''} ${long(d.blue)}">${esc(d.blue)}</span></span>`; }).join('')}
    </button>`;
  }).join('');
  return `${notice()}<h1 class="name">Ryder La Dehesa</h1>
    <div class="score"><div class="red">Rojos<b>${fmtPoints(t.red)}</b></div><div class="blue">Azules<b>${fmtPoints(t.blue)}</b></div></div>
    ${t.playing ? `<div class="now">Si acabara ahora: ${fmtPoints(t.nowRed)} a ${fmtPoints(t.nowBlue)}</div>` : ''}
    ${state.matches.length ? `<div class="list">${list}</div>` : '<p class="empty">Todavía no hay partidos. Los crea el administrador.</p>'}
    <div class="foot"><button class="link" data-act="admin">Administrador</button></div>`;
}

function setHole(m, hole) {
  view = { name: 'hole', id: m.id, hole, draft: {} };
}
const strokes = (d, hole) => view.draft[d.id] ?? d.scores[hole] ?? [PAR[hole - 1], PAR[hole - 1]];

function hole() {
  const m = matchById(view.id);
  if (!m) { view = { name: 'board' }; return board(); }
  const h = view.hole;
  const saved = m.duels.some(d => d.scores[h]);
  const player = (d, k) => {
    const name = k ? d.blue : d.red, gets = strokesOn(k ? -d.given : d.given, h);
    const b = (by, txt, label) => `<button class="sq" data-act="stroke" data-key="${esc(d.id)}${k}${by}" data-duel="${esc(d.id)}" data-side="${k}" data-by="${by}" aria-label="${label} ${esc(name)}">${txt}</button>`;
    return `<div class="player ${k ? 'blue' : 'red'}"><div><strong class="${long(name)}">${esc(name)}</strong>${gets ? `<span>Recibe ${plural(gets)}</span>` : ''}</div>
      ${b(-1, '−', 'Quitar un golpe a')}<output aria-label="Golpes de ${esc(name)}">${strokes(d, h)[k]}</output>${b(1, '+', 'Sumar un golpe a')}</div>`;
  };
  const line = d => {
    const s = duelStatus(d), w = s.up > 0 ? d.red : d.blue;
    const text = !s.played ? 'Por empezar' : s.up === 0 ? (s.over ? 'Empate' : 'Van iguales') : s.over ? `Gana ${w}, ${statusText(s)}` : `${w}, ${statusText(s)}`;
    return `<div class="status ${side(s.up) && 't-' + side(s.up)}">${esc(text)}</div>`;
  };
  return `${notice()}<div class="bar"><button class="back" data-act="home">${LEFT}Marcador</button><span>${matchName(m)}</span></div>
    <div class="hole"><button class="sq" data-act="go" data-key="prev" data-hole="${(h + 16) % 18 + 1}" aria-label="Hoyo anterior">${LEFT}</button>
      <div><h1>Hoyo ${h}</h1><p>Par ${PAR[h - 1]} · Hándicap ${HCP[h - 1]}</p></div>
      <button class="sq" data-act="go" data-key="next" data-hole="${h % 18 + 1}" aria-label="Hoyo siguiente">${RIGHT}</button></div>
    <div class="cards">${m.duels.map(d => `<section class="card">${player(d, 0)}${player(d, 1)}${line(d)}</section>`).join('')}</div>
    <button class="main" data-act="saveHole" data-key="save">${saved ? 'Corregir' : 'Guardar'} hoyo ${h}</button>
    <nav class="strip" aria-label="Hoyos">${PAR.map((_, i) => `<button data-act="go" data-key="h${i + 1}" data-hole="${i + 1}" class="${m.duels.some(d => d.scores[i + 1]) ? 'done' : ''}" ${i + 1 === h ? 'aria-current="true"' : ''} aria-label="Hoyo ${i + 1}">${i + 1}</button>`).join('')}</nav>`;
}

function pinScreen() {
  const first = state && !state.has_pin;
  return `<div class="bar"><button class="back" data-act="home">${LEFT}Marcador</button></div>
    <div class="head"><h1>${first ? 'Crea tu PIN' : 'Tu PIN'}</h1><p>${first ? 'Seis cifras. Con él solo tú podrás crear y cambiar partidos. Apúntalo, porque la app no lo puede recuperar.' : 'Es solo para quien organiza. Para apuntar golpes no hace falta.'}</p></div>
    <form data-form="pin"><div style="padding:0 12px"><input class="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}" required aria-label="PIN de seis cifras"></div>
    <p class="err" role="alert">${esc(view.error ?? '')}</p>
    <button class="main">${first ? 'Crear PIN' : 'Entrar'}</button></form>`;
}

function admin() {
  return `${notice()}<div class="bar"><button class="back" data-act="home">${LEFT}Marcador</button></div>
    <div class="head"><h1>Partidos</h1><p>Toca un partido para cambiarlo.</p></div>
    <div class="list" style="padding-top:0">${state.matches.map(m => `<button class="row" data-act="edit" data-id="${esc(m.id)}"><span>${matchName(m)}${m.duels.map(d => `<small>${esc(d.red)} contra ${esc(d.blue)}</small>`).join('')}</span>${RIGHT}</button>`).join('')}
    <button class="row ghost" data-act="edit" style="justify-content:center">Añadir partido</button></div>
    <button class="main" data-act="share">Compartir el enlace</button>
    ${state.matches.some(m => m.duels.some(d => Object.keys(d.scores).length)) ? '<div class="foot"><button class="link danger" data-act="clear">Borrar todos los resultados</button></div>' : ''}`;
}

function openForm(m) {
  const blank = () => ({ red: '', blue: '', red_hcp: '', blue_hcp: '', given: 0, auto: true });
  const duels = m ? m.duels.map(d => ({ ...d, auto: false })) : [blank()];
  while (duels.length < 2) duels.push(blank());
  view = { name: 'form', id: m?.id ?? null, points: m?.points ?? 1, duels, error: '' };
}
const num = v => { const s = String(v).trim().replace(',', '.'); return /^-?\d+(\.\d)?$/.test(s) ? Number(s) : null; };

function giveText(d) {
  const n = Math.abs(d.given), blue = d.given < 0;
  return n ? `<div class="${blue ? 't-blue' : 't-red'}">${esc((blue ? d.blue : d.red) || (blue ? 'El azul' : 'El rojo'))} recibe ${plural(n)}</div>` : '<div>Nadie recibe golpes</div>';
}

function form() {
  const m = view.id && matchById(view.id);
  const pair = (d, i, k) => `<div class="pair ${k}">
    <input name="${k}${i}" data-duel="${i}" data-field="${k}" value="${esc(d[k])}" maxlength="24" autocomplete="off" autocapitalize="words" aria-label="Jugador ${k === 'red' ? 'rojo' : 'azul'}, duelo ${i + 1}" placeholder="Nombre">
    <input class="num" name="${k}_hcp${i}" data-duel="${i}" data-field="${k}_hcp" value="${esc(String(d[k + '_hcp']).replace('.', ','))}" inputmode="decimal" autocomplete="off" aria-label="Hándicap del ${k === 'red' ? 'rojo' : 'azul'}, duelo ${i + 1}" placeholder="0"></div>`;
  return `<div class="bar"><button class="back" data-act="toAdmin">${LEFT}Partidos</button></div>
    <div class="head"><h1>${m ? matchName(m) : 'Partido nuevo'}</h1><p>Los golpes salen solos: la mitad de la diferencia, hacia arriba. Con las flechas los cambias.</p></div>
    <form data-form="match" novalidate><div class="cols"><span>Jugador</span><span>Hándicap</span></div>
    <div class="cards">${view.duels.map((d, i) => `<section class="card">${pair(d, i, 'red')}${pair(d, i, 'blue')}
      <div class="give"><button type="button" class="sq t-red" data-act="give" data-key="g${i}1" data-duel="${i}" data-by="1" aria-label="Un golpe más para el rojo">${UP}</button><div data-give="${i}">${giveText(d)}</div><button type="button" class="sq t-blue" data-act="give" data-key="g${i}-1" data-duel="${i}" data-by="-1" aria-label="Un golpe más para el azul">${DOWN}</button></div></section>`).join('')}</div>
    <div class="points"><span>Puntos por duelo</span><button type="button" class="sq" data-act="pts" data-key="p-" data-by="-1" aria-label="Menos puntos">−</button><output>${view.points}</output><button type="button" class="sq" data-act="pts" data-key="p+" data-by="1" aria-label="Más puntos">+</button></div>
    <p class="err" role="alert">${esc(view.error)}</p>
    <button class="main" ${view.busy ? 'disabled' : ''}>Guardar partido</button></form>
    ${m ? '<div class="foot"><button class="link danger" data-act="remove">Eliminar partido</button></div>' : ''}`;
}

const SCREENS = { board, hole, pin: pinScreen, admin, form };
let last = '';
function render(top) {
  const html = SCREENS[view.name]();
  if (html !== last) {
    const key = document.activeElement?.dataset?.key;
    app.innerHTML = last = html;
    if (key) app.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  if (top) window.scrollTo(0, 0);
}

/* ---------- Navegación: el botón atrás del móvil también funciona ---------- */

function go(set) {
  if (typeof set === 'function') set(); else view = set;
  if (view.name !== 'board' && !history.state?.in) history.pushState({ in: true }, '');
  render(true);
}
const home = () => history.state?.in ? history.back() : go({ name: 'board' });
addEventListener('popstate', () => { view = { name: 'board' }; render(true); });
const toPin = error => { pin = null; try { sessionStorage.removeItem('ryder-pin'); } catch {} view = { name: 'pin', error }; };

/* ---------- Acciones ---------- */

const ACT = {
  home,
  open: b => { const m = matchById(b.id); if (m) go(() => setHole(m, nextHole(m))); },
  go: b => go(() => setHole(matchById(view.id), +b.hole)),
  stroke(b) {
    const d = matchById(view.id).duels.find(x => x.id === b.duel);
    const v = [...strokes(d, view.hole)];
    v[+b.side] = Math.max(1, Math.min(20, v[+b.side] + +b.by));
    view.draft[d.id] = v; render();
  },
  saveHole() {
    const m = matchById(view.id), h = view.hole;
    const fixing = m.duels.some(d => d.scores[h]);
    // Un duelo ya cerrado no necesita más hoyos, salvo que se esté corrigiendo.
    for (const d of m.duels) if (d.scores[h] || view.draft[d.id] || !duelStatus(d).over) queueHole(d.id, h, ...strokes(d, h));
    state = overlay(state);
    const now = matchById(view.id);
    toast(`Hoyo ${h} ${fixing ? 'corregido' : 'guardado'}`);
    if (now.duels.every(d => duelStatus(d).over)) home();
    else go(() => setHole(now, fixing ? nextHole(now) : h % 18 + 1));
    sync();
  },
  admin: () => go({ name: pin && state?.has_pin ? 'admin' : 'pin' }),
  toAdmin: () => go({ name: 'admin' }),
  edit: b => go(() => openForm(b.id ? matchById(b.id) : null)),
  give(b) { const d = view.duels[+b.duel]; d.auto = false; d.given = Math.max(-54, Math.min(54, d.given + +b.by)); render(); },
  pts(b) { view.points = Math.max(1, Math.min(20, view.points + +b.by)); render(); },
  async remove() {
    if (!confirm('¿Eliminar este partido y sus resultados? No se puede deshacer.')) return;
    await change('ryder_delete_match', { p_id: view.id }, 'Partido eliminado');
  },
  async clear() {
    if (!confirm('¿Borrar los resultados de todos los partidos? Los partidos se quedan. No se puede deshacer.')) return;
    await change('ryder_clear_scores', {}, 'Resultados borrados');
  },
  async share() {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: 'Ryder La Dehesa', text: 'Marcador de la Ryder. Toca tu partido para apuntar:', url });
      else { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }
    } catch (e) { if (e.name !== 'AbortError') prompt('Copia el enlace:', url); }
  },
};

async function change(fn, args, done) {
  try {
    const r = await call(fn, { p_pin: pin, ...args });
    if (r.ok) { await sync(true); toast(done); go({ name: 'admin' }); return ''; }
    if (r.error === 'pin') { toPin('Vuelve a escribir el PIN.'); render(true); return ''; }
    toast('No se ha podido guardar'); return 'Ese partido ya no existe. Vuelve a la lista.';
  } catch { toast('No hay conexión. Inténtalo otra vez'); return 'No se ha guardado: no hay conexión.'; }
}

app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) ACT[b.dataset.act](b.dataset);
});

app.addEventListener('input', e => {
  const { duel, field } = e.target.dataset;
  if (!field) return;
  const d = view.duels[+duel];
  d[field] = e.target.value;
  if (field.endsWith('_hcp')) {
    const r = num(d.red_hcp), b = num(d.blue_hcp);
    if (r !== null && b !== null) d.given = suggestGiven(r, b);
  }
  app.querySelector(`[data-give="${duel}"]`).innerHTML = giveText(d);
});

app.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.dataset.form === 'pin') {
    const p = e.target.pin.value;
    if (!/^\d{6}$/.test(p)) { view.error = 'Tienen que ser seis cifras.'; return render(); }
    try {
      const first = state && !state.has_pin;
      const r = await call(first ? 'ryder_set_pin' : 'ryder_check_pin', { p_pin: p });
      if (!r.ok) { view.error = first ? 'Ya hay un PIN creado. Escríbelo.' : 'Ese PIN no es. Tras diez fallos hay que esperar un minuto.'; await sync(true); return render(); }
      pin = p; try { sessionStorage.setItem('ryder-pin', p); } catch {}
      await sync(true); go({ name: 'admin' });
    } catch { view.error = 'No hay conexión. Inténtalo otra vez.'; render(); }
    return;
  }
  // Partido
  const duels = [];
  view.error = '';
  for (const [i, d] of view.duels.entries()) {
    const red = d.red.trim(), blue = d.blue.trim();
    if (i === 1 && !red && !blue) continue;
    const r = num(d.red_hcp), b = num(d.blue_hcp);
    if (!red || !blue) view.error = `Falta un nombre en el duelo ${i + 1}.`;
    else if (r === null || b === null || r < -10 || b < -10 || r > 60 || b > 60) view.error = `Revisa los hándicaps de ${red} y ${blue}.`;
    if (view.error) return render();
    duels.push({ red, blue, red_hcp: r, blue_hcp: b, given: d.given });
  }
  const form = view;
  form.busy = true; render();
  const err = await change('ryder_save_match', { p_match: { id: form.id, points: form.points, duels } }, 'Partido guardado');
  form.busy = false;
  if (err) { form.error = err; render(); }
});

/* ---------- Directo ---------- */

let running = null;
async function sync(fresh) {
  if (running) { await running; if (!fresh) return; }
  running = (async () => {
    try { await flush(); state = await load(); offline = false; }
    catch { offline = true; state = overlay(state); }
  })();
  await running; running = null;
  // Mientras se escribe en un formulario no se toca la pantalla.
  if (!['form', 'pin'].includes(view.name)) render();
}
setInterval(() => { if (!document.hidden) sync(); }, EVERY);
addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

history.replaceState(null, '');
render();
sync();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
