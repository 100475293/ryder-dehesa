import { PAR, HCP, suggestGiven, strokesOn, duelStatus, statusText, nextHole, totals, fmtPoints } from './golf.js';
import { DEMO, call, load, cached, overlay, flush, queueHole, pending, recent, remember } from './api.js';

const app = document.getElementById('app');
const EVERY = 4000;
const params = new URLSearchParams(location.search);
const clean = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const code = clean(params.get('r'));
const link = c => `${location.origin}${location.pathname}?r=${c}`;
// Si se abre sin código, vuelve a la última Ryder de este móvil.
const lastCode = recent()[0]?.code;
if (!code && !params.has('inicio') && lastCode) location.replace(link(lastCode));

const session = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch {} },
};
let state = code ? cached(code) : null;
let view = { name: code ? 'board' : 'start' };
let offline = false, missing = false;
let pin = session.get('ryder-pin-' + code);

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const long = s => s.length > 20 ? 'long xlong' : s.length > 9 ? 'long' : '';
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

function start() {
  const list = recent();
  return `${DEMO ? notice() : ''}<div class="head" style="padding-top:28px"><h1>Ryder La Dehesa</h1><p>¿Te han pasado un código? Escríbelo aquí.</p></div>
    <form data-form="join"><div style="padding:0 12px"><input class="pin" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="5" aria-label="Código de la Ryder" placeholder="ABCDE"></div>
    <p class="err" role="alert">${esc(view.error ?? '')}</p><button class="main">Entrar</button></form>
    ${list.length ? `<div class="list" style="padding-top:28px">${list.map(r => `<a class="row" href="${esc(link(r.code))}"><span>${esc(r.name)}<small>Código ${esc(r.code)}</small></span>${RIGHT}</a>`).join('')}</div>` : ''}
    <div class="foot"><button class="link" data-act="create">Crear una Ryder nueva</button></div>`;
}

function create() {
  return `<div class="bar"><button class="back" data-act="home">${LEFT}Volver</button></div>
    <div class="head"><h1>Nueva Ryder</h1></div>
    <form data-form="create" novalidate><div style="padding:0 12px"><label class="lab" for="n">Nombre</label><input id="n" class="box" name="name" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="Ryder de Navidad">
    <label class="lab" for="p">PIN de administrador, seis cifras</label><input id="p" class="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6">
    <p style="padding-top:10px">Con el PIN solo tú creas y cambias los partidos. Apúntalo, porque no se puede recuperar.</p></div>
    <p class="err" role="alert"></p><button class="main">Crear Ryder</button></form>`;
}

function board() {
  if (missing) return `<p class="empty">No existe ninguna Ryder con el código ${esc(code)}.</p><a class="main" href="?inicio">Escribir otro código</a>`;
  if (!state) return `<p class="empty">${offline ? 'No hay conexión. Se volverá a intentar solo.' : 'Cargando el marcador…'}</p>`;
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
  return `${notice()}<h1 class="name">${esc(state.name)}</h1>
    <div class="score"><div class="red">Rojos<b>${fmtPoints(t.red)}</b></div><div class="blue">Azules<b>${fmtPoints(t.blue)}</b></div></div>
    ${t.playing ? `<div class="now">Si acabara ahora: ${fmtPoints(t.nowRed)} a ${fmtPoints(t.nowBlue)}</div>` : ''}
    ${state.matches.length ? `<div class="list">${list}</div>` : '<p class="empty">Todavía no hay partidos. Los crea el administrador.</p>'}
    <div class="foot"><button class="link" data-act="admin">Administrador</button><a class="link" href="?inicio">Cambiar de Ryder</a></div>`;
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
  return `<div class="bar"><button class="back" data-act="home">${LEFT}Marcador</button></div>
    <div class="head"><h1>Tu PIN</h1><p>Es solo para quien organiza. Para apuntar golpes no hace falta.</p></div>
    <form data-form="pin" novalidate><div style="padding:0 12px"><input class="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="PIN de seis cifras"></div>
    <p class="err" role="alert">${esc(view.error ?? '')}</p>
    <button class="main">Entrar</button></form>`;
}

