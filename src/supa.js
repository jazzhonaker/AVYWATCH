// Accounts and data storage (Supabase). The two settings come from Netlify environment variables:
// VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (Supabase → Project Settings → API).
import { createClient } from '@supabase/supabase-js';

// Accept the project address with or without a trailing /rest/v1 (Supabase shows both forms).
const URL_ = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, ''), KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
export const supa = URL_ && KEY ? createClient(URL_, KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } }) : null;

export const A = { session: null, me: null, admin: false };
const subs = new Set();
export const onAuth = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => { try { fn(A); } catch (e) { console.error(e); } });

async function loadMe() {
  if (!A.session) { A.me = null; A.admin = false; return; }
  const uid = A.session.user.id;
  const { data } = await supa.from('profiles').select('*').eq('id', uid).maybeSingle();
  A.me = data || { id: uid, name: '' };
  const { data: adm } = await supa.rpc('is_admin');
  A.admin = !!adm;
}

export async function initAuth() {
  if (!supa) { emit(); return; }
  const { data } = await supa.auth.getSession();
  A.session = data.session;
  // Coming back from a sign-in link: tidy the address and return to where the person was.
  if (new URLSearchParams(location.search).has('code')) {
    let back = '#obs'; try { back = localStorage.getItem('avy-return') || '#obs'; } catch (e) {}
    history.replaceState(null, '', location.pathname + back);
  }
  await loadMe(); emit();
  supa.auth.onAuthStateChange((_e, s) => { A.session = s; setTimeout(async () => { await loadMe(); emit(); }, 0); });
}
export async function refreshMe() { await loadMe(); emit(); }

export async function sendSignInLink(email) {
  try { localStorage.setItem('avy-return', location.hash || '#obs'); } catch (e) {}
  return supa.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + '/' } });
}
export const signOut = () => supa.auth.signOut();
export const photoUrl = (path) => (supa && path ? supa.storage.from('photos').getPublicUrl(path).data.publicUrl : '');

// Shrink an image before upload so photos stay fast on mobile data.
export async function shrink(file, max) {
  try {
    const bm = await createImageBitmap(file), k = Math.min(1, max / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.85));
  } catch (e) { return file; }
}
export async function uploadPhoto(file, max = 1600) {
  const blob = await shrink(file, max), path = `${A.session.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supa.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}
