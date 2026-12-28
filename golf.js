// Reglas del juego. Sin nada de pantalla, para poder probarlas aparte.

// Tarjeta de La Dehesa (Villanueva de la Cañada).
export const PAR = [4, 5, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 3, 4];
export const HCP = [1, 7, 17, 13, 16, 12, 15, 2, 10, 6, 14, 3, 11, 9, 8, 18, 5, 4];

// Mitad de la diferencia de hándicap, redondeada hacia arriba.
// Positivo: los recibe el rojo. Negativo: los recibe el azul.
export function suggestGiven(redHcp, blueHcp) {
  const n = Math.ceil(Math.abs(redHcp - blueHcp) / 2);
  return redHcp >= blueHcp ? n : -n;
}

// Golpes que recibe en un hoyo (1 a 18) quien tiene `total` golpes de ventaja.
export function strokesOn(total, hole) {
  if (total <= 0) return 0;
  return Math.floor(total / 18) + (HCP[hole - 1] <= total % 18 ? 1 : 0);
}

// 1 gana el rojo, -1 gana el azul, 0 empate.
export function holeWinner(duel, hole, [red, blue]) {
  const r = red - strokesOn(duel.given, hole);
  const b = blue - strokesOn(-duel.given, hole);
  return Math.sign(b - r);
}

// up > 0: gana el rojo. left: hoyos que quedaban al cerrarse. over: terminado.
export function duelStatus(duel) {
  let up = 0, played = 0;
  for (let h = 1; h <= 18; h++) {
    const s = duel.scores[h];
    if (!s) continue;
    played++;
    up += holeWinner(duel, h, s);
    const left = 18 - played;
    if (left === 0 || Math.abs(up) > left) return { up, played, left, over: true };
  }
  return { up, played, left: 18 - played, over: false };
}

export function statusText({ up, played, left, over }) {
  const n = Math.abs(up);
  if (!played) return 'Por jugar';
  if (over) return n === 0 ? 'Empate' : left ? `${n} y ${left}` : `${n} arriba`;
  return n === 0 ? 'Iguales' : `${n} arriba`;
}

// Hoyo que toca: el siguiente al último apuntado (vale aunque salgan por el 10).
export function nextHole(match) {
  const done = h => match.duels.some(d => d.scores[h]);
  let last = 0;
  for (let h = 1; h <= 18; h++) if (done(h) && !done((h % 18) + 1)) last = h;
  if (!last) return done(1) ? 18 : 1;
  return (last % 18) + 1;
}

// Puntos cerrados y puntos si todo acabara como va ahora.
export function totals(matches) {
  const t = { red: 0, blue: 0, nowRed: 0, nowBlue: 0, playing: 0 };
  for (const m of matches) for (const d of m.duels) {
    const s = duelStatus(d);
    if (!s.played) continue;
    const r = s.up > 0 ? m.points : s.up === 0 ? m.points / 2 : 0;
    t.nowRed += r; t.nowBlue += m.points - r;
    if (s.over) { t.red += r; t.blue += m.points - r; } else t.playing++;
  }
  return t;
}

export function fmtPoints(n) {
  const w = Math.floor(n);
  return n === w ? String(w) : (w || '') + '½';
}
