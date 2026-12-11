// Private direct messages (1-to-1). Only the two people in a conversation can read it.
import { $, esc } from './util.js';
import { supa, A, onAuth } from './supa.js';
import { avatar, nameOf, ago } from './observations.js';
import { badges, reportBtn } from './certs.js';
import { openSignIn } from './account.js';
import { friendBtn, onFriends } from './friends.js';

let MSGS = [], BLOCKS = [], active = false, other = null, pendingPost = null, loaded = false;
const me = () => (A.session ? A.session.user.id : null);
const otherOf = (m) => (m.sender_id === me() ? m.recipient_id : m.sender_id);
const profOf = (m, id) => (m.sender_id === id ? m.sender : m.recipient);
const blocked = (id) => BLOCKS.includes(id);

async function load() {
  const uid = me(); if (!supa || !uid) { MSGS = []; BLOCKS = []; badge(); render(); return; }
  const [m, b] = await Promise.all([
    supa.from('messages').select('*, sender:profiles!messages_sender_id_fkey(name, photo_path), recipient:profiles!messages_recipient_id_fkey(name, photo_path)').or(`sender_id.eq.${uid},recipient_id.eq.${uid}`).order('created_at', { ascending: false }).limit(500),
    supa.from('blocks').select('blocked_id'),
  ]);
  if (m.error) { console.error(m.error); if (active) $('mmain').innerHTML = '<p class="err">Couldn\'t load your messages right now.</p>'; return; }
  MSGS = m.data || []; BLOCKS = (b.data || []).map((x) => x.blocked_id); loaded = true;
  badge(); render();
}

export const unreadCount = () => MSGS.filter((m) => m.recipient_id === me() && !m.read_at && !blocked(m.sender_id)).length;
function badge() {
  const n = A.session ? unreadCount() : 0;
  $('msgN').textContent = n ? String(n) : ''; $('msgN').hidden = !n;
  document.dispatchEvent(new Event('avy-badges'));
}

function threads() {
  const map = new Map();
  for (const m of MSGS) { const o = otherOf(m); if (blocked(o)) continue; if (!map.has(o)) map.set(o, { id: o, last: m, prof: profOf(m, o), unread: 0 }); if (m.recipient_id === me() && !m.read_at) map.get(o).unread++; }
  return [...map.values()];
}

