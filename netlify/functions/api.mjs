// Cockstar Games API: email-code accounts + the CTA community board (reddit-style threads, comments, votes).
// Runs as one Netlify Function on /api/*. Storage: Netlify Blobs (see ../lib/store.mjs).
import crypto from 'node:crypto';
import { getDB } from '../lib/store.mjs';
import { mailReady, sendCode } from '../lib/mail.mjs';

export const config = { path: '/api/*' };

const CODE_TTL = 15 * 60e3, SESSION_TTL = 365 * 24 * 3600e3, SESSION_RENEW = 30 * 24 * 3600e3, MAX_TRIES = 5, RESEND_GAP = 45e3;
const USER_RE = /^[A-Za-z0-9_]{3,20}$/, EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const RESERVED = new Set(['admin', 'administrator', 'mod', 'moderator', 'cockstar', 'cockstargames', 'support', 'staff', 'system', 'root', 'null', 'undefined', 'deleted', 'luclanka', 'madaclank', 'tommy']);
// The one word usernames can't contain (any spelling: case, look-alike digits, underscores, repeated letters).
const unleet = (u) => String(u).toLowerCase().replace(/[1!|l]/g, 'i').replace(/[9]/g, 'g').replace(/[3]/g, 'e').replace(/[4@]/g, 'a').replace(/[0]/g, 'o').replace(/[^a-z]/g, '');
const BANNED_RE = /n+i+gg/;
const bannedName = (u) => BANNED_RE.test(unleet(u).replace(/(.)\1+/g, '$1$1'));
const FLAIRS = ['Discussion', 'Bug', 'Idea', 'Screenshot', 'Luclanka', 'Help', 'Meme'];

// ---------------------------------------------------------------- helpers
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const bad = (msg, status = 400) => json(status, { error: msg });
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Date.now();
const newId = () => now().toString(36) + crypto.randomBytes(4).toString('hex');
const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
let SECRET = null;
async function secret(db) {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (SECRET) return SECRET;
  await db.setNew('meta/secret', { v: crypto.randomBytes(32).toString('hex') });
  SECRET = (await db.get('meta/secret')).v; return SECRET;
}
// Passwords: scrypt with a per-user salt. Stored as 'scrypt$N$salt$hash'.
const PW_MIN = 8, PW_MAX = 200;
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
async function hashPw(pw) { const salt = crypto.randomBytes(16); return `scrypt$16384$${salt.toString('base64')}$${(await scrypt(pw, salt)).toString('base64')}`; }
async function checkPw(pw, stored) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 4 || parts[0] !== 'scrypt') { await scrypt(pw, 'x'.repeat(16)); return false; }   // same work either way
  const want = Buffer.from(parts[3], 'base64'), got = await scrypt(pw, Buffer.from(parts[2], 'base64'));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
