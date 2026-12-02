// Cockstar Games accounts: username + email, confirmed with a 6-digit code. Shared by play.html and blog.html.
(function () {
  const TOKEN_KEY = 'cta_session', USER_KEY = 'cta_user';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
  const listeners = [];
  const A = {
    token: ls.get(TOKEN_KEY), user: (() => { try { return JSON.parse(ls.get(USER_KEY)); } catch (e) { return null; } })(),
    config: null, // { accounts: bool } or { offline: true } when there is no API (static mirror)
    onChange(fn) { listeners.push(fn); },
    async api(path, { method = 'GET', body } = {}) {
      const headers = {}; if (body !== undefined) headers['content-type'] = 'application/json'; if (A.token) headers.authorization = 'Bearer ' + A.token;
      let res; try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' }); } catch (e) { return { ok: false, status: 0, error: "Can't reach the server. Check your connection." }; }
      let data = {}; try { data = await res.json(); } catch (e) {}
      if (res.status === 401 && A.token && path !== '/api/auth/verify') A.setSession(null, null);
      return { ok: res.ok, status: res.status, ...data, error: res.ok ? null : data.error || `Error ${res.status}` };
    },
    setSession(token, user) { A.token = token; A.user = user; ls.set(TOKEN_KEY, token); ls.set(USER_KEY, user ? JSON.stringify(user) : null); listeners.forEach((f) => f(user)); },
    async loadConfig() {
      if (A.config) return A.config;
      try { const r = await fetch('/api/config', { cache: 'no-store' }); A.config = r.ok ? await r.json() : { offline: true }; } catch (e) { A.config = { offline: true }; }
      return A.config;
    },
    async refresh() { if (!A.token) return null; const r = await A.api('/api/me'); if (r.ok) { A.setSession(A.token, r.user); return r.user; } if (r.status === 401) return null; return A.user; },
    async logout() { if (A.token) await A.api('/api/auth/logout', { method: 'POST' }); A.setSession(null, null); },
    open, close,
  };
  window.CTAAccount = A;

  // ------------------------------------------------------------ modal UI
  const css = `
  .acct-back{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,5,8,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font-family:Inter,Rubik,system-ui,sans-serif;color:#fff;user-select:text;-webkit-user-select:text}
  .acct{width:min(420px,100%);max-height:100%;overflow:auto;background:#151519;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:22px 22px 18px;box-shadow:0 30px 80px rgba(0,0,0,.6)}
  .acct .brand{display:flex;align-items:center;gap:10px;font-weight:900;font-style:italic;font-size:15px;color:#00e6e6}.acct .brand img{width:30px;height:30px;border-radius:7px}
  .acct h2{margin:14px 0 4px;font-size:22px;font-weight:800;letter-spacing:-.3px}.acct p.sub{margin:0 0 14px;color:rgba(255,255,255,.62);font-size:14px;line-height:1.45}
  .acct .tabs{display:flex;gap:6px;background:#0d0d10;border-radius:10px;padding:4px;margin:12px 0 14px}.acct .tabs button{flex:1;padding:9px;border:0;border-radius:7px;background:none;color:rgba(255,255,255,.6);font-weight:700;font-size:14px;font-family:inherit;cursor:pointer}.acct .tabs button.on{background:#262630;color:#fff}
  .acct label.f{display:block;margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:rgba(255,255,255,.55)}
  .acct input[type=text],.acct input[type=email]{display:block;width:100%;margin-top:6px;padding:12px 13px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#0d0d10;color:#fff;font-weight:500;font-size:16px;font-family:inherit;outline:none;text-transform:none;letter-spacing:0}
  .acct input:focus{border-color:#00e6e6}.acct input.code{font-size:28px;letter-spacing:12px;text-align:center;font-weight:800}
  .acct .chk{display:flex;gap:10px;align-items:flex-start;margin:4px 0 12px;font-size:14px;color:rgba(255,255,255,.8);cursor:pointer;line-height:1.4}.acct .chk input{width:18px;height:18px;margin:1px 0 0;accent-color:#00e6e6;flex:none}
  .acct .go{width:100%;padding:13px;border:0;border-radius:10px;background:#00e6e6;color:#04201f;font-weight:800;font-size:15px;font-family:inherit;cursor:pointer}.acct .go:disabled{opacity:.5;cursor:default}
  .acct .err{min-height:18px;margin:8px 0 0;color:#ff6b7d;font-size:13px}.acct .ok{color:#7CFC8A}
  .acct .fine{margin:12px 0 0;color:rgba(255,255,255,.45);font-size:12px;line-height:1.45}.acct .links{display:flex;justify-content:space-between;margin-top:10px;font-size:13px}.acct .links button{background:none;border:0;color:#00e6e6;font-weight:600;font-size:13px;font-family:inherit;cursor:pointer;padding:0}.acct .links button:disabled{color:rgba(255,255,255,.35)}
  .acct .x{float:right;background:none;border:0;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer;line-height:1}
  .acct a.btnlink{display:block;text-align:center;text-decoration:none;margin-top:6px}`;
  let el = null, state = null;
  function h(tag, attrs, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn); else if (k === 'text') e.textContent = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); return e; }
  function close() { if (el) { el.remove(); el = null; } const s = state; state = null; if (s && s.onClose) s.onClose(A.user); }
  function open(opts = {}) {
    if (!document.getElementById('acct-css')) document.head.appendChild(h('style', { id: 'acct-css', text: css }));
    state = { mode: opts.mode || 'signup', step: opts.offline ? 'offline' : 'form', email: '', username: '', updates: false, closable: opts.closable !== false, reason: opts.reason || '', onDone: opts.onDone, onClose: opts.onClose, cooldown: 0 };
    render();
  }
  function render() {
    if (el) el.remove();
    const s = state, card = h('div', { class: 'acct', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acct-title' });
    el = h('div', { class: 'acct-back' }, card);
    if (s.closable) el.addEventListener('pointerdown', (e) => { if (e.target === el) close(); });
    ['pointerdown', 'keydown', 'wheel'].forEach((ev) => el.addEventListener(ev, (e) => e.stopPropagation()));
    card.appendChild(h('div', { class: 'brand' }, s.closable ? h('button', { class: 'x', 'aria-label': 'Close', on: { click: close } }, '×') : null, h('img', { src: 'assets/cockstar-128.png', alt: '' }), 'Cockstar Games'));
    const err = h('div', { class: 'err', role: 'alert' });
    const fail = (m) => { err.classList.remove('ok'); err.textContent = m; };
    if (s.step === 'offline') {
      card.append(h('h2', { id: 'acct-title', text: 'Play at cockstargames.io' }), h('p', { class: 'sub', text: 'Accounts live on the main site. Create yours there to play CTA I.' }), h('a', { class: 'go btnlink', href: 'https://cockstargames.io/play.html', text: 'Go to cockstargames.io' }));
    } else if (s.step === 'form') {
      const signup = s.mode === 'signup';
      card.append(h('h2', { id: 'acct-title', text: signup ? 'Create your account' : 'Welcome back' }), h('p', { class: 'sub', text: s.reason || (signup ? 'Pick a username and confirm your email with a code to start playing.' : "Enter your email and we'll send you a sign-in code.") }));
      card.appendChild(h('div', { class: 'tabs' }, h('button', { class: signup ? 'on' : '', type: 'button', on: { click: () => { s.mode = 'signup'; render(); } } }, 'Sign up'), h('button', { class: signup ? '' : 'on', type: 'button', on: { click: () => { s.mode = 'login'; render(); } } }, 'Log in')));
      const form = h('form', { novalidate: true });
      const uIn = h('input', { type: 'text', name: 'username', autocomplete: 'username', maxlength: '20', placeholder: 'e.g. TommyTwoBolts', value: s.username, autocapitalize: 'off', spellcheck: 'false' });
      const eIn = h('input', { type: 'email', name: 'email', autocomplete: 'email', maxlength: '254', placeholder: 'you@example.com', value: s.email });
      const cb = h('input', { type: 'checkbox', name: 'updates' }); cb.checked = s.updates;
      if (signup) form.appendChild(h('label', { class: 'f' }, 'Username', uIn));
      form.appendChild(h('label', { class: 'f' }, 'Email', eIn));
      if (signup) form.appendChild(h('label', { class: 'chk' }, cb, h('span', { text: 'Email me CTA updates and Cockstar Games news. Unsubscribe any time.' })));
      const go = h('button', { class: 'go', type: 'submit', text: 'Send my code' });
      form.append(go, err);
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); s.username = uIn.value.trim(); s.email = eIn.value.trim(); s.updates = cb.checked;
        if (signup && !/^[A-Za-z0-9_]{3,20}$/.test(s.username)) return fail('Usernames are 3 to 20 letters, numbers or underscores.');
        if (!/^\S+@\S+\.\S+$/.test(s.email)) return fail('Enter a valid email address.');
        go.disabled = true; go.textContent = 'Sending…';
        const r = await A.api('/api/auth/start', { method: 'POST', body: { mode: s.mode, email: s.email, username: signup ? s.username : undefined, updates: signup ? s.updates : undefined } });
        go.disabled = false; go.textContent = 'Send my code';
        if (!r.ok) { if (r.status === 409 && /Log in/.test(r.error)) { s.mode = 'login'; render(); state && (el.querySelector('.err').textContent = r.error); return; } if (r.status === 404 && /Sign up/.test(r.error)) { s.mode = 'signup'; render(); el.querySelector('.err').textContent = r.error; return; } return fail(r.error); }
        s.step = 'code'; s.devCode = r.devCode || null; s.sentAt = Date.now(); render();
      });
      card.appendChild(form);
      card.appendChild(h('p', { class: 'fine', text: 'We use your email only to sign you in' + (signup ? ' and, if you tick the box, to send updates.' : '.') + ' Your username is public on the community board.' }));
      setTimeout(() => (signup && !s.username ? uIn : eIn).focus(), 30);
    } else if (s.step === 'code') {
      card.append(h('h2', { id: 'acct-title', text: 'Check your email' }), h('p', { class: 'sub' }, 'We sent a 6-digit code to ', h('b', { text: s.email }), '. It expires in 15 minutes.'));
      const form = h('form', { novalidate: true });
      const cIn = h('input', { type: 'text', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '••••••', 'aria-label': 'Code' });
      const go = h('button', { class: 'go', type: 'submit', text: s.mode === 'signup' ? 'Confirm and play' : 'Sign in' });
      cIn.addEventListener('input', () => { cIn.value = cIn.value.replace(/\D/g, '').slice(0, 6); if (cIn.value.length === 6) form.requestSubmit(); });
      form.append(h('label', { class: 'f' }, 'Code', cIn), go, err);
      if (s.devCode) { err.classList.add('ok'); err.textContent = 'Dev server: your code is ' + s.devCode; }
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); if (cIn.value.length !== 6) return fail('Enter all 6 digits.');
        go.disabled = true; const r = await A.api('/api/auth/verify', { method: 'POST', body: { email: s.email, code: cIn.value } }); go.disabled = false;
        if (!r.ok) { cIn.value = ''; cIn.focus(); return fail(r.error); }
        A.setSession(r.token, r.user); const done = s.onDone; state.onClose = null; close(); if (done) done(r.user);
      });
      const resend = h('button', { type: 'button', text: 'Resend code' }), back = h('button', { type: 'button', text: 'Use a different email' });
      const tick = () => { if (!el || state !== s) return; const left = Math.ceil((45e3 - (Date.now() - s.sentAt)) / 1000); resend.disabled = left > 0; resend.textContent = left > 0 ? `Resend in ${left}s` : 'Resend code'; if (left > 0) setTimeout(tick, 500); };
      tick();
      resend.addEventListener('click', async () => { resend.disabled = true; const r = await A.api('/api/auth/start', { method: 'POST', body: { mode: s.mode, email: s.email, username: s.mode === 'signup' ? s.username : undefined, updates: s.mode === 'signup' ? s.updates : undefined } }); if (!r.ok) { fail(r.error); resend.disabled = false; return; } s.sentAt = Date.now(); s.devCode = r.devCode || null; err.classList.add('ok'); err.textContent = s.devCode ? 'Dev server: your code is ' + s.devCode : 'New code sent.'; tick(); });
      back.addEventListener('click', () => { s.step = 'form'; render(); });
      card.append(form, h('div', { class: 'links' }, back, resend));
      setTimeout(() => cIn.focus(), 30);
    }
    // Attach outside <body>: on portrait phones the game rotates <body> 90° to play landscape, and the sign-up form must stay upright for typing.
    document.documentElement.appendChild(el);
  }
})();
