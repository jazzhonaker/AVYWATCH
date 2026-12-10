// Small SVG drawing helpers shared by the forecast and learn pages.
import { esc, ASPECTS, ELEV } from './util.js';

export function pt(r, a, c = 110) { const t = (a * Math.PI) / 180; return [(c + r * Math.sin(t)).toFixed(1), (c - r * Math.cos(t)).toFixed(1)]; }
export function sector(R0, R1, a0, a1, c) {
  const [x1, y1] = pt(R1, a0, c), [x2, y2] = pt(R1, a1, c), [x3, y3] = pt(R0, a1, c), [x4, y4] = pt(R0, a0, c);
  return `M${x1},${y1}A${R1},${R1} 0 0 1 ${x2},${y2}L${x3},${y3}A${R0},${R0} 0 0 0 ${x4},${y4}Z`;
}
// Danger rose: center ring = above treeline, middle = near, outer = below.
export function rose(p) {
  const R = [14, 40, 64, 88]; let s = '';
  ASPECTS.forEach((asp, i) => {
    const a0 = i * 45 - 22.5;
    for (let e = 0; e < 3; e++) { const on = p.cells.has(`${asp}|${e}`); s += `<path d="${sector(R[e], R[e + 1], a0, a0 + 45, 110)}" fill="${on ? 'var(--on)' : 'var(--off)'}" stroke="var(--card)" stroke-width="1.5"/>`; }
    const [lx, ly] = pt(100, i * 45); s += `<text x="${lx}" y="${+ly + 4}" text-anchor="middle" font-size="11" font-family="Barlow" fill="var(--mute)">${asp}</text>`;
  });
  const where = p.asp.length ? `${p.asp.join(', ')} aspects, ${p.el.map((e) => ELEV[e].toLowerCase()).join(' and ')}` : 'location not given';
  return `<svg viewBox="0 0 220 220" role="img" aria-label="${esc(p.name)} location: ${esc(where)}">${s}</svg>`;
}
export const scale = (labels, on) => `<div class="scale">${labels.map((_, i) => `<i class="${on(i) ? 'on' : ''}"></i>`).join('')}</div><div class="slabel"><span>${labels[0]}</span><span>${labels[labels.length - 1]}</span></div>`;

// Soft layered mountains used as page-header art.
export function sceneArt() {
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const ridge = (base, amp, n, peaky) => { let d = `M0,150 L0,${base}`; const pts = []; for (let i = 0; i <= n; i++) { const x = (i * 1200) / n, y = base - amp * (0.3 + 0.7 * Math.pow(rnd(), peaky)); pts.push([x, y]); d += ` L${x.toFixed(0)},${y.toFixed(1)}`; } return { d: d + ' L1200,150Z', pts }; };
  const far = ridge(95, 60, 14, 1.6), mid = ridge(120, 42, 22, 1.2), near = ridge(142, 24, 40, 1);
  const caps = far.pts.filter((p, i) => i && i < far.pts.length - 1 && p[1] < far.pts[i - 1][1] && p[1] < far.pts[i + 1][1]).map((p) => `<path d="M${p[0] - 14},${p[1] + 12} L${p[0]},${p[1]} L${p[0] + 14},${p[1] + 12} L${p[0] + 6},${p[1] + 9} L${p[0]},${p[1] + 13} L${p[0] - 6},${p[1] + 9}Z" fill="var(--card)" opacity=".9"/>`).join('');
  const art = `<path d="${far.d}" fill="var(--m1)"/>${caps}<path d="${mid.d}" fill="var(--m2)"/><path d="${near.d}" fill="var(--m3)" opacity=".55"/>`;
  document.querySelectorAll('svg.sc').forEach((sv) => { sv.innerHTML = art; });
}