async function render() {
  if (!active) return;
  const uid = me();
  if (!uid) { $('mlist').innerHTML = ''; $('mmain').innerHTML = '<div class="card"><h2 style="margin:0 0 6px">Messages</h2><p class="mute">Sign in to message other members privately.</p><button class="go" type="button" data-signin>Sign in</button></div>'; return; }
  if (!loaded) { $('mmain').innerHTML = '<p class="mute">Loading messages…</p>'; return; }
  const ts = threads();
  let prof = null;
  if (other && !ts.some((t) => t.id === other)) { const { data } = await supa.from('profiles').select('id, name, photo_path').eq('id', other).maybeSingle(); prof = data; }
  $('mlist').innerHTML = (other && prof ? [{ id: other, prof, last: null, unread: 0 }] : []).concat(ts).map((t) => `<a href="#m-${esc(t.id)}" aria-current="${t.id === other}">${avatar(t.prof, 40, t.id)}<span><b>${esc(nameOf(t.prof))}</b><small>${t.last ? `${t.last.sender_id === uid ? 'You: ' : ''}${esc(t.last.body.slice(0, 60))}` : 'New conversation'}</small></span>${t.unread ? `<i class="mdot" aria-label="${t.unread} unread">${t.unread}</i>` : t.last ? `<small class="mt">${esc(ago(new Date(t.last.created_at).getTime()))}</small>` : ''}</a>`).join('')
    || '<p class="small mute" style="margin:8px 4px">No conversations yet. Tap <b>Message</b> on a partner post or someone\'s profile to start one.</p>';
  $('mwrap').classList.toggle('thread', !!other);
  if (!other) { $('mmain').innerHTML = '<div class="card mempty"><h2 style="margin:0 0 6px">Messages</h2><p class="mute" style="margin:0">Private conversations with other members. Only the two of you can read them, so it\'s a safe place to swap phone numbers or trip details instead of posting them publicly.</p></div>'; return; }
  if (other === uid) { $('mmain').innerHTML = '<p class="mute">You can\'t message yourself.</p>'; return; }
  const t = ts.find((x) => x.id === other), p = t ? t.prof : prof;
  if (!p && !t) { $('mmain').innerHTML = '<p class="mute">This person doesn\'t exist.</p>'; return; }
  const list = MSGS.filter((m) => otherOf(m) === other).slice().reverse();
  const keep = $('mtext') ? $('mtext').value : '';
  $('mmain').innerHTML = `<div class="card mthread"><div class="mhead"><a href="#messages" class="mback" aria-label="Back to conversations">‹</a><a class="who" href="#p-${esc(other)}">${avatar(p, 36, other)}<span><b>${esc(nameOf(p))}</b></span></a> ${badges(other)}<span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">${friendBtn(other, true)}<button class="ghost" type="button" id="mblock" style="min-height:36px;padding:4px 12px">Block</button></span></div>
    <div class="mbody" id="mbody">${list.length ? list.map((m) => `<div class="mb${m.sender_id === uid ? ' mine' : ''}">${m.post_id ? '<div class="mbre">About a partner post</div>' : ''}<div class="mbt">${esc(m.body)}</div><div class="mbm">${esc(new Date(m.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${m.sender_id === uid ? ` · <button type="button" class="linkbtn" data-mdel="${esc(m.id)}">Delete</button>` : reportBtn('message', m.id, m.body, m.sender_id)}</div></div>`).join('') : '<p class="small mute" style="text-align:center;margin:20px 0">Say hi. Only the two of you can see this conversation.</p>'}</div>
    ${pendingPost ? `<div class="mctx small">About: <b>${esc(pendingPost.label)}</b> <button type="button" class="linkbtn" id="mctxx">Remove</button></div>` : ''}
    <form id="mform" class="mform"><textarea id="mtext" maxlength="2000" rows="2" placeholder="Write a message…" aria-label="Write a message"></textarea><button class="go">Send</button></form>
    <p class="small mute" style="margin:8px 0 0">Meet new partners somewhere public first, and never share more than you're comfortable with.</p></div>`;
  $('mtext').value = keep;
  const body = $('mbody'); body.scrollTop = body.scrollHeight;
  $('mform').addEventListener('submit', async (e) => {
    e.preventDefault(); const text = $('mtext').value.trim(); if (!text) return;
    const btn = $('mform').querySelector('.go'); btn.disabled = true;
    const { error } = await supa.from('messages').insert({ recipient_id: other, body: text, post_id: pendingPost ? pendingPost.id : null });
    btn.disabled = false;
    if (error) { console.error(error); alertIn('Couldn\'t send. They may not be accepting messages.'); return; }
    $('mtext').value = ''; pendingPost = null; load();
  });
  $('mtext').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); $('mform').requestSubmit(); } });
  if ($('mctxx')) $('mctxx').addEventListener('click', () => { pendingPost = null; render(); });
  $('mblock').addEventListener('click', async () => {
    const b = $('mblock'); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to block'; return; }
    await supa.from('blocks').insert({ blocked_id: other }); other = null; location.hash = 'messages'; load();
  });
  document.querySelectorAll('[data-mdel]').forEach((b) => b.addEventListener('click', async () => { await supa.from('messages').delete().eq('id', b.dataset.mdel); load(); }));
  const unread = list.filter((m) => m.recipient_id === uid && !m.read_at).map((m) => m.id);
  if (unread.length) { await supa.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread); MSGS.forEach((m) => { if (unread.includes(m.id)) m.read_at = new Date().toISOString(); }); badge(); }
}
function alertIn(t) { const f = $('mform'); if (!f) return; let s = f.querySelector('.err'); if (!s) { s = document.createElement('div'); s.className = 'err small'; f.after(s); } s.textContent = t; }

// Start (or continue) a conversation, optionally about a partner post.
export function messageUser(uid, post) {
  if (!A.session) { openSignIn(); return; }
  pendingPost = post || null; location.hash = 'm-' + uid;
}
export function showMessages(on, h) {
  active = on;
  if (on) { other = h && h.startsWith('m-') ? h.slice(2) : null; render(); load(); }
}
export function initMessages() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dm]'); if (!b) return; e.preventDefault();
    messageUser(b.dataset.dm, b.dataset.post ? { id: b.dataset.post, label: b.dataset.label || 'partner post' } : null);
  });
  onAuth(() => { loaded = false; load(); });
  onFriends(() => { if (active && other) render(); });
  if (supa) supa.channel('dm').on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => load()).subscribe();
  setInterval(() => { if (A.session && document.visibilityState === 'visible') load(); }, 60000);
}
