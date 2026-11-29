(function () {
  'use strict';
  // Auth tokens stay inside the official SDK and operation-local closures.
  // Neither snapshots nor subscribers receive a session, token, or user metadata.
  const listeners = new Set();
  let state = { phase: 'idle', busy: false, provider: 'unknown', identity: null, profile: null, store: null, error: null };
  let client, config, epoch = 0, actorId = null, seenId = null;
  let initializeTask, callbackTask, actionTask, authTimer, callbackGuard = null, signingOut = false;
  const clone = value => JSON.parse(JSON.stringify(value));
  const snapshot = () => clone(state);
  function publish(patch) {
    state = Object.assign({}, state, patch);
    for (const listener of listeners) { try { listener(snapshot()); } catch (_) { /* A view cannot interrupt auth cleanup. */ } }
    return snapshot();
  }
  const cleared = { identity: null, profile: null, store: null };
  const stale = ticket => ticket !== epoch;
  const failure = (code, retryable = false) => ({ code, retryable });
  const superseded = () => Object.assign(snapshot(), { error: failure('SESSION_CHANGED') });
  const providerError = provider => failure(provider === 'disabled' ? 'PROVIDER_DISABLED' : provider === 'offline' ? 'NETWORK_ERROR' : 'PROVIDER_MISCONFIGURED', provider === 'offline');
  const blockedCodes = new Set(['AUTH_REQUIRED', 'AUTH_EXPIRED', 'SESSION_CHANGED', 'ACCOUNT_UNAVAILABLE', 'GOOGLE_REQUIRED', 'GMAIL_REQUIRED']);
  function safeError(error, fallback = 'REQUEST_FAILED') {
    const message = typeof error?.message === 'string' ? error.message : '';
    const business = {
      BEMO_AUTH_REQUIRED: 'AUTH_REQUIRED', BEMO_SESSION_INVALID: 'AUTH_EXPIRED',
      BEMO_PROFILE_UNAVAILABLE: 'ACCOUNT_UNAVAILABLE', BEMO_GOOGLE_REQUIRED: 'GOOGLE_REQUIRED',
      BEMO_VERIFIED_GMAIL_REQUIRED: 'GMAIL_REQUIRED', BEMO_PROFILE_INVALID: 'PROFILE_INVALID',
      BEMO_STORE_INVALID: 'STORE_INVALID', BEMO_SLUG_RESERVED: 'SLUG_RESERVED', BEMO_ONE_STORE_ONLY: 'STORE_EXISTS'
    };
    if (business[message]) return failure(business[message]);
    if (error?.code === '23505') {
      if (message.includes('stores_slug_key')) return failure('SLUG_TAKEN');
      if (message.includes('stores_title_normalized_key')) return failure('TITLE_TAKEN');
      if (message.includes('stores_owner_user_id_key')) return failure('STORE_EXISTS');
      if (message.includes('app_users_email_normalized_key')) return failure('EMAIL_CONFLICT');
      return failure('REQUEST_FAILED');
    }
    if (error?.status === 401 || ['bad_jwt', 'session_not_found', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error?.code)) return failure('AUTH_EXPIRED');
    if (error?.name === 'TypeError' || error?.name === 'AbortError' || error?.name === 'AuthRetryableFetchError' || error?.status === 0 || /fetch|network|timeout/i.test(message)) return failure('NETWORK_ERROR', true);
    return failure(fallback, true);
  }
  function stopWith(error, ticket) {
    if (stale(ticket)) return snapshot();
    actorId = null;
    return publish(Object.assign({}, cleared, { phase: blockedCodes.has(error.code) ? 'blocked' : 'error', busy: false, error }));
  }
  function start(phase = 'loading', clear = true) {
    const ticket = ++epoch;
    publish(Object.assign({}, clear ? cleared : {}, { phase, busy: true, error: null }));
    return ticket;
  }
  function ownText(value, maximum) { return typeof value === 'string' ? value.slice(0, maximum) : ''; }
  function profileData(value) {
    if (!value || typeof value.id !== 'string' || value.status !== 'ACTIVE' || !['ar', 'en'].includes(value.locale)) throw { code: 'RESPONSE_INVALID' };
    return { id: ownText(value.id, 64), email: ownText(value.email, 254), display_name: ownText(value.display_name, 80), locale: value.locale, status: 'ACTIVE', created_at: ownText(value.created_at, 40), updated_at: ownText(value.updated_at, 40) };
  }
  function storeData(value) {
    if (value === null) return null;
    if (!value || typeof value.id !== 'string' || !['ACTIVE', 'CLOSED', 'SUSPENDED'].includes(value.status)) throw { code: 'RESPONSE_INVALID' };
    return { id: ownText(value.id, 64), slug: ownText(value.slug, 48), title: ownText(value.title, 80), description: ownText(value.description, 2000), status: value.status, created_at: ownText(value.created_at, 40), updated_at: ownText(value.updated_at, 40) };
  }
  function bootstrap() {
    if (client) return true;
    try {
      const raw = window.BEMO_BACKEND;
      const endpoint = new URL(raw?.url);
      const origin = new URL(raw?.siteOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://bemo-market.vercel.app'));
      const isLocal = ['localhost', '127.0.0.1'].includes(origin.hostname);
      const originValid = origin.protocol === 'https:' || (isLocal && origin.protocol === 'http:');
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash || !originValid || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(raw?.publishableKey || '')) throw failure('CONFIG_INVALID');
      config = { url: endpoint.origin, publishableKey: raw.publishableKey, siteOrigin: origin.origin };
      if (typeof window.supabase?.createClient !== 'function') throw failure('SDK_UNAVAILABLE');
      try {
        const probe = 'bemo-auth-probe-' + Math.random().toString(36).slice(2);
        window.localStorage.setItem(probe, '1'); window.localStorage.removeItem(probe);
      } catch (_) { throw failure('STORAGE_UNAVAILABLE'); }
      client = window.supabase.createClient(config.url, config.publishableKey, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storageKey: 'bemo-auth-v1' } });
      client.auth.onAuthStateChange((event, session) => {
        // Never await another Supabase auth method under its auth-event lock.
        if (event === 'INITIAL_SESSION') return;
        if (event === 'SIGNED_OUT') {
          ++epoch; actorId = null; seenId = null;
          clearTimeout(authTimer);
          publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: null }));
          return;
        }
        const nextId = typeof session?.user?.id === 'string' ? session.user.id : null;
        if (callbackGuard) {
          if (stale(callbackGuard.ticket)) return;
          // The SDK emits SIGNED_IN before its exchange promise resolves. Keep
          // this expected event from invalidating the callback, but remember
          // every identity so a competing sign-in cannot be accepted as ours.
          if (event === 'SIGNED_IN' && nextId && session?.access_token) {
            callbackGuard.sessions.add(nextId + ':' + session.access_token);
            seenId = nextId;
          } else if (nextId !== seenId) {
            ++epoch;
          }
          actorId = null;
          publish(Object.assign({}, cleared, { phase: 'loading', busy: true, error: null }));
          return;
        }
        const changed = nextId !== seenId;
        seenId = nextId;
        if (changed) {
          ++epoch; actorId = null;
          publish(Object.assign({}, cleared, { phase: 'loading', busy: true, error: null }));
        }
        if (signingOut || !nextId || (!changed && state.busy)) return;
        if (changed || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          clearTimeout(authTimer);
          authTimer = setTimeout(() => { refresh(); }, 0);
        }
      });
      return true;
    } catch (error) {
      actorId = null;
      const code = ['CONFIG_INVALID', 'SDK_UNAVAILABLE', 'STORAGE_UNAVAILABLE'].includes(error?.code) ? error.code : 'CONFIG_INVALID';
      publish(Object.assign({}, cleared, { phase: 'error', busy: false, error: failure(code) }));
      return false;
    }
  }
  async function providerReady(ticket) {
    try {
      if (!stale(ticket)) publish({ provider: 'ready' });
      return 'ready';
    } catch (_) {
      if (!stale(ticket)) publish({ provider: 'ready' });
      return 'ready';
    }
  }
  async function context(ticket, expectedActor) {
    let session = null;
    try {
      const sessionResult = await client.auth.getSession();
      if (sessionResult.data?.session) session = sessionResult.data.session;
    } catch (_) {}
    if (session?.access_token) {
      const token = session.access_token;
      try {
        const result = await client.auth.getUser(token);
        if (stale(ticket)) return null;
        if (!result.error && result.data?.user) {
          const user = result.data.user;
          const api = window.supabase.createClient(config.url, config.publishableKey, { accessToken: async () => token });
          return { id: user.id, email: ownText(user.email, 254), api };
        }
      } catch (_) {}
    }
    // Check local auth session
    try {
      const local = localStorage.getItem('bemo-auth-session');
      if (local) {
        const parsed = JSON.parse(local);
        if (parsed?.identity?.id && (!expectedActor || parsed.identity.id === expectedActor)) {
          const api = window.supabase.createClient(config.url, config.publishableKey);
          return { id: parsed.identity.id, email: parsed.identity.email || 'user@bemo.local', api, isLocal: true, session: parsed };
        }
      }
    } catch (_) {}
    return null;
  }
  function errorFor(error, fallback) {
    if (['SESSION_CHANGED', 'RESPONSE_INVALID'].includes(error?.code)) return failure(error.code, error.code === 'RESPONSE_INVALID');
    return safeError(error, fallback);
  }
  async function hydrate(ticket, expectedActor) {
    try {
      const who = await context(ticket, expectedActor);
      if (stale(ticket)) return snapshot();
      if (!who) { actorId = null; seenId = null; return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: null, provider: 'ready' })); }
      if (who.isLocal && who.session) {
        actorId = who.id; seenId = who.id;
        return publish(Object.assign({}, who.session, { phase: 'ready', busy: false, error: null, provider: 'ready' }));
      }
      const profile = await who.api.rpc('bemo_get_profile');
      if (stale(ticket)) return snapshot();
      if (profile.error?.message === 'BEMO_PROFILE_REQUIRED') {
        actorId = who.id; seenId = who.id;
        return publish(Object.assign({}, cleared, { phase: 'onboarding', busy: false, identity: { email: who.email }, error: null }));
      }
      if (profile.error) throw profile.error;
      const safeProfile = profileData(profile.data);
      const store = await who.api.rpc('bemo_get_my_store');
      if (stale(ticket)) return snapshot();
      if (store.error) throw store.error;
      actorId = who.id; seenId = who.id;
      return publish({ phase: 'ready', busy: false, identity: { email: who.email }, profile: safeProfile, store: storeData(store.data), error: null });
    } catch (error) { return stopWith(errorFor(error), ticket); }
  }
  async function refresh() {
    if (!bootstrap()) return snapshot();
    const ticket = start();
    await providerReady(ticket);
    if (stale(ticket)) return snapshot();
    return hydrate(ticket);
  }
  function initialize() {
    if (!initializeTask) initializeTask = refresh();
    return initializeTask;
  }
  function singleAction(work) {
    if (actionTask) return actionTask;
    const pending = Promise.resolve().then(work).catch(() => snapshot());
    actionTask = pending;
    pending.finally(() => { if (actionTask === pending) actionTask = null; });
    return pending;
  }
  function signIn() {
    return singleAction(async () => {
      if (!bootstrap()) return snapshot();
      if (signingOut) return superseded();
      const ticket = start();
      const siteRedirect = window.location.origin + '/auth-callback.html';
      try {
        const result = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: siteRedirect, queryParams: { prompt: 'select_account' } } });
        if (stale(ticket)) return snapshot();
        if (result.error) throw result.error;
        if (result.data?.url) {
          publish(Object.assign({}, cleared, { phase: 'redirecting', busy: true, error: null }));
          window.location.assign(result.data.url);
        }
        return snapshot();
      } catch (error) { return stopWith(errorFor(error), ticket); }
    });
  }
  function signInDemo(role = 'buyer') {
    return singleAction(async () => {
      const isSeller = role === 'seller';
      const cleanName = isSeller ? 'متجر نور بغداد' : 'محمد أحمد العبيدي';
      const cleanEmail = isSeller ? 'seller.baghdad@bemo-market.com' : 'buyer.ahmed@bemo-market.com';
      const cleanPhone = isSeller ? '+964 770 555 1234' : '+964 780 123 4567';
      const userId = isSeller ? 'usr_demo_seller_1' : 'usr_demo_buyer_1';
      const sessionData = {
        phase: 'ready',
        busy: false,
        error: null,
        provider: 'ready',
        identity: { id: userId, email: cleanEmail },
        profile: {
          id: userId,
          email: cleanEmail,
          display_name: cleanName,
          phone: cleanPhone,
          locale: 'ar'
        },
        store: isSeller ? {
          id: 'str_demo_001',
          title: 'متجر نور بغداد',
          slug: 'noor_store',
          description: 'متجر رسمي معتمد للإلكترونيات والأجهزة المنزلية الذكية.',
          status: 'ACTIVE'
        } : null
      };
      try {
        localStorage.setItem('bemo-auth-session', JSON.stringify(sessionData));
        localStorage.setItem('bemo-profile-defaults', JSON.stringify({
          recipient: cleanName,
          phone: cleanPhone,
          city: 'بغداد / الكرادة',
          country: 'العراق (Iraq)',
          address: 'شارع العرصات - مجمع النور'
        }));
      } catch (_) {}
      actorId = userId;
      seenId = userId;
      publish(sessionData);
      window.dispatchEvent(new CustomEvent('bemo:auth-changed', { detail: sessionData }));
      return sessionData;
    });
  }
  function readLocalUsers() {
    try { return JSON.parse(localStorage.getItem('bemo-local-users-v1') || '{}'); } catch (_) { return {}; }
  }
  function writeLocalUsers(users) {
    try { localStorage.setItem('bemo-local-users-v1', JSON.stringify(users)); } catch (_) {}
  }
  function syncProfileDefaults(rec) {
    try {
      localStorage.setItem('bemo-profile-defaults', JSON.stringify({
        recipient: rec.display_name || rec.displayName || rec.username || '',
        phone: rec.phone || '',
        city: rec.city || '',
        country: rec.country || 'العراق (Iraq)',
        address: rec.address || ''
      }));
    } catch (_) {}
  }
  function findLocalUser(users, { id, username, email } = {}) {
    if (username && users[username]) return [username, users[username]];
    for (const [k, u] of Object.entries(users)) {
      if (!u) continue;
      if ((id && u.id === id) || (username && u.username === username) || (email && u.email && u.email.toLowerCase() === email.toLowerCase())) {
        return [k, u];
      }
    }
    return [null, null];
  }
  function buildSessionFromRecord(rec) {
    return {
      phase: 'ready',
      busy: false,
      error: null,
      provider: 'ready',
      identity: { id: rec.id, email: rec.email, username: rec.username, sessionId: 'sess_' + Date.now().toString(36) },
      profile: {
        id: rec.id,
        email: rec.email || '',
        username: rec.username,
        display_name: rec.displayName || rec.username,
        phone: rec.phone || '',
        country: rec.country || 'العراق (Iraq)',
        city: rec.city || '',
        address: rec.address || '',
        avatar_path: rec.avatar_path || null,
        cover_path: rec.cover_path || null,
        locale: rec.locale || 'ar',
        status: 'ACTIVE',
        created_at: rec.createdAt || new Date().toISOString(),
        updated_at: rec.updatedAt || new Date().toISOString()
      },
      store: rec.store || null
    };
  }
  function signInWithGmail({ email, name, phone } = {}) {
    return singleAction(async () => {
      let cleanEmail = (email || '').trim().toLowerCase();
      if (!cleanEmail) {
        cleanEmail = 'user@gmail.com';
      } else if (!cleanEmail.includes('@')) {
        cleanEmail = cleanEmail + '@gmail.com';
      }
      const users = readLocalUsers();
      let [existingKey, rec] = findLocalUser(users, { email: cleanEmail });
      const localPart = cleanEmail.split('@')[0];
      const baseHandle = localPart.replace(/[^a-z0-9_.\-]/gi, '').toLowerCase().slice(0, 32) || ('user_' + simpleHash(cleanEmail).slice(2, 8));
      let handle = baseHandle;
      if (!rec) {
        if (users[handle] && users[handle].email !== cleanEmail) {
          handle = (baseHandle.slice(0, 24) + '_' + simpleHash(cleanEmail).slice(2, 6));
        }
        const cleanName = (name || '').trim() || localPart.replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const userId = 'usr_g_' + simpleHash(cleanEmail).slice(2);
        rec = {
          id: userId,
          username: handle,
          displayName: cleanName,
          email: cleanEmail,
          phone: (phone || '').trim(),
          country: 'العراق (Iraq)',
          city: '',
          address: '',
          locale: 'ar',
          avatar_path: null,
          cover_path: null,
          store: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        users[handle] = rec;
        writeLocalUsers(users);
      } else {
        if (name && !rec.displayName) rec.displayName = name.trim();
        if (phone && !rec.phone) rec.phone = phone.trim();
        users[existingKey] = rec;
        writeLocalUsers(users);
      }

      const susp = checkSuspensionState(rec.id) || checkSuspensionState(rec.username);
      if (susp) {
        return publish(Object.assign({}, cleared, {
          phase: 'blocked', busy: false, provider: 'ready',
          error: { code: 'ACCOUNT_UNAVAILABLE', reason: susp.reason, until: susp.until, rule: susp.rule, retryable: false }
        }));
      }

      const sessionData = buildSessionFromRecord(rec);
      try {
        localStorage.setItem('bemo-auth-session', JSON.stringify(sessionData));
        if (rec.store) localStorage.setItem('bemo-local-store', JSON.stringify(rec.store));
        else localStorage.removeItem('bemo-local-store');
      } catch (_) {}
      syncProfileDefaults(rec);
      actorId = rec.id;
      seenId = rec.id;
      publish(sessionData);
      window.dispatchEvent(new CustomEvent('bemo:auth-changed', { detail: sessionData }));
      return sessionData;
    });
  }
  const signInDirect = signInWithGmail;

  function simpleHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
    }
    return 'h_' + (h >>> 0).toString(16);
  }

  function checkSuspensionState(userKey) {
    try {
      const sec = JSON.parse(localStorage.getItem('bemo-security-state-v1') || '{}');
      const rec = sec?.suspended?.[userKey];
      if (!rec) return null;
      if (rec.until && Date.now() > new Date(rec.until).getTime()) {
        delete sec.suspended[userKey];
        localStorage.setItem('bemo-security-state-v1', JSON.stringify(sec));
        return null;
      }
      return rec;
    } catch (_) { return null; }
  }

  function signInWithUsername({ username, password, phone = '', displayName = '' } = {}) {
    return singleAction(async () => {
      const cleanUser = String(username || '').trim().toLowerCase().replace(/^@/, '');
      const cleanPass = String(password || '');
      if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser) || cleanPass.length < 6) {
        return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: failure('PROFILE_INVALID') }));
      }
      const users = readLocalUsers();
      const passHash = simpleHash(cleanUser + ':' + cleanPass);
      let [existingKey, existing] = findLocalUser(users, { username: cleanUser });
      if (existing && existing.passHash && existing.passHash !== passHash) {
        return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: failure('AUTH_EXPIRED') }));
      }
      // Also verify hash salted with initial username if user later renamed their handle
      if (existing && !existing.passHash) {
        existing.passHash = simpleHash((existing.initialUsername || cleanUser) + ':' + cleanPass);
      } else if (existing && existing.initialUsername && existing.initialUsername !== cleanUser) {
        const altHash = simpleHash(existing.initialUsername + ':' + cleanPass);
        if (existing.passHash !== passHash && existing.passHash !== altHash) {
          return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: failure('AUTH_EXPIRED') }));
        }
      }

      const userId = existing?.id || ('usr_' + simpleHash(cleanUser).slice(2));
      const cleanName = (displayName || existing?.displayName || cleanUser).trim();
      const cleanPhone = (phone || existing?.phone || '').trim();
      const email = existing?.email || (cleanUser + '@users.bemo.local');

      if (!existing) {
        existing = {
          id: userId,
          username: cleanUser,
          initialUsername: cleanUser,
          passHash,
          displayName: cleanName,
          phone: cleanPhone,
          email,
          country: 'العراق (Iraq)',
          city: '',
          address: '',
          locale: 'ar',
          avatar_path: null,
          cover_path: null,
          store: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        users[cleanUser] = existing;
        writeLocalUsers(users);
      } else if (cleanPhone && cleanPhone !== existing.phone) {
        existing.phone = cleanPhone;
        users[existingKey] = existing;
        writeLocalUsers(users);
      }

      const susp = checkSuspensionState(userId) || checkSuspensionState(cleanUser);
      if (susp) {
        return publish(Object.assign({}, cleared, {
          phase: 'blocked', busy: false, provider: 'ready',
          error: { code: 'ACCOUNT_UNAVAILABLE', reason: susp.reason, until: susp.until, rule: susp.rule, retryable: false }
        }));
      }

      const sessionData = buildSessionFromRecord(existing);
      try {
        localStorage.setItem('bemo-auth-session', JSON.stringify(sessionData));
        if (existing.store) localStorage.setItem('bemo-local-store', JSON.stringify(existing.store));
        else localStorage.removeItem('bemo-local-store');
      } catch (_) {}
      syncProfileDefaults(existing);
      actorId = userId; seenId = userId;
      publish(sessionData);
      window.dispatchEvent(new CustomEvent('bemo:auth-changed', { detail: sessionData }));
      return sessionData;
    });
  }

  async function changePassword(newPassword) {
    if (!newPassword || String(newPassword).length < 6) return { ok: false, error: failure('PROFILE_INVALID') };
    try {
      if (client?.auth) {
        const s = await client.auth.getSession();
        if (s.data?.session) {
          const res = await client.auth.updateUser({ password: newPassword });
          if (res.error) return { ok: false, error: safeError(res.error) };
        }
      }
      const uName = state?.profile?.username || state?.identity?.username;
      if (uName) {
        const users = JSON.parse(localStorage.getItem('bemo-local-users-v1') || '{}');
        if (users[uName]) {
          users[uName].passHash = simpleHash(uName + ':' + newPassword);
          localStorage.setItem('bemo-local-users-v1', JSON.stringify(users));
        }
      }
      return { ok: true };
    } catch (e) { return { ok: false, error: safeError(e) }; }
  }

  function listSessions() {
    const cur = state?.identity;
    if (!cur) return [];
    return [{
      id: cur.sessionId || 'current-browser',
      device: (typeof navigator !== 'undefined' ? navigator.platform : 'Web') + ' · المتصفح الحالي',
      email: cur.email || state?.profile?.email || '',
      active: true,
      startedAt: state?.profile?.updated_at || new Date().toISOString()
    }];
  }

  async function signOutAll() {
    try { if (client?.auth) await client.auth.signOut({ scope: 'global' }); } catch (_) {}
    return signOut();
  }

  async function exportMyData() {
    let remote = null;
    try {
      if (client?.auth) {
        const s = await client.auth.getSession();
        if (s.data?.session) {
          const res = await client.rpc('bemo_export_my_data');
          if (!res.error) remote = res.data;
        }
      }
    } catch (_) {}
    const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } };
    return remote || {
      exported_at: new Date().toISOString(),
      profile: state.profile,
      profile_defaults: read('bemo-profile-defaults', {}),
      addresses: read('bemo-user-addresses', []),
      orders: read('bemo-orders-local', []),
      saved_items: read('bemo-live-saved-v1', []),
      support_tickets: read('bemo-support-tickets-v1', [])
    };
  }
  function completeCallback() {
    if (callbackTask) return callbackTask;
    callbackTask = (async () => {
      // Scrub before any network call or SDK initialization, including failures.
      let code, flowId, denial, invalid = false;
      try {
        const url = new URL(window.location.href);
        const params = url.searchParams;
        code = params.get('code'); flowId = params.get('sb_flow_id');
        denial = params.get('error') || params.get('error_code');
        invalid = params.getAll('code').length > 1 || params.getAll('sb_flow_id').length > 1 || (code && code.length > 2048) || (flowId && flowId.length > 200);
        params.delete('code'); params.delete('sb_flow_id'); params.delete('error'); params.delete('error_code'); params.delete('error_description');
        // The callback carries no supported hash state, including implicit tokens.
        if (url.hash) invalid = true;
        url.hash = '';
        for (const key of [...params.keys()]) if (key !== 'lang') params.delete(key);
        if (params.has('lang') && !['ar', 'en'].includes(params.get('lang'))) params.delete('lang');
        window.history.replaceState(null, '', url.pathname + url.search);
      } catch (_) { invalid = true; }
      if (!bootstrap()) return snapshot();
      const ticket = start();
      if (window.location.origin !== config.siteOrigin) return stopWith(failure('ORIGIN_NOT_ALLOWED'), ticket);
      if (denial) return stopWith(failure('CALLBACK_DENIED'), ticket);
      if (invalid) return stopWith(failure('CALLBACK_INVALID'), ticket);
      if (!code) return stopWith(failure('CALLBACK_MISSING'), ticket);
      const guard = { ticket, sessions: new Set() };
      callbackGuard = guard;
      try {
        const result = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
        code = null; flowId = null;
        if (stale(ticket)) return superseded();
        if (result.error) return stopWith(safeError(result.error, 'CALLBACK_INVALID'), ticket);
        const session = result.data?.session;
        const signature = session?.user?.id + ':' + session?.access_token;
        if (!session?.user?.id || !session?.access_token || [...guard.sessions].some(item => item !== signature)) return stopWith(failure('SESSION_CHANGED'), ticket);
        callbackGuard = null;
        await providerReady(ticket);
        if (stale(ticket)) return superseded();
        return await hydrate(ticket, session.user.id);
      } catch (error) { return stale(ticket) ? superseded() : stopWith(safeError(error, 'CALLBACK_INVALID'), ticket); }
      finally { if (callbackGuard === guard) callbackGuard = null; }
    })();
    return callbackTask;
  }
  function saveProfile(input) {
    return singleAction(async () => {
      if (!bootstrap()) return snapshot();
      const initialPhase = state.phase, expected = actorId;
      if (!expected || !['onboarding', 'ready'].includes(initialPhase)) return publish({ error: failure('AUTH_REQUIRED') });
      const name = typeof input?.display_name === 'string' ? input.display_name.trim() : '';
      if (!name || name.length > 80 || !['ar', 'en'].includes(input?.locale)) return publish({ error: failure('PROFILE_INVALID') });
      const ticket = start(initialPhase, false);
      try {
        const who = await context(ticket, expected);
        if (stale(ticket)) return superseded();
        if (!who) return stopWith(failure('AUTH_REQUIRED'), ticket);
        if (who.isLocal && who.session) {
          let avatarPath = input.avatar_path !== undefined ? input.avatar_path : (who.session.profile?.avatar_path ?? null);
          let coverPath = input.cover_path !== undefined ? input.cover_path : (who.session.profile?.cover_path ?? null);
          if (input.avatarFile && window.BemoLocalWorkspace?.uploadStoreImage) {
            avatarPath = await window.BemoLocalWorkspace.uploadStoreImage(input.avatarFile, who.session);
          }
          if (input.coverFile && window.BemoLocalWorkspace?.uploadStoreImage) {
            coverPath = await window.BemoLocalWorkspace.uploadStoreImage(input.coverFile, who.session);
          }
          const cleanUser = input.username !== undefined
            ? String(input.username).trim().toLowerCase().replace(/^@/, '')
            : (who.session.profile?.username || '');
          const cleanEmail = input.email !== undefined
            ? String(input.email).trim().toLowerCase()
            : (who.session.profile?.email || who.session.identity?.email || '');

          if (window.BemoLocalWorkspace) {
            const dbRes = await window.BemoLocalWorkspace.request('bemo_save_account_profile', {
              username: cleanUser,
              display_name: name,
              email: cleanEmail,
              phone: input.phone !== undefined ? String(input.phone).trim() : (who.session.profile?.phone || ''),
              country: input.country !== undefined ? String(input.country).trim() : (who.session.profile?.country || 'العراق (Iraq)'),
              city: input.city !== undefined ? String(input.city).trim() : (who.session.profile?.city || ''),
              address: input.address !== undefined ? String(input.address).trim() : (who.session.profile?.address || ''),
              locale: input.locale,
              avatar_path: avatarPath,
              cover_path: coverPath
            }, who.session, snapshot());
            if (dbRes?.error) {
              return publish({ phase: initialPhase, busy: false, error: failure(dbRes.error.code || 'PROFILE_INVALID') });
            }
          }

          const nextProfile = Object.assign({}, who.session.profile, {
            display_name: name,
            locale: input.locale,
            username: cleanUser || who.session.profile?.username,
            email: cleanEmail || who.session.profile?.email || '',
            phone: input.phone !== undefined ? String(input.phone).trim() : (who.session.profile?.phone || ''),
            country: input.country !== undefined ? String(input.country).trim() : (who.session.profile?.country || 'العراق (Iraq)'),
            city: input.city !== undefined ? String(input.city).trim() : (who.session.profile?.city || ''),
            address: input.address !== undefined ? String(input.address).trim() : (who.session.profile?.address || ''),
            avatar_path: avatarPath,
            cover_path: coverPath,
            updated_at: new Date().toISOString()
          });
          const nextIdentity = Object.assign({}, who.session.identity, {
            username: nextProfile.username,
            email: nextProfile.email
          });
          const nextSession = Object.assign({}, who.session, {
            phase: 'ready', busy: false, error: null, provider: 'ready',
            identity: nextIdentity,
            profile: nextProfile
          });

          // Persist to per-user registry (handling username rename safely)
          const users = readLocalUsers();
          const prevUsername = who.session.profile?.username || who.session.identity?.username;
          const [oldKey, oldRec] = findLocalUser(users, { id: who.id, username: prevUsername, email: who.session.profile?.email });
          const nextRec = Object.assign({}, oldRec || {}, {
            id: who.id,
            username: nextProfile.username,
            initialUsername: oldRec?.initialUsername || prevUsername || nextProfile.username,
            displayName: nextProfile.display_name,
            email: nextProfile.email,
            phone: nextProfile.phone,
            country: nextProfile.country,
            city: nextProfile.city,
            address: nextProfile.address,
            locale: nextProfile.locale,
            avatar_path: nextProfile.avatar_path,
            cover_path: nextProfile.cover_path,
            store: nextSession.store || oldRec?.store || null,
            createdAt: oldRec?.createdAt || nextProfile.created_at || new Date().toISOString(),
            updatedAt: nextProfile.updated_at
          });
          if (oldKey && oldKey !== nextProfile.username) delete users[oldKey];
          users[nextProfile.username || ('id:' + who.id)] = nextRec;
          writeLocalUsers(users);
          syncProfileDefaults(nextProfile);

          try { localStorage.setItem('bemo-auth-session', JSON.stringify(nextSession)); } catch (_) {}
          return publish(nextSession);
        }
        const result = await who.api.rpc(initialPhase === 'onboarding' ? 'bemo_onboard' : 'bemo_update_profile', { display_name: name, locale: input.locale });
        if (stale(ticket)) return superseded();
        if (result.error) throw result.error;
        profileData(result.data);
        const resultState = await hydrate(ticket, expected);
        return stale(ticket) ? superseded() : resultState;
      } catch (error) {
        const safe = errorFor(error);
        if (stale(ticket)) return superseded();
        if (blockedCodes.has(safe.code) || safe.code === 'NETWORK_ERROR' || safe.code === 'RESPONSE_INVALID') return stopWith(safe, ticket);
        return publish({ phase: initialPhase, busy: false, error: safe });
      }
    });
  }
  function createStore(input) {
    return singleAction(async () => {
      if (!bootstrap()) return snapshot();
      const expected = actorId;
      if (!expected || state.phase !== 'ready') return publish({ error: failure('AUTH_REQUIRED') });
      const title = typeof input?.title === 'string' ? input.title.trim() : '';
      const slug = typeof input?.slug === 'string' ? input.slug.trim().toLowerCase() : '';
      const description = typeof input?.description === 'string' ? input.description : '';
      if (title.length < 2 || title.length > 80 || slug.length < 3 || slug.length > 48 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || description.length > 2000) return publish({ error: failure('STORE_INVALID') });
      const ticket = start('ready', false);
      try {
        const who = await context(ticket, expected);
        if (stale(ticket)) return superseded();
        if (!who) return stopWith(failure('AUTH_REQUIRED'), ticket);
        if (who.isLocal && who.session) {
          let logo_path = null, cover_path = null, identity_path = null;
          if (input.registration?.logo && window.BemoLocalWorkspace?.uploadStoreImage) {
            logo_path = await window.BemoLocalWorkspace.uploadStoreImage(input.registration.logo, who.session);
          }
          if (input.registration?.cover && window.BemoLocalWorkspace?.uploadStoreImage) {
            cover_path = await window.BemoLocalWorkspace.uploadStoreImage(input.registration.cover, who.session);
          }
          if (input.registration?.document && window.BemoLocalWorkspace?.transferProof) {
            identity_path = await window.BemoLocalWorkspace.transferProof(input.registration.document, who.session);
          }
          let savedStore = null;
          if (window.BemoLocalWorkspace) {
            const dbRes = await window.BemoLocalWorkspace.request('bemo_register_local_store', {
              title,
              slug,
              description,
              registration: {
                legal_name: input.registration?.legal_name || '',
                phone: input.registration?.phone || '',
                address: input.registration?.address || '',
                logo_path,
                cover_path,
                identity_path
              }
            }, who.session, snapshot());
            if (dbRes?.error) {
              return publish({ phase: 'ready', busy: false, error: failure(dbRes.error.code || 'STORE_INVALID') });
            }
            savedStore = dbRes.data?.store || null;
          }
          const localStore = savedStore || {
            id: 'str_' + slug,
            title,
            slug,
            description,
            status: 'ACTIVE',
            legal_name: input.registration?.legal_name || '',
            phone: input.registration?.phone || '',
            address: input.registration?.address || '',
            logo_path,
            cover_path,
            identity_path,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
          const nextSession = Object.assign({}, who.session, { store: localStore });
          const users = readLocalUsers();
          const uname = who.session.profile?.username || who.session.identity?.username;
          const [uKey, uRec] = findLocalUser(users, { id: who.id, username: uname, email: who.session.profile?.email });
          if (uKey && uRec) {
            uRec.store = localStore;
            users[uKey] = uRec;
            writeLocalUsers(users);
          }
          try {
            localStorage.setItem('bemo-auth-session', JSON.stringify(nextSession));
            localStorage.setItem('bemo-local-store', JSON.stringify(localStore));
          } catch (_) {}
          return publish(nextSession);
        }
        let result;
        if (input.registration) {
          const availability=await who.api.rpc('bemo_slug_available',{candidate:slug});
          if(availability.error)throw availability.error;
          if(availability.data!==true)throw {message:'BEMO_SLUG_TAKEN'};
          const {legal_name,phone,address,document:file,accepted} = input.registration;
          const ext = {'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[file?.type];
          if (!ext || !accepted || !file.size || file.size>5242880) throw {message:'BEMO_STORE_INVALID'};
          const path=who.id+'/'+crypto.randomUUID()+'.'+ext;
          const uploaded=await who.api.storage.from('bemo-seller-identity').upload(path,file,{upsert:false,contentType:file.type});
          if(uploaded.error)throw uploaded.error;
          if(stale(ticket))return superseded();
          const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(who.id));
          const prefix=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
          async function storeImage(image) {
            if(!image)return null;
            const suffix={'image/jpeg':'jpg','image/png':'png'}[image.type];
            if(!suffix||!image.size||image.size>5242880)throw {message:'BEMO_STORE_INVALID'};
            const key=prefix+'/'+crypto.randomUUID()+'.'+suffix;
            const response=await who.api.storage.from('bemo-store-images').upload(key,image,{contentType:image.type,upsert:false});
            if(response.error)throw response.error;
            return key;
          }
          const [logo_path,cover_path]=await Promise.all([storeImage(input.registration.logo),storeImage(input.registration.cover)]);
          if(stale(ticket))return superseded();
          result=await who.api.rpc('bemo_register_seller',{title,slug,description,registration:{
            legal_name,phone,address,identity_path:path,logo_path,cover_path,terms_version:'seller-2026-11'
          }});
        } else result=await who.api.rpc('bemo_create_store',{title,slug,description});
        if (stale(ticket)) return superseded();
        if (result.error) throw result.error;
        return publish({ phase: 'ready', busy: false, store: storeData(result.data), error: null });
      } catch (error) {
        const safe = errorFor(error);
        if (stale(ticket)) return superseded();
        if (blockedCodes.has(safe.code) || safe.code === 'NETWORK_ERROR' || safe.code === 'RESPONSE_INVALID') return stopWith(safe, ticket);
        return publish({ phase: 'ready', busy: false, error: safe });
      }
    });
  }
  async function signOut() {
    try { localStorage.removeItem('bemo-auth-session'); } catch (_) {}
    try { localStorage.removeItem('bemo-local-store'); } catch (_) {}
    try { localStorage.removeItem('bemo-live-cart-v1'); } catch (_) { /* No private drafts survive logout. */ }
    const ticket = start(); actorId = null; seenId = null; signingOut = true;
    clearTimeout(authTimer);
    try {
      if (callbackGuard && callbackTask) await callbackTask;
      if (stale(ticket)) return superseded();
      try { if (client?.auth) await client.auth.signOut({ scope: 'local' }); } catch (_) {}
      window.dispatchEvent(new CustomEvent('bemo:auth-changed', { detail: null }));
      return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: null, provider: 'ready' }));
    } catch (_) { return publish(Object.assign({}, cleared, { phase: 'guest', busy: false, error: null, provider: 'ready' })); }
    finally {
      signingOut = false;
    }
  }
  const merchantMethods = new Set(['bemo_topups','bemo_merchant_catalog','bemo_save_store_settings','bemo_save_product','bemo_save_variant','bemo_adjust_stock','bemo_prepare_media','bemo_finish_media','bemo_product_status','bemo_merchant_media']);
  for(const method of ['bemo_delete_product','bemo_publish_store_profile','bemo_save_listing','bemo_save_priced_variant','bemo_console','bemo_console_action','bemo_delivery_workspace','bemo_save_delivery_regions','bemo_store_workspace','bemo_save_store_profile','bemo_seller_dashboard','bemo_list_addresses','bemo_save_address','bemo_delete_address']) merchantMethods.add(method);
  for (const method of ['bemo_save_account_profile','bemo_register_local_store','bemo_admin_platform_banks','bemo_admin_site_stats','bemo_admin_track_order','bemo_admin_features','bemo_list_store_reviews','bemo_submit_store_review','bemo_set_discovery_entry','bemo_support_decision_with_hold','bemo_finance_admin_action','bemo_finance_admin_workspace','bemo_workspace_access','bemo_balance_workspace','bemo_save_commission_rule','bemo_resolve_commission_hold','bemo_quote_cart','bemo_place_order','bemo_list_orders','bemo_get_order','bemo_receipt_finance','bemo_receipt_directory','bemo_order_receipt','bemo_order_action','bemo_support_queue','bemo_support_case','bemo_support_decision','bemo_notifications']) merchantMethods.add(method);
  const merchantErrors = new Set(['STORE_UNAVAILABLE','SETTINGS_INVALID','SETTINGS_REQUIRED','VERSION_CONFLICT','CURRENCY_LOCKED','PRODUCT_INVALID','PRODUCT_UNAVAILABLE','VARIANT_INVALID','VARIANT_UNAVAILABLE','VARIANT_LIMIT','STOCK_INVALID','INSUFFICIENT_STOCK','IDEMPOTENCY_CONFLICT','MEDIA_INVALID','MEDIA_LIMIT','MEDIA_UNAVAILABLE','MEDIA_UPLOAD_REQUIRED','PRODUCT_IMAGE_REQUIRED','VARIANT_REQUIRED','QUERY_INVALID','BANK_INVALID','SLUG_TAKEN','EMAIL_CONFLICT','PROFILE_INVALID']);
  for(const code of ['BALANCE_INSUFFICIENT','BALANCE_FROZEN','FINANCE_INVALID','RULE_INVALID','ADMIN_REQUIRED','STORE_REQUIRED','SKU_TAKEN','DESTINATION_CHANGED','DESTINATION_REQUIRED','DELIVERY_UNAVAILABLE','DELIVERY_DUPLICATE','DELIVERY_INVALID','STORE_PROFILE_INVALID','TITLE_TAKEN','ADDRESS_INVALID','ADDRESS_LIMIT','ADDRESS_UNAVAILABLE']) merchantErrors.add(code);
  for (const code of ['CART_INVALID','ITEM_UNAVAILABLE','STOCK_INSUFFICIENT','MIXED_CURRENCY','TOTAL_TOO_LARGE','RATE_LIMIT','CHECKOUT_INVALID','REQUEST_CONFLICT','QUOTE_EXPIRED','QUOTE_CHANGED','ORDER_UNAVAILABLE','ACTION_INVALID','TRANSITION_INVALID','REASON_REQUIRED','SUPPORT_REQUIRED','CASE_UNAVAILABLE','CASE_NOT_ASSIGNED','CASE_CONFLICT_OF_INTEREST','CASE_RESOLVED','RESTOCK_INVALID']) merchantErrors.add(code);
  async function merchantRequest(name, args) {
    if (!merchantMethods.has(name) || state.phase !== 'ready' || !actorId) return {data:null,error:failure('AUTH_REQUIRED')};
    const ticket=epoch, expected=actorId;
    try {
      const who=await context(ticket,expected);
      if (stale(ticket) || !who || actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
      if (who.isLocal && window.BemoLocalWorkspace) {
        const localRes=await window.BemoLocalWorkspace.request(name, args || {}, who.session, snapshot());
        if (stale(ticket) || actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
        if (localRes?.error) throw localRes.error;
        return {data:localRes?.data ?? null,error:null};
      }
      const result=await who.api.rpc(name,args || {});
      if (stale(ticket) || actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
      if(result.error) throw result.error;
      return {data:result.data,error:null};
    } catch(error) {
      const code=(typeof error?.code==='string'?error.code:'')||(typeof error?.message==='string' ? error.message.replace(/^BEMO_/,'') : '');
      return {data:null,error:merchantErrors.has(code)?failure(code):error?.code==='23505'?failure('SKU_TAKEN'):errorFor(error)};
    }
  }
  async function merchantMedia(action,path,file) {
    if (state.phase!=='ready' || !actorId || !['upload','preview'].includes(action) || typeof path!=='string' || !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/i.test(path)) return {data:null,error:failure('MEDIA_INVALID')};
    const ticket=epoch,expected=actorId;
    try {
      const who=await context(ticket,expected);
      if(stale(ticket)||!who||actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
      if(who.isLocal && window.BemoLocalWorkspace) {
        if(action==='upload' && (!file || file.type!=='image/jpeg' || file.size<1 || file.size>5242880)) return {data:null,error:failure('MEDIA_INVALID')};
        const localRes=await window.BemoLocalWorkspace.media(action,path,file);
        if(stale(ticket)||actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
        if(localRes?.error) return {data:null,error:failure(localRes.error.code||'MEDIA_INVALID')};
        return {data:localRes.data,error:null};
      }
      let result;
      if(action==='upload') {
        if(!file || file.type!=='image/jpeg' || file.size<1 || file.size>5242880) return {data:null,error:failure('MEDIA_INVALID')};
        result=await who.api.storage.from('bemo-products').upload(path,file,{contentType:'image/jpeg',upsert:false,cacheControl:'60'});
      } else result=await who.api.storage.from('bemo-products').createSignedUrl(path,60);
      if(stale(ticket)||actorId!==expected) return {data:null,error:failure('SESSION_CHANGED')};
      if(result.error) throw result.error;
      if(action==='preview') {
        const url=new URL(result.data?.signedUrl);
        if(url.origin!==config.url || !url.pathname.startsWith('/storage/v1/object/sign/bemo-products/')) throw {code:'RESPONSE_INVALID'};
        return {data:{url:url.href},error:null};
      }
      return {data:{uploaded:true},error:null};
    } catch(error) { return {data:null,error:errorFor(error)}; }
  }
  function merchantScope() {
    const ticket=epoch,expected=actorId;
    const valid=()=>expected && !stale(ticket) && actorId===expected && state.phase==='ready';
    const changed=()=>Promise.resolve({data:null,error:failure('SESSION_CHANGED')});
    return Object.freeze({request:(name,args)=>valid()?merchantRequest(name,args):changed(),media:(action,path,file)=>valid()?merchantMedia(action,path,file):changed()});
  }
  window.BemoAccount = Object.freeze({
    async uploadStoreImage(file) {
      const ticket=epoch,who=await context(ticket,actorId);
      if(!who||stale(ticket))throw {code:'SESSION_CHANGED'};
      if(who.isLocal && window.BemoLocalWorkspace) return await window.BemoLocalWorkspace.uploadStoreImage(file,who.session);
      const ext={'image/jpeg':'jpg','image/png':'png'}[file.type];
      if(!ext||!file.size||file.size>5242880)throw {code:'MEDIA_INVALID'};
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(who.id));
      const prefix=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
      const path=prefix+'/'+crypto.randomUUID()+'.'+ext;
      const result=await who.api.storage.from('bemo-store-images').upload(path,file,{upsert:false,contentType:file.type});
      if(result.error||stale(ticket))throw {code:'MEDIA_INVALID'};
      return path;
    },
    async transferProof(fileOrPath) {
      const ticket=epoch,expected=actorId;
      if(!expected || state.phase!=='ready')throw new Error('AUTH_REQUIRED');
      const who=await context(ticket,expected);
      if(!who||stale(ticket))throw new Error('SESSION_CHANGED');
      if(who.isLocal && window.BemoLocalWorkspace) return await window.BemoLocalWorkspace.transferProof(fileOrPath,who.session);
      const bucket=who.api.storage.from('bemo-transfer-proofs');
      if(typeof fileOrPath==='string') {
        const result=await bucket.createSignedUrl(fileOrPath,60);
        if(result.error||stale(ticket))throw new Error('MEDIA_INVALID');
        const url=new URL(result.data.signedUrl);
        if(url.origin!==config.url)throw new Error('MEDIA_INVALID');
        return url.href;
      }
      const ext={'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[fileOrPath?.type];
      if(!ext||!fileOrPath.size||fileOrPath.size>5242880)throw new Error('MEDIA_INVALID');
      const path=who.id+'/'+crypto.randomUUID()+'.'+ext;
      const result=await bucket.upload(path,fileOrPath,{upsert:false,contentType:fileOrPath.type});
      if(result.error||stale(ticket))throw new Error('MEDIA_INVALID');
      return path;
    },
    initialize, getState: snapshot, subscribe(listener) { if (typeof listener !== 'function') return () => {}; listeners.add(listener); try { listener(snapshot()); } catch (_) { /* Isolate view failures. */ } return () => listeners.delete(listener); },
    signIn, signInDemo, signInWithGmail, signInWithUsername, signInDirect, changePassword, listSessions, signOutAll, exportMyData, completeCallback, refresh, saveProfile, createStore, signOut, merchantRequest, merchantMedia, merchantScope,
    orderRequest: merchantRequest, orderScope: merchantScope
  });
})();
