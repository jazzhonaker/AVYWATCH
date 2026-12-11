// Friends: find people, send/accept requests, see your friends. Friend lists are private to you.
import { $, esc } from './util.js';
import { supa, A, onAuth } from './supa.js';
import { avatar, nameOf } from './observations.js';
import { badges } from './certs.js';
import { openSignIn } from './account.js';

let FR = [], active = false, q = '', results = [], searching = 0;
const listeners = new Set();
export const onFriends = (fn) => listeners.add(fn);
const me = () => (A.session ? A.session.user.id : null);
const SEL = '*, requester:profiles!friendships_requester_id_fkey(id, name, photo_path), addressee:profiles!friendships_addressee_id_fkey(id, name, photo_path)';

async function load() {
  if (!supa || !me()) { FR = []; done(); return; }
  const { data, error } = await supa.from('friendships').select(SEL);
  if (error) { console.error(error); return; }
  FR = data || []; done();
}
function done() { const n = requestCount(); $('frN').textContent = n || ''; $('frN').hidden = !n; document.dispatchEvent(new Event('avy-badges')); listeners.forEach((f) => f()); render(); }

export const requestCount = () => FR.filter((f) => f.addressee_id === me() && f.status === 'pending').length;
const rel = (uid) => FR.find((f) => f.requester_id === uid || f.addressee_id === uid);
export function friendState(uid) {
  const f = rel(uid); if (!f) return 'none';
  if (f.status === 'accepted') return 'friends';
  return f.requester_id === me() ? 'sent' : 'received';
}
// A button for profiles, message threads and search results.
export function friendBtn(uid, small) {
  if (!uid || uid === me()) return '';
  const st = A.session ? friendState(uid) : 'none', sz = small ? ' style="min-height:36px;padding:4px 12px"' : '';
  if (st === 'friends') return `<button class="ghost" type="button" data-funf="${esc(uid)}"${sz}>Friends ✓</button>`;
  if (st === 'sent') return `<button class="ghost" type="button" data-fcan="${esc(uid)}"${sz}>Request sent</button>`;
  if (st === 'received') return `<button class="go" type="button" data-facc="${esc(uid)}"${sz}>Accept friend request</button>`;
  return `<button class="ghost" type="button" data-fadd="${esc(uid)}"${sz}>Add friend</button>`;
}
const other = (f) => (f.requester_id === me() ? f.addressee : f.requester);
const otherId = (f) => (f.requester_id === me() ? f.addressee_id : f.requester_id);
const row = (p, id, actions) => `<div class="frow">${avatar(p, 44, id)}<a class="who" href="#p-${esc(id)}"><b>${esc(nameOf(p))}</b></a> ${badges(id)}<span class="fact">${actions}</span></div>`;

function render() {
  if (!active) return;
  const el = $('fmain');
  if (!me()) { el.innerHTML = '<div class="card"><h2 style="margin:0 0 6px">Friends</h2><p class="mute">Sign in to add friends and message them.</p><button class="go" type="button" data-signin>Sign in</button></div>'; return; }
  const inc = FR.filter((f) => f.addressee_id === me() && f.status === 'pending');
  const out = FR.filter((f) => f.requester_id === me() && f.status === 'pending');
  const fr = FR.filter((f) => f.status === 'accepted').sort((a, b) => nameOf(other(a)).localeCompare(nameOf(other(b))));
  const keep = $('fq') ? $('fq').value : q, focused = document.activeElement && document.activeElement.id === 'fq';
  el.innerHTML = `<div class="fgrid">
    <div class="card"><h3 style="margin:0 0 10px">Find people</h3><input id="fq" type="search" placeholder="Search by name" aria-label="Search people by name" autocomplete="off">
      <div id="fres" style="margin-top:8px">${q.length >= 2 ? (searching ? '<p class="small mute">Searching…</p>' : results.length ? results.map((p) => row(p, p.id, `${friendBtn(p.id, true)}<button class="ghost" type="button" data-dm="${esc(p.id)}" style="min-height:36px;padding:4px 12px">Message</button>`)).join('') : '<p class="small mute">No one found with that name.</p>') : '<p class="small mute">Type at least 2 letters. You can also add friends from someone\'s profile.</p>'}</div></div>
    ${inc.length ? `<div class="card"><h3 style="margin:0 0 10px">Friend requests (${inc.length})</h3>${inc.map((f) => row(f.requester, f.requester_id, `<button class="go" type="button" data-facc="${esc(f.requester_id)}" style="min-height:36px;padding:4px 12px">Accept</button><button class="ghost" type="button" data-fdec="${esc(f.requester_id)}" style="min-height:36px;padding:4px 12px">Decline</button>`)).join('')}</div>` : ''}
    <div class="card"><h3 style="margin:0 0 10px">Your friends (${fr.length})</h3>${fr.length ? fr.map((f) => row(other(f), otherId(f), `<button class="go" type="button" data-dm="${esc(otherId(f))}" style="min-height:36px;padding:4px 12px">Message</button><button class="ghost" type="button" data-funf="${esc(otherId(f))}" style="min-height:36px;padding:4px 12px">Remove</button>`)).join('') : '<p class="small mute" style="margin:0">No friends yet. Search above, or tap Add friend on someone\'s profile.</p>'}</div>
    ${out.length ? `<div class="card"><h3 style="margin:0 0 10px">Sent requests</h3>${out.map((f) => row(f.addressee, f.addressee_id, `<button class="ghost" type="button" data-fcan="${esc(f.addressee_id)}" style="min-height:36px;padding:4px 12px">Cancel</button>`)).join('')}</div>` : ''}
    <p class="small mute" style="margin:0">Only you can see your friends list.</p></div>`;
  $('fq').value = keep; if (focused) { $('fq').focus(); $('fq').setSelectionRange(keep.length, keep.length); }
  let t; $('fq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => search($('fq').value.trim()), 300); });
}

async function search(text) {
  q = text; if (q.length < 2) { results = []; render(); return; }
  const n = ++searching; render();
  const safe = q.replace(/[%_,()]/g, ' ');
  const { data } = await supa.from('profiles').select('id, name, photo_path').ilike('name', `%${safe}%`).neq('id', me()).limit(20);
  if (n !== searching) return; searching = 0; results = data || []; render();
}

async function act(kind, uid) {
  if (!A.session) { openSignIn(); return; }
  const u = me();
  if (kind === 'add') await supa.from('friendships').insert({ requester_id: u, addressee_id: uid });
  if (kind === 'acc') await supa.from('friendships').update({ status: 'accepted', accepted_at: new Date().toISOString() }).eq('requester_id', uid).eq('addressee_id', u);
  if (kind === 'dec' || kind === 'can' || kind === 'unf') await supa.from('friendships').delete().or(`and(requester_id.eq.${u},addressee_id.eq.${uid}),and(requester_id.eq.${uid},addressee_id.eq.${u})`);
  load();
}

export function showFriends(on) { active = on; if (on) { render(); load(); } }
export function initFriends() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fadd],[data-facc],[data-fdec],[data-fcan],[data-funf]'); if (!b) return; e.preventDefault();
    if (b.dataset.funf && !b.dataset.sure && !b.closest('#fmain')) { b.dataset.sure = '1'; b.textContent = 'Tap again to unfriend'; return; }
    const k = Object.keys(b.dataset).find((x) => /^f(add|acc|dec|can|unf)$/.test(x));
    b.disabled = true; act(k.slice(1), b.dataset[k]);
  });
  onAuth(() => load());
  if (supa) supa.channel('friends').on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => load()).subscribe();
}