function admin() {
  return `${notice()}<div class="bar"><button class="back" data-act="home">${LEFT}Marcador</button></div>
    <div class="head"><h1>${esc(state.name)}</h1></div>
    <section class="share"><p>Código para entrar</p><b>${esc(state.code)}</b><button class="main" data-act="whatsapp">Enviar por WhatsApp</button><button class="link" data-act="copy">Copiar el enlace</button></section>
    <div class="head" style="padding-top:22px"><h2>Partidos</h2>${state.matches.length ? '<p>Toca un partido para cambiarlo.</p>' : ''}</div>
    <div class="list" style="padding-top:0">${state.matches.map(m => `<button class="row" data-act="edit" data-id="${esc(m.id)}"><span>${matchName(m)}${m.duels.map(d => `<small>${esc(d.red)} contra ${esc(d.blue)}</small>`).join('')}</span>${RIGHT}</button>`).join('')}
    <button class="row ghost" data-act="edit" style="justify-content:center">Añadir partido</button></div>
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
    <input name="${k}${i}" data-duel="${i}" data-field="${k}" value="${esc(d[k])}" maxlength="40" autocomplete="off" autocapitalize="words" aria-label="Jugador ${k === 'red' ? 'rojo' : 'azul'}, duelo ${i + 1}" placeholder="Nombre y apellido">
    <input class="num" name="${k}_hcp${i}" data-duel="${i}" data-field="${k}_hcp" value="${esc(String(d[k + '_hcp']).replace('.', ','))}" inputmode="decimal" autocomplete="off" aria-label="Hándicap del ${k === 'red' ? 'rojo' : 'azul'}, duelo ${i + 1}" placeholder="0"></div>`;
  return `<div class="bar"><button class="back" data-act="toAdmin">${LEFT}Volver</button></div>
    <div class="head"><h1>${m ? matchName(m) : 'Partido nuevo'}</h1><p>Los golpes salen solos: la mitad de la diferencia, hacia arriba. Con las flechas los cambias.</p></div>
    <form data-form="match" novalidate><div class="cols"><span>Jugador</span><span>Hándicap</span></div>
    <div class="cards">${view.duels.map((d, i) => `<section class="card">${pair(d, i, 'red')}${pair(d, i, 'blue')}
      <div class="give"><button type="button" class="sq t-red" data-act="give" data-key="g${i}1" data-duel="${i}" data-by="1" aria-label="Un golpe más para el rojo">${UP}</button><div data-give="${i}">${giveText(d)}</div><button type="button" class="sq t-blue" data-act="give" data-key="g${i}-1" data-duel="${i}" data-by="-1" aria-label="Un golpe más para el azul">${DOWN}</button></div></section>`).join('')}</div>
    <div class="points"><span>Puntos por duelo</span><button type="button" class="sq" data-act="pts" data-key="p-" data-by="-1" aria-label="Menos puntos">−</button><output>${view.points}</output><button type="button" class="sq" data-act="pts" data-key="p+" data-by="1" aria-label="Más puntos">+</button></div>
    <p class="err" role="alert">${esc(view.error)}</p>
    <button class="main" ${view.busy ? 'disabled' : ''}>Guardar partido</button></form>
    ${m ? '<div class="foot"><button class="link danger" data-act="remove">Eliminar partido</button></div>' : ''}`;
}

const SCREENS = { start, create, board, hole, pin: pinScreen, admin, form };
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
  const root = code ? 'board' : 'start';
  if (view.name !== root && !history.state?.in) history.pushState({ in: true }, '');
  render(true);
}
const home = () => history.state?.in ? history.back() : go({ name: code ? 'board' : 'start' });
addEventListener('popstate', () => { view = { name: code ? 'board' : 'start' }; render(true); });
const toPin = error => { pin = null; session.set('ryder-pin-' + code, null); view = { name: 'pin', error }; };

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
  admin: () => go({ name: pin ? 'admin' : 'pin' }),
  create: () => go({ name: 'create' }),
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
  whatsapp() {
    const text = `${state.name}: marcador en directo.\n${link(code)}\n\nÁbrelo, toca tu partido y apunta los golpes. Si te pide un código, es ${code}.`;
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  },
  async copy() {
    try { await navigator.clipboard.writeText(link(code)); toast('Enlace copiado'); } catch { prompt('Copia el enlace:', link(code)); }
  },
};

async function change(fn, args, done) {
  try {
    const r = await call(fn, { p_code: code, p_pin: pin, ...args });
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
  const kind = e.target.dataset.form, f = e.target;
  // El aviso se escribe sin repintar, para no borrar lo que ya se ha escrito.
  const fail = t => { f.querySelector('.err').textContent = t; };
  if (kind === 'join') {
    const c = clean(f.code.value);
    return c.length === 5 ? void (location.href = link(c)) : fail('El código tiene cinco letras o números.');
  }
  if (kind === 'create' || kind === 'pin') {
    const p = f.pin.value, btn = f.querySelector('.main');
    if (kind === 'create' && !f.name.value.trim()) return fail('Ponle un nombre a la Ryder.');
    if (!/^\d{6}$/.test(p)) return fail('El PIN tiene que tener seis cifras.');
    btn.disabled = true;
    try {
      if (kind === 'create') {
        const r = await call('ryder_create', { p_name: f.name.value, p_pin: p });
        if (!r.ok) return fail('No se ha podido crear.');
        session.set('ryder-pin-' + r.code, p); session.set('ryder-new', r.code);
        location.href = link(r.code);
      } else {
        const r = await call('ryder_check_pin', { p_code: code, p_pin: p });
        if (!r.ok) return fail('Ese PIN no es. Tras diez fallos hay que esperar un minuto.');
        pin = p; session.set('ryder-pin-' + code, p);
        go({ name: 'admin' });
      }
    } catch { fail('No hay conexión. Inténtalo otra vez.'); } finally { btn.disabled = false; }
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
    try {
      await flush();
      if (code) {
        const s = await load(code);
        missing = !s; state = s ?? state; offline = false;
        if (s) { remember(s); document.title = s.name; }
      }
    }
    catch { offline = true; state = overlay(state); }
  })();
  await running; running = null;
  // Mientras se escribe en un formulario no se toca la pantalla.
  if (!['form', 'pin', 'start', 'create'].includes(view.name)) render();
}
setInterval(() => { if (!document.hidden) sync(); }, EVERY);
addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

history.replaceState(null, '');
render();
sync(true).then(() => {
  if (code && session.get('ryder-new') === code && state) { session.set('ryder-new', null); go({ name: 'admin' }); }
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
