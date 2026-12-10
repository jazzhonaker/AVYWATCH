export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const L = [
  { n: 0, name: 'No rating', c: '#9aa3a9', t: '#111' },
  { n: 1, name: 'Low', c: '#50B848', t: '#0b1a07' },
  { n: 2, name: 'Moderate', c: '#FFF200', t: '#1a1a00' },
  { n: 3, name: 'Considerable', c: '#F7941E', t: '#1d1000' },
  { n: 4, name: 'High', c: '#ED1C24', t: '#fff' },
  { n: 5, name: 'Extreme', c: '#231F20', t: '#fff' },
];
export const lvl = (n) => L[Math.max(0, Math.min(5, Number.isFinite(+n) ? +n : 0))];
export const ADV = ['Danger is not rated. Check the official forecast for current information.',
  'Generally safe avalanche conditions. Watch for unstable snow on isolated terrain features.',
  'Heightened avalanche conditions on specific terrain features. Evaluate snow and terrain carefully; identify features of concern.',
  'Dangerous avalanche conditions. Careful snowpack evaluation, cautious route-finding and conservative decision-making essential.',
  'Very dangerous avalanche conditions. Travel in avalanche terrain not recommended.',
  'Avoid all avalanche terrain.'];
export const ELEV = ['Above treeline', 'Near treeline', 'Below treeline'];
export const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Allow only simple formatting tags from forecast text; drop everything else.
const OK = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'UL', 'OL', 'LI', 'A', 'H3', 'H4', 'SPAN', 'DIV']);
export function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 1) {
        if (!OK.has(ch.tagName)) { if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED'].includes(ch.tagName)) ch.remove(); else { walk(ch); ch.replaceWith(...ch.childNodes); } continue; }
        for (const a of [...ch.attributes]) { if (!(ch.tagName === 'A' && a.name === 'href' && /^https:\/\//i.test(a.value))) ch.removeAttribute(a.name); }
        if (ch.tagName === 'A') { ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener'); }
        walk(ch);
      } else if (ch.nodeType !== 3) ch.remove();
    }
  };
  const root = doc.body.firstChild; walk(root); return root.innerHTML;
}

export const fmtTime = (t) => (t ? new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