const pwProblem = (pw) => typeof pw !== 'string' || pw.length < PW_MIN ? `Passwords need at least ${PW_MIN} characters.` : pw.length > PW_MAX ? 'That password is too long.' : null;
const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest('hex');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
async function body(req) {
  const t = await req.text(); if (t.length > 24000) throw new Error('too big');
  let b; try { b = t ? JSON.parse(t) : {}; } catch { throw new Error('bad json'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error('bad json');
  return b;
}
function ipOf(req, context) { return (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'; }
// Race-proof counter: every allowed hit claims slot N under the window's prefix with an atomic create-if-new write,
// so parallel requests can never share a slot. Returns true when all `max` slots are taken.
async function claimSlot(db, prefix, max) {
  for (let i = (await db.list(prefix)).length; i < max; i++) if (await db.setNew(`${prefix}/${i}`, 1)) return true;
  return false;
}
async function limited(db, key, max, windowMs) { return !(await claimSlot(db, `rl/${sha(key).slice(0, 40)}/${Math.floor(now() / windowMs)}`, max)); }
async function authUser(db, req) {
  const h = req.headers.get('authorization') || ''; const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!tok || tok.length > 100) return null;
  const sk = 'sessions/' + sha(tok), s = await db.get(sk); if (!s || s.exp < now()) return null;
  const u = await db.get('users/' + s.user); if (!u) return null;
  // Sliding sessions: anyone who keeps playing stays signed in.
  if (s.exp - now() < SESSION_TTL - SESSION_RENEW) { s.exp = now() + SESSION_TTL; await db.set(sk, s); }
  return { ...u, key: s.user, sess: s };
}
const pubUser = (u) => ({ username: u.username, kills: u.kills || 0, canSkipCurrent: !!(u.sess && u.sess.via === 'code' && now() - u.sess.created < 15 * 60e3), hasPassword: !!u.pw, updates: !!u.updates, created: u.created, email: u.email.replace(/^(.)(.*)(@.*)$/, (m, a, b, c) => a + '*'.repeat(Math.min(6, b.length)) + c) });
const hot = (score, created) => { const s = Math.sign(score) * Math.log10(Math.max(1, Math.abs(score))); return s + (created - 1767225600000) / 45000e3; };

// ---------------------------------------------------------------- auth
async function authStart(db, req, context) {
  const b = await body(req); const mode = b.mode === 'login' ? 'login' : 'signup';
  const email = clean(b.email, 254).toLowerCase(); if (!EMAIL_RE.test(email)) return bad('Enter a valid email address.');
  const ip = ipOf(req, context);
  if (await limited(db, 'start-ip:' + ip, 20, 3600e3)) return bad('Too many attempts from this network. Try again in an hour.', 429);
  const eh = sha(email), owner = await db.get('emails/' + eh);
  let username = null, updates = false;
  if (mode === 'signup') {
    username = clean(b.username, 20);
    if (!USER_RE.test(username)) return bad('Usernames are 3 to 20 letters, numbers or underscores.');
    if (RESERVED.has(username.toLowerCase())) return bad('That username is reserved. Pick another.');
    if (bannedName(username)) return bad("That username isn't allowed. Pick another.");
    if (owner) return bad('That email already has an account. Log in instead.', 409);
    const taken = await db.get('users/' + username.toLowerCase()); if (taken) return bad('That username is taken.', 409);
    updates = b.updates === true;
    const pp = pwProblem(b.password); if (pp) return bad(pp);
  } else if (!owner) return bad('No account with that email yet. Sign up instead.', 404);
  const prev = await db.get('codes/' + eh);
  if (prev && now() - prev.sentAt < RESEND_GAP) return bad(`Wait ${Math.ceil((RESEND_GAP - (now() - prev.sentAt)) / 1000)}s before asking for another code.`, 429);
  if (await limited(db, 'start-email-ip:' + eh + ':' + ip, 6, 3600e3)) return bad('Too many codes for this email. Try again in an hour.', 429);
  if (await limited(db, 'start-email-day:' + eh, 20, 86400e3)) return bad('Too many codes for this email today. Try again tomorrow.', 429);
  const pw = mode === 'signup' ? await hashPw(b.password) : null;
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const sec = await secret(db), t = now();
  const live = (prev && Array.isArray(prev.codes) ? prev.codes : []).filter((c) => c.exp > t).slice(-2);
  const entry = { hash: hmac(sec, eh + ':' + code), exp: t + CODE_TTL, id: crypto.randomBytes(6).toString('hex') };
  await db.set('codes/' + eh, { codes: [...live, entry], mode, username, updates, pw, sentAt: t });
  const ok = await sendCode(email, username || (owner && owner.user), code);
  if (!ok) { await db.set('codes/' + eh, { codes: live, mode, username, updates, pw: prev ? prev.pw : null, sentAt: prev ? prev.sentAt : 0 }); return bad("We couldn't send the email. Try again in a minute.", 502); }
  return json(200, { ok: true, mode, ...(process.env.CTA_DEV === '1' && !process.env.RESEND_API_KEY ? { devCode: code } : {}) });
}
async function authVerify(db, req, context) {
  const b = await body(req); const email = clean(b.email, 254).toLowerCase(), code = clean(b.code, 12).replace(/\D/g, '');
  if (!EMAIL_RE.test(email) || code.length !== 6) return bad('Enter the 6-digit code from the email.');
  if (await limited(db, 'verify-ip:' + ipOf(req, context), 40, 3600e3)) return bad('Too many attempts. Try again later.', 429);
  const eh = sha(email), rec = await db.get('codes/' + eh), t = now();
  const live = rec && Array.isArray(rec.codes) ? rec.codes.filter((c) => c.exp > t) : [];
  if (!live.length) return bad('That code expired. Ask for a new one.', 410);
  if (await limited(db, 'verify-email-day:' + eh, 15, 86400e3)) return bad('Too many attempts for this email today. Try again tomorrow.', 429);
  // Claim one of MAX_TRIES attempt slots for the newest code BEFORE comparing; parallel guesses can't share a slot.
  const newest = live[live.length - 1];
  if (!(await claimSlot(db, `codetry/${eh}/${newest.id}`, MAX_TRIES))) { await db.del('codes/' + eh); return bad('Too many wrong codes. Ask for a new one.', 429); }
  const sec = await secret(db), want = hmac(sec, eh + ':' + code);
  if (!live.some((c) => safeEq(c.hash, want))) return bad('Wrong code. Check the newest email and try again.', 401);
  await db.del('codes/' + eh);
  let ukey;
  if (rec.mode === 'signup') {
    ukey = rec.username.toLowerCase();
    const user = { username: rec.username, email, updates: !!rec.updates, created: now(), ...(rec.pw ? { pw: rec.pw } : {}) };
    if (!(await db.setNew('users/' + ukey, user))) return bad('Someone just took that username. Sign up again with another.', 409);
    if (!(await db.setNew('emails/' + eh, { user: ukey }))) { await db.del('users/' + ukey); return bad('That email already has an account. Log in instead.', 409); }
  } else {
    const owner = await db.get('emails/' + eh); if (!owner) return bad('No account with that email.', 404); ukey = owner.user;
  }
  return await newSession(db, ukey, 'code');
}
async function newSession(db, ukey, via) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.set('sessions/' + sha(token), { user: ukey, exp: now() + SESSION_TTL, created: now(), via });
  const u = await db.get('users/' + ukey);
  return json(200, { token, user: pubUser({ ...u, sess: { via, created: now() } }) });
}
// Log in with email or username + password.
async function authLogin(db, req, context) {
  const b = await body(req); const id = clean(b.id, 254).toLowerCase(), pw = typeof b.password === 'string' ? b.password : '';
  if (!id || !pw || pw.length > PW_MAX) return bad('Enter your email or username and your password.');
  const ip = ipOf(req, context);
  if (await limited(db, 'login-ip:' + ip, 30, 3600e3)) return bad('Too many sign-in attempts from this network. Try again in an hour.', 429);
  let ukey = null;
  if (id.includes('@')) { const o = await db.get('emails/' + sha(id)); ukey = o && o.user; } else if (USER_RE.test(id)) ukey = id;
  const u = ukey ? await db.get('users/' + ukey) : null;
  if (u && await limited(db, 'login-user:' + ukey, 10, 3600e3)) return bad('Too many wrong passwords for this account. Use an email code, or try again in an hour.', 429);
  if (u && !u.pw) { await scrypt(pw, 'x'.repeat(16)); return bad('This account has no password yet. Use "Email me a code" and you can set one after.', 409); }
  if (!(await checkPw(pw, u && u.pw)) || !u) return bad('Wrong email/username or password.', 401);
  return await newSession(db, ukey, 'password');
}
async function setPassword(db, req, u) {
  if (!u) return bad('Not signed in.', 401);
  if (await limited(db, 'setpw:' + u.key, 10, 3600e3)) return bad('Too many changes. Try again later.', 429);
  const b = await body(req); const pp = pwProblem(b.password); if (pp) return bad(pp);
  const rec = await db.get('users/' + u.key);
  // Changing an existing password needs the current one, except just after an email-code sign-in (the "forgot password" path).
  const freshCode = u.sess && u.sess.via === 'code' && now() - u.sess.created < 15 * 60e3;
  if (rec.pw && !freshCode) {
    if (typeof b.current !== 'string' || !b.current) return bad('Enter your current password.');
    if (!(await checkPw(b.current, rec.pw))) return bad("Your current password isn't right.", 401);
  }
  rec.pw = await hashPw(b.password); await db.set('users/' + u.key, rec);
  return json(200, { user: pubUser(rec) });
}

// ---------------------------------------------------------------- leaderboard (kills)
// The game sends kills in small batches; the server caps each batch so one bad client can't run away with the board.
const LB_KEY = 'board/kills', LB_SIZE = 100, KILLS_MAX = 60, KILLS_GAP = 15e3;
let lbCache = { t: 0, data: null };
async function postStats(db, req, u) {
  if (!u) return bad('Sign in to save kills.', 401);
  if (await limited(db, 'stats:' + u.key, 1, KILLS_GAP)) return bad('Slow down.', 429);
  const b = await body(req); const k = Math.max(0, Math.min(KILLS_MAX, Math.floor(Number(b.kills) || 0)));
  if (!k) return json(200, { kills: u.kills || 0 });
  const rec = await db.get('users/' + u.key); rec.kills = (rec.kills || 0) + k; await db.set('users/' + u.key, rec);
  const board = (await db.get(LB_KEY)) || { top: [] };
  const top = board.top.filter((e) => e.key !== u.key); top.push({ key: u.key, u: rec.username, k: rec.kills });
  top.sort((a, c) => c.k - a.k); board.top = top.filter((e) => !bannedName(e.u)).slice(0, LB_SIZE); board.t = now(); await db.set(LB_KEY, board);
  lbCache.data = null;
  return json(200, { kills: rec.kills });
}
async function leaderboard(db) {
  if (!lbCache.data || now() - lbCache.t > 10e3) { const b = (await db.get(LB_KEY)) || { top: [] }; lbCache = { t: now(), data: b.top.filter((e) => !bannedName(e.u)).slice(0, 25).map((e, i) => ({ rank: i + 1, u: e.u, k: e.k })) }; }
  return json(200, { top: lbCache.data });
}

// ---------------------------------------------------------------- board
async function myVotes(db, u) { return u ? (await db.get('myvotes/' + u.key)) || {} : {}; }
let listCache = { t: 0, all: null };
async function listThreads(db, req, u) {
  const sort = new URL(req.url).searchParams.get('sort') || 'hot';
  let all;
  if (listCache.all && now() - listCache.t < 5000) all = listCache.all.slice();
  else {
    const keys = (await db.list('threads')).filter((k) => k.split('/').length === 2);
    all = (await Promise.all(keys.map((k) => db.get(k)))).filter((t) => t && !t.deleted);
    listCache = { t: now(), all: all.slice() };
  }
  if (sort === 'new') all.sort((a, b) => b.created - a.created);
  else if (sort === 'top') all.sort((a, b) => b.score - a.score || b.created - a.created);
  else all.sort((a, b) => hot(b.score, b.created) - hot(a.score, a.created));
  const mv = await myVotes(db, u);
  return json(200, { threads: all.slice(0, 100).map((t) => ({ ...t, body: t.body.slice(0, 400), my: mv['t_' + t.id] || 0 })), me: u ? pubUser(u) : null });
}
async function createThread(db, req, u) {
  if (!u) return bad('Sign in to post.', 401);
  if (await limited(db, 'post:' + u.key, 1, 60e3)) return bad('Slow down: one new thread a minute.', 429);
  const b = await body(req);
  const title = clean(b.title, 140), text = clean(b.body, 10000), flair = FLAIRS.includes(b.flair) ? b.flair : 'Discussion';
  if (title.length < 3) return bad('Give your thread a title (3+ characters).');
  const t = { id: newId(), title, body: text, flair, author: u.username, authorKey: u.key, created: now(), score: 1, comments: 0 };
  await db.set('threads/' + t.id, t); await db.set(`up/t_${t.id}/${u.key}`, 1); listCache.all = null;
  const mv = await myVotes(db, u); mv['t_' + t.id] = 1; await db.set('myvotes/' + u.key, mv);
  return json(201, { thread: { ...t, my: 1 } });
}
async function getThread(db, id, u) {
  const t = await db.get('threads/' + id); if (!t || t.deleted) return bad('Thread not found.', 404);
  const keys = await db.list('comments/' + id);
  const cs = (await Promise.all(keys.map((k) => db.get(k)))).filter(Boolean).sort((a, b) => a.created - b.created);
  const mv = await myVotes(db, u);
  return json(200, { thread: { ...t, my: mv['t_' + t.id] || 0 }, comments: cs.map((c) => ({ ...c, my: mv[`c_${id}_${c.id}`] || 0, ...(c.deleted ? { body: '', author: '[deleted]', authorKey: undefined } : {}) })), me: u ? pubUser(u) : null });
}
async function deleteThread(db, id, u) {
  if (!u) return bad('Sign in first.', 401);
  const t = await db.get('threads/' + id); if (!t || t.deleted) return bad('Thread not found.', 404);
  if (t.authorKey !== u.key) return bad("You can only delete your own threads.", 403);
  t.deleted = true; t.body = ''; await db.set('threads/' + id, t); listCache.all = null; return json(200, { ok: true });
}
async function recount(db, tid) {
  const t = await db.get('threads/' + tid); if (!t) return;
  const keys = await db.list('comments/' + tid); t.comments = keys.length; await db.set('threads/' + tid, t); listCache.all = null;
}
async function addComment(db, req, tid, u) {
  if (!u) return bad('Sign in to comment.', 401);
  if (await limited(db, 'comment:' + u.key, 6, 60e3)) return bad('Slow down a little.', 429);
  const t = await db.get('threads/' + tid); if (!t || t.deleted) return bad('Thread not found.', 404);
  const b = await body(req); const text = clean(b.body, 5000); if (!text) return bad('Write something first.');
  let parent = null, depth = 0;
  if (b.parent) { if (typeof b.parent !== 'string' || !/^[a-z0-9]{8,30}$/.test(b.parent)) return bad('Bad parent.'); const p = await db.get(`comments/${tid}/${b.parent}`); if (!p) return bad('That comment is gone.', 404); parent = p.id; depth = Math.min(8, (p.depth || 0) + 1); }
  const c = { id: newId(), parent, depth, body: text, author: u.username, authorKey: u.key, created: now(), score: 1 };
  await db.set(`comments/${tid}/${c.id}`, c); await db.set(`up/c_${tid}_${c.id}/${u.key}`, 1);
  const mv = await myVotes(db, u); mv[`c_${tid}_${c.id}`] = 1; await db.set('myvotes/' + u.key, mv);
  await recount(db, tid);
  return json(201, { comment: { ...c, my: 1 } });
}
async function deleteComment(db, tid, cid, u) {
  if (!u) return bad('Sign in first.', 401);
  const k = `comments/${tid}/${cid}`, c = await db.get(k); if (!c || c.deleted) return bad('Comment not found.', 404);
  if (c.authorKey !== u.key) return bad('You can only delete your own comments.', 403);
  c.deleted = true; c.body = ''; await db.set(k, c); return json(200, { ok: true });
}
async function vote(db, req, u) {
  if (!u) return bad('Sign in to vote.', 401);
  if (await limited(db, 'vote:' + u.key, 60, 60e3)) return bad('Easy on the arrows.', 429);
  const b = await body(req); const target = clean(b.target, 80), v = [1, -1, 0].includes(b.v) ? b.v : 0;
  let key;
  if (/^t_[a-z0-9]{8,30}$/.test(target)) key = 'threads/' + target.slice(2);
  else { const m = /^c_([a-z0-9]{8,30})_([a-z0-9]{8,30})$/.exec(target); if (!m) return bad('Bad vote target.'); key = `comments/${m[1]}/${m[2]}`; }
  const item = await db.get(key); if (!item || item.deleted) return bad('Not found.', 404);
  await db.del(`up/${target}/${u.key}`); await db.del(`down/${target}/${u.key}`);
  if (v === 1) await db.set(`up/${target}/${u.key}`, 1); else if (v === -1) await db.set(`down/${target}/${u.key}`, 1);
  const [up, down] = await Promise.all([db.list('up/' + target), db.list('down/' + target)]);
  item.score = up.length - down.length; await db.set(key, item); listCache.all = null;
  const mv = await myVotes(db, u); if (v) mv[target] = v; else delete mv[target]; await db.set('myvotes/' + u.key, mv);
  return json(200, { score: item.score, my: v });
}

// ---------------------------------------------------------------- router
export default async (req, context) => {
  const url = new URL(req.url), p = url.pathname.replace(/\/+$/, ''), m = req.method;
  try {
    if (p === '/api/config') return json(200, { accounts: mailReady(), flairs: FLAIRS });
    if (m !== 'GET' && m !== 'HEAD') {
      const origin = req.headers.get('origin');
      if (origin && new URL(origin).host !== url.host) return bad('Cross-site request blocked.', 403);
    }
    const db = await getDB();
    if (p === '/api/leaderboard' && m === 'GET') return await leaderboard(db);
    if (p === '/api/auth/start' && m === 'POST') return await authStart(db, req, context);
    if (p === '/api/auth/verify' && m === 'POST') return await authVerify(db, req, context);
    if (p === '/api/auth/login' && m === 'POST') return await authLogin(db, req, context);
    const u = await authUser(db, req);
    if (p === '/api/me' && m === 'GET') return u ? json(200, { user: pubUser(u) }) : bad('Not signed in.', 401);
    if (p === '/api/me' && m === 'PATCH') { if (!u) return bad('Not signed in.', 401); const b = await body(req); const rec = await db.get('users/' + u.key); rec.updates = b.updates === true; await db.set('users/' + u.key, rec); return json(200, { user: pubUser({ ...rec }) }); }
    if (p === '/api/auth/password' && m === 'POST') return await setPassword(db, req, u);
    if (p === '/api/auth/logout' && m === 'POST') { const tok = (req.headers.get('authorization') || '').slice(7).trim(); if (tok) await db.del('sessions/' + sha(tok)); return json(200, { ok: true }); }
    if (p === '/api/stats' && m === 'POST') return await postStats(db, req, u);
    if (p === '/api/threads' && m === 'GET') return await listThreads(db, req, u);
    if (p === '/api/threads' && m === 'POST') return await createThread(db, req, u);
    if (p === '/api/vote' && m === 'POST') return await vote(db, req, u);
    let r = /^\/api\/threads\/([a-z0-9]{8,30})$/.exec(p);
    if (r && m === 'GET') return await getThread(db, r[1], u);
    if (r && m === 'DELETE') return await deleteThread(db, r[1], u);
    r = /^\/api\/threads\/([a-z0-9]{8,30})\/comments$/.exec(p);
    if (r && m === 'POST') return await addComment(db, req, r[1], u);
    r = /^\/api\/threads\/([a-z0-9]{8,30})\/comments\/([a-z0-9]{8,30})$/.exec(p);
    if (r && m === 'DELETE') return await deleteComment(db, r[1], r[2], u);
    return bad('Not found.', 404);
  } catch (e) {
    if (e && (e.message === 'too big' || e.message === 'bad json')) return bad('Bad request.');
    console.error(e); return bad('Server error. Try again.', 500);
  }
};
