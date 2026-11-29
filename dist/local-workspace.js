/* Local Workspace Engine for BEMO — Full Seller, Buyer, Finance, Orders, Receipt & Admin parity for local sessions */
(() => {
  'use strict';

  const DB_KEY = 'bemo-local-db-v1';
  const MEDIA_KEY = 'bemo-local-media-v1';
  const SESSION_KEY = 'bemo-auth-session';
  const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

  const CURRENCIES = [
    { code: 'AED', minor_digits: 2 },
    { code: 'AUD', minor_digits: 2 },
    { code: 'BHD', minor_digits: 3 },
    { code: 'CAD', minor_digits: 2 },
    { code: 'EGP', minor_digits: 2 },
    { code: 'EUR', minor_digits: 2 },
    { code: 'GBP', minor_digits: 2 },
    { code: 'IQD', minor_digits: 3 },
    { code: 'JOD', minor_digits: 3 },
    { code: 'JPY', minor_digits: 0 },
    { code: 'KWD', minor_digits: 3 },
    { code: 'OMR', minor_digits: 3 },
    { code: 'QAR', minor_digits: 2 },
    { code: 'SAR', minor_digits: 2 },
    { code: 'TRY', minor_digits: 2 },
    { code: 'USD', minor_digits: 2 }
  ];

  const MINOR_DIGITS = Object.fromEntries(CURRENCIES.map(c => [c.code, c.minor_digits]));
  const VALID_CATEGORIES = ['home', 'fashion', 'electronics', 'beauty', 'sports', 'other'];

  const PLATFORM_BANKS = [
    {
      id: 'bemo-bank-iqd',
      bank: 'مصرف الرافدين / محفظة زين كاش',
      currency: 'IQD',
      beneficiary: 'منصة BEMO للتجارة الإلكترونية',
      account_number: 'IQ98BEMO000192837465',
      instructions: 'يجب كتابة معرّف متجرك (@slug) حصراً في خانة الملاحظات أو وصف الحوالة'
    },
    {
      id: 'bemo-bank-usd',
      bank: 'المصرف التجاري العراقي (TBI)',
      currency: 'USD',
      beneficiary: 'BEMO Marketplace Operations',
      account_number: 'US44BEMO009911223344',
      instructions: 'Include your @store_slug in the bank transfer reference notes'
    },
    {
      id: 'bemo-bank-sar',
      bank: 'مصرف الراجحي — حساب المنصة',
      currency: 'SAR',
      beneficiary: 'منصة بيمو للتجارة',
      account_number: 'SA1980000441608010299182',
      instructions: 'يرجى إرفاق معرّف المتجر في ملاحظات التحويل'
    }
  ];

  const uuid = () => crypto.randomUUID();
  function stableUuid(raw) {
    const s = String(raw || '');
    if (UUID_RE.test(s)) return s.toLowerCase();
    let h1 = 0x811c9dc5, h2 = 0x1000193, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
      h3 = Math.imul(h3 ^ (c * 31), 0xc2b2ae35) >>> 0;
      h4 = Math.imul(h4 ^ (c ^ 0xa5), 0x27d4eb2f) >>> 0;
    }
    const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + h3.toString(16).padStart(8, '0') + h4.toString(16).padStart(8, '0');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
  const nowIso = () => new Date().toISOString();
  const fail = (code, message) => ({ data: null, error: { code, message: message || code } });
  const ok = data => ({ data, error: null });

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function defaultDb() {
    return {
      version: 1,
      users: {},
      stores: {},
      store_settings: {},
      delivery_configs: {},
      products: {},
      variants: {},
      stock: {},
      inventory_movements: [],
      media: {},
      commission: { version: 1, enabled: true, basis_points: 500 },
      features: { hide_buyer_before_accept: true },
      store_reviews: {},
      commission_rules: [],
      finance_accounts: {},
      balances: {},
      commission_holds: {},
      ledger: [],
      topups: [],
      orders: [],
      order_requests: {},
      receipts: {},
      cases: [],
      notifications: [],
      addresses: {},
      discovery: [],
      admin_log: [],
      seeded_stores: {}
    };
  }

  function loadDb() {
    const db = Object.assign(defaultDb(), readJson(DB_KEY, {}));
    for (const k of ['users', 'stores', 'store_settings', 'delivery_configs', 'products', 'variants', 'stock', 'media', 'finance_accounts', 'balances', 'commission_holds', 'order_requests', 'receipts', 'addresses', 'seeded_stores', 'store_reviews']) {
      if (!db[k] || typeof db[k] !== 'object' || Array.isArray(db[k])) db[k] = {};
    }
    for (const k of ['inventory_movements', 'commission_rules', 'ledger', 'topups', 'orders', 'cases', 'notifications', 'discovery', 'admin_log']) {
      if (!Array.isArray(db[k])) db[k] = [];
    }
    if (!db.commission || typeof db.commission !== 'object') {
      db.commission = { version: 1, enabled: true, basis_points: 500 };
    }
    if (!db.features || typeof db.features !== 'object') {
      db.features = { hide_buyer_before_accept: true };
    }
    if (!Array.isArray(db.platform_banks) || !db.platform_banks.length) {
      db.platform_banks = PLATFORM_BANKS.map(b => ({
        ...b,
        iban: b.account_number,
        active: true
      }));
    }
    return db;
  }

  function saveDb(db) {
    writeJson(DB_KEY, db);
  }

  function loadMediaStore() {
    const map = readJson(MEDIA_KEY, {});
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  }

  function saveMediaBlob(key, dataUrl) {
    const store = loadMediaStore();
    store[key] = dataUrl;
    try {
      writeJson(MEDIA_KEY, store);
    } catch (_) {
      // Trim oldest non-essential items if storage quota is nearly full
      const keys = Object.keys(store);
      while (keys.length > 25) {
        const drop = keys.shift();
        if (drop !== key) delete store[drop];
      }
      writeJson(MEDIA_KEY, store);
    }
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject({ code: 'MEDIA_INVALID' });
      reader.readAsDataURL(file);
    });
  }

  function minorUnitScale(currency) {
    return 10 ** (MINOR_DIGITS[currency] ?? 2);
  }

  function seedStoreOrdersIfNeeded(db, store, actorId) {
    if (!store || !store.id || db.seeded_stores[store.id]) return;
    db.seeded_stores[store.id] = true;

    const currency = db.store_settings[store.id]?.currency || 'IQD';
    const scale = minorUnitScale(currency);
    const unit = currency === 'IQD' || currency === 'KWD' ? 1000 * scale / 1000 : scale;
    const deliveryFee = db.store_settings[store.id]?.delivery_fee_minor ?? (currency === 'IQD' ? 5000000 : 5 * scale);

    // Ensure balance map starts at 0 for store currency so commission lock works out-of-the-box
    if (!db.balances[store.id]) db.balances[store.id] = {};
    if (!db.balances[store.id][currency]) {
      db.balances[store.id][currency] = { available_minor: 0, reserved_minor: 0, currency };
    }

    const demoBuyerId = uuid();
    if (!db.users[demoBuyerId]) {
      db.users[demoBuyerId] = {
        id: demoBuyerId,
        username: 'saif_buyer',
        display_name: 'سيف الدين كاظم',
        email: 'buyer@bemo.example',
        status: 'ACTIVE',
        roles: [],
        created_at: nowIso()
      };
    }

    const now = Date.now();
    const o1Items = currency === 'IQD' ? 60000000 : 120 * unit;
    const o2Items = currency === 'IQD' ? 40000000 : 80 * unit;
    const o3Items = currency === 'IQD' ? 85000000 : 150 * unit;

    const order1Id = uuid();
    const order2Id = uuid();
    const order3Id = uuid();

    const ord1 = {
      id: order1Id,
      parent_id: uuid(),
      store_id: store.id,
      store_title: store.title,
      store_slug: store.slug,
      buyer_id: demoBuyerId,
      state: 'PENDING_SELLER',
      version: 1,
      currency,
      items_minor: o1Items,
      delivery_fee_minor: deliveryFee,
      total_minor: o1Items + deliveryFee,
      created_at: new Date(now - 1800000).toISOString(),
      accepted_at: null,
      delivered_at: null,
      delivery: {
        recipient: 'سيف الدين كاظم المحمداوي',
        phone: '+964 771 456 7890',
        country: 'IQ',
        region: 'البصرة',
        city: 'منطقة الجزائر',
        address: 'شارع الجزائر، قرب مول تايم سكوير، بناية النخيل الطابق 2',
        note: 'الاتصال قبل الوصول بنصف ساعة — الدفع نقداً عند الاستلام'
      },
      items: [
        {
          id: uuid(),
          variant_id: uuid(),
          product_id: uuid(),
          title: 'ساعة ذكية ألترا برو مع شاحن لاسلكي',
          variant_label: 'أسود تيتانيوم / 49mm',
          sku: 'SEED-WATCH-01',
          quantity: 1,
          unit_price_minor: o1Items,
          former_minor: Math.round(o1Items * 1.25),
          currency
        }
      ],
      events: [
        { action: 'ORDER_PLACED', state: 'PENDING_SELLER', created_at: new Date(now - 1800000).toISOString() }
      ]
    };

    const ord2 = {
      id: order2Id,
      parent_id: uuid(),
      store_id: store.id,
      store_title: store.title,
      store_slug: store.slug,
      buyer_id: demoBuyerId,
      state: 'PENDING_SELLER',
      version: 1,
      currency,
      items_minor: o2Items,
      delivery_fee_minor: deliveryFee,
      total_minor: o2Items + deliveryFee,
      created_at: new Date(now - 5400000).toISOString(),
      accepted_at: null,
      delivered_at: null,
      delivery: {
        recipient: 'مريم عبد السلام الجبوري',
        phone: '+964 780 654 3210',
        country: 'IQ',
        region: 'بغداد',
        city: 'المنصور',
        address: 'شارع 14 رمضان، مجمع بابل السكني، عمارة 4',
        note: 'التسليم بعد الساعة 4 عصراً'
      },
      items: [
        {
          id: uuid(),
          variant_id: uuid(),
          product_id: uuid(),
          title: 'حقيبة جلدية فاخرة للاستخدام اليومي',
          variant_label: 'بني كلاسيك',
          sku: 'SEED-BAG-02',
          quantity: 1,
          unit_price_minor: o2Items,
          former_minor: null,
          currency
        }
      ],
      events: [
        { action: 'ORDER_PLACED', state: 'PENDING_SELLER', created_at: new Date(now - 5400000).toISOString() }
      ]
    };

    const acceptedAt3 = new Date(now - 172800000).toISOString();
    const deliveredAt3 = new Date(now - 86400000).toISOString();
    const ord3 = {
      id: order3Id,
      parent_id: uuid(),
      store_id: store.id,
      store_title: store.title,
      store_slug: store.slug,
      buyer_id: actorId,
      state: 'DELIVERED',
      version: 4,
      currency,
      items_minor: o3Items,
      delivery_fee_minor: deliveryFee,
      total_minor: o3Items + deliveryFee,
      created_at: new Date(now - 259200000).toISOString(),
      accepted_at: acceptedAt3,
      delivered_at: deliveredAt3,
      delivery: {
        recipient: 'حسن كريم الحسيني',
        phone: '+964 770 888 1122',
        country: 'IQ',
        region: 'أربيل',
        city: 'الإسكان',
        address: 'حي الإسكان، شارع 60 متر، قرب مستشفى رزكاري',
        note: ''
      },
      items: [
        {
          id: uuid(),
          variant_id: uuid(),
          product_id: uuid(),
          title: 'سماعة ألعاب محيطية مع مايكروفون عازل',
          variant_label: 'أسود RGB',
          sku: 'SEED-HEADSET-03',
          quantity: 1,
          unit_price_minor: o3Items,
          former_minor: Math.round(o3Items * 1.15),
          currency
        }
      ],
      events: [
        { action: 'ORDER_PLACED', state: 'PENDING_SELLER', created_at: new Date(now - 259200000).toISOString() },
        { action: 'ACCEPT', state: 'ACCEPTED', created_at: acceptedAt3 },
        { action: 'SHIP', state: 'SHIPPED', created_at: new Date(now - 129600000).toISOString() },
        { action: 'DELIVER', state: 'DELIVERED', created_at: deliveredAt3 }
      ]
    };

    db.orders.unshift(ord1, ord2, ord3);
    db.receipts[order3Id] = {
      receipt_number: uuid(),
      suborder_id: order3Id,
      snapshot: buildReceiptSnapshot(db, ord3, store)
    };

    db.notifications.unshift(
      {
        id: uuid(),
        user_id: actorId,
        suborder_id: order1Id,
        kind: 'PENDING_SELLER',
        body: `طلب جديد وارد لمتجرك (@${store.slug}) — يرجى شحن الرصيد إن لزم ثم قبول الطلب لكشف بيانات التوصيل.`,
        created_at: new Date(now - 1800000).toISOString(),
        read_at: null
      },
      {
        id: uuid(),
        user_id: actorId,
        suborder_id: null,
        kind: 'ADMIN_MESSAGE',
        body: `تم تفعيل متجرك @${store.slug} بنجاح. نسبة الاستقطاع الحالية 5% تُحجز فقط عند قبول الطلب.`,
        created_at: new Date(now - 3600000).toISOString(),
        read_at: null
      }
    );
  }

  function migrateAccountWalletToStore(db, actorId, storeId) {
    const acctKey = 'acct:' + actorId;
    if (db.balances[acctKey]) {
      if (!db.balances[storeId]) db.balances[storeId] = {};
      for (const [cur, row] of Object.entries(db.balances[acctKey])) {
        if (!row || !cur) continue;
        const target = ensureStoreCurrencyBalance(db, storeId, cur);
        target.available_minor += Number(row.available_minor || 0);
        target.reserved_minor += Number(row.reserved_minor || 0);
      }
      delete db.balances[acctKey];
    }
    if (db.finance_accounts[acctKey]) {
      const targetAcct = db.finance_accounts[storeId] || (db.finance_accounts[storeId] = { store_id: storeId, frozen: false, version: 1, bank: {} });
      if (db.finance_accounts[acctKey].frozen) targetAcct.frozen = true;
      delete db.finance_accounts[acctKey];
    }
    for (const row of db.ledger) {
      if (row.store_id === acctKey) row.store_id = storeId;
    }
    for (const row of db.topups) {
      if (row.store_id === acctKey) row.store_id = storeId;
    }
  }

  function syncActorAndStore(db, localSession, stateSnapshot) {
    const profile = localSession?.profile || stateSnapshot?.profile || {};
    const identity = localSession?.identity || stateSnapshot?.identity || {};
    const rawId = profile.id || identity.id || profile.username || identity.email || 'local-guest';
    const actorId = stableUuid(rawId);
    const uname = (profile.username || ('user_' + actorId.slice(0, 8))).toLowerCase();

    const existingUser = db.users[actorId];

    db.users[actorId] = {
      id: actorId,
      username: uname,
      display_name: profile.display_name || identity.name || existingUser?.display_name || 'مستخدم BEMO',
      email: profile.email || identity.email || existingUser?.email || '',
      phone: profile.phone !== undefined ? profile.phone : (existingUser?.phone || ''),
      country: profile.country !== undefined ? profile.country : (existingUser?.country || 'العراق (Iraq)'),
      city: profile.city !== undefined ? profile.city : (existingUser?.city || ''),
      address: profile.address !== undefined ? profile.address : (existingUser?.address || ''),
      locale: profile.locale || existingUser?.locale || 'ar',
      avatar_path: profile.avatar_path !== undefined ? profile.avatar_path : (existingUser?.avatar_path || null),
      cover_path: profile.cover_path !== undefined ? profile.cover_path : (existingUser?.cover_path || null),
      status: existingUser?.status || 'ACTIVE',
      roles: existingUser?.roles || ['superadmin', 'support'],
      created_at: existingUser?.created_at || nowIso(),
      updated_at: profile.updated_at || existingUser?.updated_at || nowIso()
    };

    let sessStore = localSession?.store || stateSnapshot?.store || null;
    if (!sessStore) {
      sessStore = Object.values(db.stores).find(s => s.owner_user_id === actorId) || null;
    }

    let store = null;
    if (sessStore) {
      const storeId = UUID_RE.test(String(sessStore.id || ''))
        ? sessStore.id
        : (Object.values(db.stores).find(s => s.slug === sessStore.slug)?.id || stableUuid('store:' + (sessStore.slug || actorId)));
      const curStore = db.stores[storeId];
      const prevOwnerId = curStore?.owner_user_id;
      store = {
        id: storeId,
        owner_user_id: actorId,
        slug: sessStore.slug || curStore?.slug || ('store-' + storeId.slice(0, 6)),
        title: curStore?.title || sessStore.title || 'متجر BEMO',
        description: curStore?.description ?? (sessStore.description || ''),
        location_label: curStore?.location_label ?? (sessStore.location_label || 'بغداد، العراق'),
        headline: curStore?.headline ?? (sessStore.headline || 'متجر مستقل على منصة BEMO · دفع عند الاستلام'),
        legal_name: curStore?.legal_name ?? (sessStore.legal_name || ''),
        phone: curStore?.phone ?? (sessStore.phone || ''),
        address: curStore?.address ?? (sessStore.address || ''),
        identity_path: curStore?.identity_path ?? (sessStore.identity_path || null),
        logo_path: curStore?.logo_path ?? (sessStore.logo_path || null),
        cover_path: curStore?.cover_path ?? (sessStore.cover_path || null),
        status: curStore?.status || sessStore.status || 'ACTIVE',
        verified: Boolean(curStore?.verified),
        profile_version: curStore?.profile_version || 1,
        created_at: curStore?.created_at || sessStore.created_at || nowIso(),
        updated_at: curStore?.updated_at || nowIso()
      };
      db.stores[storeId] = store;

      // Sync ownership of seeded notifications/orders if previously created under an unstable id
      for (const n of db.notifications) {
        if ((prevOwnerId && n.user_id === prevOwnerId) || (n.suborder_id && db.orders.some(o => o.id === n.suborder_id && o.store_id === storeId))) {
          n.user_id = actorId;
        }
      }
      if (prevOwnerId && prevOwnerId !== actorId && !Object.values(db.stores).some(s => s.owner_user_id === prevOwnerId)) {
        delete db.users[prevOwnerId];
      }

      // Sync back corrected UUID & images if session had missing fields
      if (localSession && (!localSession.store || localSession.store.id !== storeId || localSession.store.logo_path !== store.logo_path || localSession.store.cover_path !== store.cover_path)) {
        try {
          const parsed = readJson(SESSION_KEY, null);
          if (parsed && parsed.identity?.id === actorId) {
            parsed.store = {
              ...(parsed.store || {}),
              id: store.id,
              slug: store.slug,
              title: store.title,
              description: store.description,
              legal_name: store.legal_name,
              phone: store.phone,
              address: store.address,
              logo_path: store.logo_path,
              cover_path: store.cover_path,
              status: store.status
            };
            writeJson(SESSION_KEY, parsed);
          }
        } catch (_) {}
      }

      if (!db.store_settings[storeId]) {
        db.store_settings[storeId] = { currency: 'IQD', delivery_fee_minor: 5000000, version: 1, updated_at: nowIso() };
      }
      if (!db.finance_accounts[storeId]) {
        db.finance_accounts[storeId] = {
          store_id: storeId,
          frozen: false,
          version: 1,
          bank: { bank_name: '', beneficiary: '', account_number: '', iban: '', card_last4: '', notes: '' }
        };
      }
      migrateAccountWalletToStore(db, actorId, storeId);
      if (!db.balances[storeId]) {
        db.balances[storeId] = { [db.store_settings[storeId].currency || 'IQD']: { available_minor: 0, reserved_minor: 0, currency: db.store_settings[storeId].currency || 'IQD' } };
      }
      if (!db.delivery_configs[storeId]) {
        db.delivery_configs[storeId] = { store_id: storeId, version: 0, currency: db.store_settings[storeId].currency, rules: [] };
      }
      seedStoreOrdersIfNeeded(db, store, actorId);
    } else {
      ensureStoreCurrencyBalance(db, 'acct:' + actorId, 'IQD');
      if (!db.finance_accounts['acct:' + actorId]) {
        db.finance_accounts['acct:' + actorId] = { store_id: 'acct:' + actorId, frozen: false, version: 1, bank: {} };
      }
    }

    return { actor: db.users[actorId], store };
  }

  function requireStore(db, ctx) {
    if (!ctx.store || ctx.store.status !== 'ACTIVE') throw { code: 'STORE_UNAVAILABLE' };
    return ctx.store;
  }

  function buildReceiptSnapshot(db, o, storeObj) {
    const s = storeObj || db.stores[o.store_id] || { title: o.store_title, slug: o.store_slug || 'store', logo_path: null };
    return {
      id: o.id,
      parent_id: o.parent_id || o.id,
      store_id: o.store_id,
      store_title: s.title || o.store_title,
      store_slug: s.slug || o.store_slug || 'store',
      logo_path: s.logo_path || null,
      currency: o.currency,
      items_minor: o.items_minor,
      delivery_fee_minor: o.delivery_fee_minor,
      total_minor: o.total_minor,
      created_at: o.created_at,
      accepted_at: o.accepted_at,
      delivered_at: o.delivered_at,
      state: o.state,
      delivery: { ...(o.delivery || {}) },
      items: (o.items || []).map(it => ({
        title: it.title,
        variant_label: it.variant_label || '',
        sku: it.sku || '',
        former_minor: it.former_minor || null,
        quantity: it.quantity,
        unit_price_minor: it.unit_price_minor
      }))
    };
  }

  function projectOrder(o, includeDetails) {
    return {
      id: o.id,
      parent_id: o.parent_id || o.id,
      store_id: o.store_id,
      store_title: o.store_title,
      state: o.state,
      version: o.version,
      currency: o.currency,
      items_minor: o.items_minor,
      delivery_fee_minor: o.delivery_fee_minor,
      total_minor: o.total_minor,
      created_at: o.created_at,
      accepted_at: o.accepted_at,
      delivered_at: o.delivered_at,
      country: includeDetails ? o.delivery?.country : null,
      region: includeDetails ? o.delivery?.region : null,
      delivery: includeDetails ? { ...(o.delivery || {}) } : null,
      items: (o.items || []).map(it => ({ ...it })),
      events: (o.events || []).map(ev => ({ ...ev }))
    };
  }

  function calculateCommissionHold(db, order) {
    if (!db.commission.enabled) return 0;
    let totalHold = 0;
    for (const item of order.items || []) {
      const rule = db.commission_rules.find(r => r.product_id === item.product_id && r.currency === order.currency);
      const bps = rule ? rule.basis_points : db.commission.basis_points;
      const fixed = rule ? (rule.fixed_minor || 0) : 0;
      const lineMinor = (item.unit_price_minor || 0) * (item.quantity || 1);
      totalHold += Math.round((lineMinor * bps) / 10000) + fixed * (item.quantity || 1);
    }
    return totalHold;
  }

  function ensureStoreCurrencyBalance(db, storeId, currency) {
    if (!db.balances[storeId]) db.balances[storeId] = {};
    if (!db.balances[storeId][currency]) {
      db.balances[storeId][currency] = { available_minor: 0, reserved_minor: 0, currency };
    }
    return db.balances[storeId][currency];
  }

  function projectStoreProducts(db, storeId, limit = 24, offset = 0) {
    const products = Object.values(db.products)
      .filter(p => p.store_id === storeId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const slice = products.slice(offset, offset + limit).map(p => ({
      ...p,
      variants: Object.values(db.variants)
        .filter(v => v.product_id === p.id)
        .sort((a, b) => a.sku.localeCompare(b.sku))
        .map(v => {
          const sp = db.stock[v.id] || { stock_on_hand: 0, version: 1 };
          return { ...v, stock_on_hand: sp.stock_on_hand, stock_version: sp.version };
        })
    }));
    return {
      store: { ...db.stores[storeId] },
      settings: db.store_settings[storeId] ? { ...db.store_settings[storeId] } : null,
      products: slice,
      currencies: CURRENCIES,
      total: products.length
    };
  }

  function projectPublicProduct(db, p) {
    const store = db.stores[p.store_id];
    const settings = db.store_settings[p.store_id];
    if (!store || store.status !== 'ACTIVE' || !settings) return null;
    const variants = Object.values(db.variants)
      .filter(v => v.product_id === p.id && v.active && v.currency === settings.currency)
      .map(v => ({
        id: v.id,
        label: v.label || '',
        price_minor: v.price_minor,
        former_minor: v.former_minor || null,
        offer_title: v.offer_title || null,
        currency: v.currency,
        stock_on_hand: db.stock[v.id]?.stock_on_hand ?? 0
      }));
    const media = Object.values(db.media)
      .filter(m => m.product_id === p.id && m.status === 'READY')
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map(m => ({ storage_key: m.storage_key, alt_text: m.alt_text }));
    return {
      id: p.id,
      store_id: p.store_id,
      title: p.title,
      description: p.description,
      category: VALID_CATEGORIES.includes(p.category) ? p.category : 'other',
      store_title: store.title,
      store_slug: store.slug,
      currency: settings.currency,
      delivery_fee_minor: settings.delivery_fee_minor,
      media,
      variants
    };
  }

  function syncStoreSessionTitleDesc(store) {
    try {
      const parsed = readJson(SESSION_KEY, null);
      if (parsed && parsed.store && parsed.store.id === store.id) {
        parsed.store.title = store.title;
        parsed.store.description = store.description;
        parsed.store.slug = store.slug;
        parsed.store.logo_path = store.logo_path ?? parsed.store.logo_path ?? null;
        parsed.store.cover_path = store.cover_path ?? parsed.store.cover_path ?? null;
        writeJson(SESSION_KEY, parsed);
      }
    } catch (_) {}
  }

  function resolveWalletEntity(db, ctx) {
    if (ctx.store) {
      const cur = db.store_settings[ctx.store.id]?.currency || 'IQD';
      return {
        id: ctx.store.id,
        slug: ctx.store.slug,
        title: ctx.store.title,
        defaultCurrency: cur,
        isStore: true
      };
    }
    return {
      id: 'acct:' + ctx.actor.id,
      slug: ctx.actor.username || ('user_' + ctx.actor.id.slice(0, 6)),
      title: ctx.actor.display_name || ctx.actor.username || 'حساب شخصي',
      defaultCurrency: 'IQD',
      isStore: false
    };
  }

  function resolveAdminWalletTarget(db, rawSid) {
    const sid = String(rawSid || '').trim();
    if (!sid) return null;
    if (db.stores[sid]) return sid;
    const clean = sid.replace(/^@/, '').toLowerCase();
    const byStoreSlug = Object.values(db.stores).find(s => s.slug?.toLowerCase() === clean || s.id === sid);
    if (byStoreSlug) return byStoreSlug.id;
    if (sid.startsWith('acct:')) {
      const uid = sid.slice(5);
      if (db.users[uid]) return sid;
    }
    const byUser = Object.values(db.users).find(u => u.id === sid || u.username?.toLowerCase() === clean);
    if (byUser) {
      const ownedStore = Object.values(db.stores).find(s => s.owner_user_id === byUser.id);
      return ownedStore ? ownedStore.id : ('acct:' + byUser.id);
    }
    return null;
  }

  function listAdminWalletTargets(db) {
    const stores = Object.values(db.stores || {});
    const storeOwners = new Set(stores.map(s => s.owner_user_id));
    const list = stores.map(s => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
      kind: 'store',
      status: s.status || 'ACTIVE',
      frozen: Boolean(db.finance_accounts[s.id]?.frozen),
      currency: db.store_settings[s.id]?.currency || 'IQD'
    }));
    for (const u of Object.values(db.users || {})) {
      if (!u || !u.id || storeOwners.has(u.id)) continue;
      const wid = 'acct:' + u.id;
      list.push({
        id: wid,
        slug: u.username || ('user_' + u.id.slice(0, 6)),
        title: `${u.display_name || u.username} (حساب شخصي)`,
        kind: 'account',
        status: u.status || 'ACTIVE',
        frozen: Boolean(db.finance_accounts[wid]?.frozen),
        currency: 'IQD'
      });
    }
    return list;
  }

  async function request(name, args = {}, localSession = null, stateSnapshot = null) {
    const db = loadDb();
    try {
      const ctx = syncActorAndStore(db, localSession, stateSnapshot);
      const actor = ctx.actor;
      const store = ctx.store;

      // 1. Access, Account & Store Registration
      if (name === 'bemo_workspace_access') {
        saveDb(db);
        return ok({
          seller: Boolean(store && store.status === 'ACTIVE'),
          support: true,
          admin: true
        });
      }

      if (name === 'bemo_save_account_profile') {
        const nextUsername = String(args.username || actor.username || '').trim().toLowerCase().replace(/^@/, '');
        const nextName = String(args.display_name || '').trim();
        const nextEmail = String(args.email !== undefined ? args.email : (actor.email || '')).trim().toLowerCase();
        const nextPhone = String(args.phone !== undefined ? args.phone : (actor.phone || '')).trim();
        const nextCountry = String(args.country !== undefined ? args.country : (actor.country || 'العراق (Iraq)')).trim();
        const nextCity = String(args.city !== undefined ? args.city : (actor.city || '')).trim();
        const nextAddress = String(args.address !== undefined ? args.address : (actor.address || '')).trim();
        const nextLocale = ['ar', 'en'].includes(args.locale) ? args.locale : (actor.locale || 'ar');

        if (!nextName || nextName.length > 80) return fail('PROFILE_INVALID');
        if (nextUsername && !/^[a-z0-9_.-]{3,32}$/.test(nextUsername)) return fail('PROFILE_INVALID');
        if (nextUsername && Object.values(db.users).some(u => u && u.id !== actor.id && u.username?.toLowerCase() === nextUsername)) {
          return fail('SLUG_TAKEN');
        }
        if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) return fail('PROFILE_INVALID');
        if (nextEmail && Object.values(db.users).some(u => u && u.id !== actor.id && u.email?.toLowerCase() === nextEmail)) {
          return fail('EMAIL_CONFLICT');
        }

        actor.username = nextUsername || actor.username;
        actor.display_name = nextName;
        if (nextEmail) actor.email = nextEmail;
        actor.phone = nextPhone;
        actor.country = nextCountry;
        actor.city = nextCity;
        actor.address = nextAddress;
        actor.locale = nextLocale;
        if (args.avatar_path !== undefined) actor.avatar_path = args.avatar_path;
        if (args.cover_path !== undefined) actor.cover_path = args.cover_path;
        actor.updated_at = nowIso();
        db.users[actor.id] = actor;

        if (nextAddress && nextPhone) {
          const list = Array.isArray(db.addresses[actor.id]) ? db.addresses[actor.id] : (db.addresses[actor.id] = []);
          const existingIdx = list.findIndex(a => a.is_primary);
          const addrObj = {
            id: existingIdx >= 0 ? list[existingIdx].id : stableUuid('primary-addr:' + actor.id),
            label: nextLocale === 'ar' ? 'العنوان الأساسي المثبت' : 'Primary Saved Address',
            is_primary: true,
            version: existingIdx >= 0 ? (list[existingIdx].version || 1) + 1 : 1,
            delivery: {
              recipient: nextName,
              phone: nextPhone,
              country: nextCountry,
              region: nextCity,
              city: nextCity,
              address: nextAddress,
              note: ''
            }
          };
          if (existingIdx >= 0) list[existingIdx] = addrObj;
          else list.unshift(addrObj);
        }

        saveDb(db);
        return ok({ user: { ...actor }, addresses: db.addresses[actor.id] || [] });
      }

      if (name === 'bemo_register_local_store') {
        const title = String(args.title || '').trim();
        const slug = String(args.slug || '').trim().toLowerCase().replace(/^@/, '');
        const description = String(args.description || '').trim();
        if (title.length < 2 || title.length > 80 || !SLUG_RE.test(slug)) return fail('STORE_INVALID');
        if (Object.values(db.stores).some(s => s.owner_user_id !== actor.id && s.slug?.toLowerCase() === slug)) {
          return fail('SLUG_TAKEN');
        }
        if (Object.values(db.stores).some(s => s.owner_user_id !== actor.id && s.title?.toLowerCase() === title.toLowerCase())) {
          return fail('TITLE_TAKEN');
        }
        const storeId = Object.values(db.stores).find(s => s.owner_user_id === actor.id)?.id || stableUuid('store:' + slug);
        const cur = db.stores[storeId] || {};
        const reg = args.registration || {};
        const newStore = {
          id: storeId,
          owner_user_id: actor.id,
          slug,
          title,
          description,
          location_label: cur.location_label || reg.address || actor.city || 'بغداد، العراق',
          headline: cur.headline || 'متجر مستقل على منصة BEMO · دفع عند الاستلام',
          legal_name: reg.legal_name || cur.legal_name || '',
          phone: reg.phone || cur.phone || actor.phone || '',
          address: reg.address || cur.address || actor.address || '',
          identity_path: reg.identity_path || cur.identity_path || null,
          logo_path: reg.logo_path !== undefined ? reg.logo_path : (cur.logo_path || null),
          cover_path: reg.cover_path !== undefined ? reg.cover_path : (cur.cover_path || null),
          status: 'ACTIVE',
          verified: Boolean(cur.verified),
          profile_version: (cur.profile_version || 0) + 1,
          created_at: cur.created_at || nowIso(),
          updated_at: nowIso()
        };
        db.stores[storeId] = newStore;
        if (!db.store_settings[storeId]) {
          db.store_settings[storeId] = { currency: 'IQD', delivery_fee_minor: 5000000, version: 1, updated_at: nowIso() };
        }
        if (!db.finance_accounts[storeId]) {
          db.finance_accounts[storeId] = { store_id: storeId, frozen: false, version: 1, bank: {} };
        }
        migrateAccountWalletToStore(db, actor.id, storeId);
        ensureStoreCurrencyBalance(db, storeId, db.store_settings[storeId].currency || 'IQD');
        if (!db.delivery_configs[storeId]) {
          db.delivery_configs[storeId] = { store_id: storeId, version: 0, currency: db.store_settings[storeId].currency, rules: [] };
        }
        saveDb(db);
        return ok({ store: { ...newStore } });
      }

      // 2. Store Profile & Delivery Regions
      if (name === 'bemo_store_workspace') {
        const s = requireStore(db, ctx);
        const ss = db.store_settings[s.id];
        saveDb(db);
        return ok({
          id: s.id,
          slug: s.slug,
          title: s.title,
          description: s.description,
          location_label: s.location_label || '',
          headline: s.headline || '',
          profile_version: s.profile_version || 1,
          logo_path: s.logo_path || null,
          cover_path: s.cover_path || null,
          currency: ss?.currency || 'IQD',
          delivery_fee_minor: ss?.delivery_fee_minor ?? 0
        });
      }

      if (name === 'bemo_save_store_profile' || name === 'bemo_publish_store_profile') {
        const s = requireStore(db, ctx);
        const title = String(args.title || '').trim();
        const description = String(args.description || '').trim();
        const location_label = String(args.location_label || '').trim();
        const headline = String(args.headline || '').trim();
        if (title.length < 2 || title.length > 80 || description.length > 2000 || location_label.length > 160 || headline.length > 160) {
          return fail('STORE_PROFILE_INVALID');
        }
        if (args.expected_version != null && Number(args.expected_version) !== s.profile_version) {
          return fail('VERSION_CONFLICT');
        }
        if (Object.values(db.stores).some(x => x.id !== s.id && x.title.toLowerCase() === title.toLowerCase())) {
          return fail('TITLE_TAKEN');
        }
        s.title = title;
        s.description = description;
        s.location_label = location_label;
        s.headline = headline;
        if (args.images && typeof args.images === 'object') {
          if ('logo' in args.images) s.logo_path = args.images.logo;
          if ('cover' in args.images) s.cover_path = args.images.cover;
        }
        s.profile_version += 1;
        s.updated_at = nowIso();
        syncStoreSessionTitleDesc(s);
        saveDb(db);
        return ok({
          id: s.id,
          slug: s.slug,
          title: s.title,
          description: s.description,
          location_label: s.location_label,
          headline: s.headline,
          profile_version: s.profile_version,
          logo_path: s.logo_path || null,
          cover_path: s.cover_path || null,
          currency: db.store_settings[s.id]?.currency || 'IQD',
          delivery_fee_minor: db.store_settings[s.id]?.delivery_fee_minor ?? 0
        });
      }

      if (name === 'bemo_delivery_workspace') {
        const s = requireStore(db, ctx);
        const ss = db.store_settings[s.id];
        if (!ss) return fail('SETTINGS_REQUIRED');
        const cfg = db.delivery_configs[s.id] || { version: 0, currency: ss.currency, rules: [] };
        saveDb(db);
        return ok({
          version: cfg.version || 0,
          currency: ss.currency,
          rules: cfg.rules || [],
          configured_currency: cfg.currency || ss.currency,
          minor_digits: MINOR_DIGITS[ss.currency] ?? 2,
          checkout_active: (cfg.rules || []).length > 0
        });
      }

      if (name === 'bemo_save_delivery_regions') {
        const s = requireStore(db, ctx);
        const ss = db.store_settings[s.id];
        if (!ss) return fail('SETTINGS_REQUIRED');
        const cfg = db.delivery_configs[s.id] || { store_id: s.id, version: 0, currency: ss.currency, rules: [] };
        if (Number(args.expected_version) !== (cfg.version || 0)) return fail('VERSION_CONFLICT');
        const rules = Array.isArray(args.rules) ? args.rules : null;
        if (!rules || rules.length > 100) return fail('DELIVERY_INVALID');
        const seen = new Set();
        const normalized = [];
        for (const r of rules) {
          const country = String(r.country || '').trim().toUpperCase();
          const region = String(r.region || '').trim().toLowerCase();
          const label = String(r.label || (region === '*' ? country : region)).trim();
          const fee_minor = Number(r.fee_minor);
          const min_days = Number(r.min_days);
          const max_days = Number(r.max_days);
          if (!/^[A-Z]{2}$/.test(country) || region.length < 1 || region.length > 120 || !Number.isInteger(fee_minor) || fee_minor < 0 || !Number.isInteger(min_days) || !Number.isInteger(max_days) || min_days < 0 || min_days > max_days || max_days > 365) {
            return fail('DELIVERY_INVALID');
          }
          const k = country + ':' + region;
          if (seen.has(k)) return fail('DELIVERY_DUPLICATE');
          seen.add(k);
          normalized.push({ country, region, label, fee_minor, min_days, max_days });
        }
        cfg.version = (cfg.version || 0) + 1;
        cfg.currency = ss.currency;
        cfg.rules = normalized;
        db.delivery_configs[s.id] = cfg;
        saveDb(db);
        return ok({
          version: cfg.version,
          currency: ss.currency,
          rules: cfg.rules,
          configured_currency: ss.currency,
          minor_digits: MINOR_DIGITS[ss.currency] ?? 2,
          checkout_active: normalized.length > 0
        });
      }

      // 3. Seller Dashboard
      if (name === 'bemo_seller_dashboard') {
        const s = requireStore(db, ctx);
        const storeProducts = Object.values(db.products).filter(p => p.store_id === s.id);
        const activeCount = storeProducts.filter(p => p.status === 'ACTIVE').length;
        const draftCount = storeProducts.filter(p => p.status === 'DRAFT').length;
        let lowStock = 0;
        for (const p of storeProducts.filter(x => x.status === 'ACTIVE')) {
          const vars = Object.values(db.variants).filter(v => v.product_id === p.id && v.active);
          if (vars.some(v => (db.stock[v.id]?.stock_on_hand ?? 0) <= 5)) lowStock += 1;
        }
        const storeOrders = db.orders
          .filter(o => o.store_id === s.id)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        const pendingCount = storeOrders.filter(o => ['PENDING_SELLER', 'ESCALATED_TO_SUPPORT'].includes(o.state)).length;
        const byCur = {};
        for (const o of storeOrders.filter(x => x.state === 'DELIVERED')) {
          byCur[o.currency] = (byCur[o.currency] || 0) + o.total_minor;
        }
        const cod_by_currency = Object.entries(byCur).map(([currency, total_minor]) => ({ currency, total_minor }));
        const primaryCur = db.store_settings[s.id]?.currency || 'IQD';
        const salesMinor = byCur[primaryCur] || 0;
        const sales_total = Math.round(salesMinor / minorUnitScale(primaryCur));

        const trend = [];
        for (let i = 13; i >= 0; i--) {
          const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
          const cnt = storeOrders.filter(o => String(o.created_at).slice(0, 10) === d).length;
          trend.push({ day: d, orders: cnt });
        }
        saveDb(db);
        return ok({
          store: { ...s },
          products: activeCount,
          drafts: draftCount,
          pending: pendingCount,
          orders: storeOrders.length,
          low_stock: lowStock,
          sales_total,
          cod_by_currency,
          trend,
          recent_orders: storeOrders.slice(0, 6).map(o => ({
            id: o.id,
            state: o.state,
            currency: o.currency,
            total_minor: o.total_minor,
            created_at: o.created_at
          }))
        });
      }

      // 4. Merchant Catalog CRUD, Variants, Stock & Media
      if (name === 'bemo_merchant_catalog') {
        const s = requireStore(db, ctx);
        const limit = Number(args.limit_count ?? 24);
        const offset = Number(args.offset_count ?? 0);
        saveDb(db);
        return ok(projectStoreProducts(db, s.id, limit, offset));
      }

      if (name === 'bemo_save_store_settings') {
        const s = requireStore(db, ctx);
        const fee = Number(args.fee);
        const currency = String(args.currency_code || '').toUpperCase();
        const expected = Number(args.expected_version ?? 0);
        if (!Number.isInteger(fee) || fee < 0 || fee > 999999999999 || !CURRENCIES.some(c => c.code === currency)) {
          return fail('SETTINGS_INVALID');
        }
        const cur = db.store_settings[s.id];
        if ((cur?.version || 0) !== expected) return fail('VERSION_CONFLICT');
        const hasVariants = Object.values(db.variants).some(v => v.store_id === s.id);
        if (cur && cur.currency !== currency && hasVariants) return fail('CURRENCY_LOCKED');
        const next = {
          currency,
          delivery_fee_minor: fee,
          version: (cur?.version || 0) + 1,
          updated_at: nowIso()
        };
        db.store_settings[s.id] = next;
        ensureStoreCurrencyBalance(db, s.id, currency);
        saveDb(db);
        return ok({ ...next });
      }

      if (name === 'bemo_save_product') {
        const s = requireStore(db, ctx);
        const title = String(args.title || '').trim();
        const description = String(args.description || '').trim();
        const category = String(args.category || 'other').trim();
        const expected = Number(args.expected_version ?? 0);
        if (title.length < 5 || title.length > 160 || description.length < 20 || description.length > 8000 || !VALID_CATEGORIES.includes(category)) {
          return fail('PRODUCT_INVALID');
        }
        const pid = UUID_RE.test(String(args.product_id || '')) ? args.product_id : uuid();
        const existing = db.products[pid];
        if (!existing) {
          if (expected !== 0) return fail('VERSION_CONFLICT');
          const created = {
            id: pid,
            store_id: s.id,
            title,
            description,
            category,
            status: 'DRAFT',
            version: 1,
            created_at: nowIso(),
            updated_at: nowIso()
          };
          db.products[pid] = created;
          saveDb(db);
          return ok({ ...created });
        }
        if (existing.store_id !== s.id || ['SUSPENDED', 'ARCHIVED'].includes(existing.status)) return fail('PRODUCT_UNAVAILABLE');
        if (expected === 0 && existing.version === 1 && existing.title === title && existing.description === description && existing.category === category) {
          return ok({ ...existing });
        }
        if (existing.version !== expected) return fail('VERSION_CONFLICT');
        existing.title = title;
        existing.description = description;
        existing.category = category;
        existing.version += 1;
        existing.updated_at = nowIso();
        saveDb(db);
        return ok({ ...existing });
      }

      if (name === 'bemo_save_variant' || name === 'bemo_save_priced_variant') {
        const s = requireStore(db, ctx);
        const ss = db.store_settings[s.id];
        if (!ss) return fail('SETTINGS_REQUIRED');
        const p = db.products[args.product_id];
        if (!p || p.store_id !== s.id || ['SUSPENDED', 'ARCHIVED'].includes(p.status)) return fail('PRODUCT_UNAVAILABLE');
        const sku = String(args.sku || '').trim();
        const label = String(args.label || '');
        const price_minor = Number(args.price_minor);
        const enabled = Boolean(args.enabled);
        const expected = Number(args.expected_version ?? 0);
        const former = args.former != null && args.former !== '' ? Number(args.former) : null;
        const offer = args.offer ? String(args.offer).trim() : null;
        if (sku.length < 1 || sku.length > 64 || label.length > 120 || !Number.isInteger(price_minor) || price_minor < 1 || price_minor > 999999999999) {
          return fail('VARIANT_INVALID');
        }
        if (former !== null && (!Number.isInteger(former) || former <= price_minor || former > 999999999999)) {
          return fail('VARIANT_INVALID');
        }
        if (offer && offer.length > 100) return fail('VARIANT_INVALID');

        const vid = UUID_RE.test(String(args.variant_id || '')) ? args.variant_id : uuid();
        const existing = db.variants[vid];

        if (!enabled && p.status === 'ACTIVE' && !Object.values(db.variants).some(v => v.product_id === p.id && v.active && v.id !== vid)) {
          return fail('VARIANT_REQUIRED');
        }
        if (Object.values(db.variants).some(v => v.store_id === s.id && v.sku === sku && v.id !== vid)) {
          return fail('SKU_TAKEN');
        }

        if (!existing) {
          if (expected !== 0) return fail('VERSION_CONFLICT');
          const count = Object.values(db.variants).filter(v => v.product_id === p.id).length;
          if (count >= 100) return fail('VARIANT_LIMIT');
          const created = {
            id: vid,
            product_id: p.id,
            store_id: s.id,
            sku,
            label,
            price_minor,
            former_minor: former,
            offer_title: offer,
            currency: ss.currency,
            active: enabled,
            version: 1
          };
          db.variants[vid] = created;
          db.stock[vid] = { variant_id: vid, store_id: s.id, stock_on_hand: 0, version: 1, updated_at: nowIso() };
          saveDb(db);
          return ok({ ...created });
        }

        if (existing.product_id !== p.id || existing.store_id !== s.id) return fail('VARIANT_UNAVAILABLE');
        if (expected === 0 && existing.version === 1 && existing.sku === sku && existing.label === label && existing.price_minor === price_minor && existing.active === enabled) {
          existing.former_minor = former;
          existing.offer_title = offer;
          saveDb(db);
          return ok({ ...existing });
        }
        if (existing.version !== expected) return fail('VERSION_CONFLICT');
        existing.sku = sku;
        existing.label = label;
        existing.price_minor = price_minor;
        existing.former_minor = former;
        existing.offer_title = offer;
        existing.active = enabled;
        existing.version += 1;
        saveDb(db);
        return ok({ ...existing });
      }

      if (name === 'bemo_adjust_stock') {
        const s = requireStore(db, ctx);
        const variant_id = args.variant_id;
        const delta = Number(args.delta);
        const reason = String(args.reason || '').trim();
        const request_id = args.request_id;
        const expected = Number(args.expected_version);
        if (!variant_id || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000000000 || reason.length < 3 || reason.length > 500 || !request_id) {
          return fail('STOCK_INVALID');
        }
        const prev = db.inventory_movements.find(m => m.store_id === s.id && m.request_id === request_id);
        if (prev) {
          if (prev.variant_id !== variant_id || prev.delta !== delta || prev.reason !== reason) return fail('IDEMPOTENCY_CONFLICT');
          return ok({ ...prev });
        }
        const pos = db.stock[variant_id];
        if (!pos || pos.store_id !== s.id) return fail('VARIANT_UNAVAILABLE');
        if (pos.version !== expected) return fail('VERSION_CONFLICT');
        const nextQty = pos.stock_on_hand + delta;
        if (nextQty < 0 || nextQty > 1000000000) return fail('INSUFFICIENT_STOCK');
        const movement = {
          id: uuid(),
          variant_id,
          store_id: s.id,
          actor_user_id: actor.id,
          kind: delta > 0 ? 'MANUAL_ADD' : 'MANUAL_REMOVE',
          delta,
          before_quantity: pos.stock_on_hand,
          after_quantity: nextQty,
          reason,
          request_id,
          created_at: nowIso()
        };
        pos.stock_on_hand = nextQty;
        pos.version += 1;
        pos.updated_at = nowIso();
        db.inventory_movements.unshift(movement);
        saveDb(db);
        return ok({ ...movement });
      }

      if (name === 'bemo_save_listing') {
        const s = requireStore(db, ctx);
        const details = args.details || {};
        const qty = Number(args.qty ?? 0);
        const price = Number(details.price);
        const former = details.former != null && details.former !== '' ? Number(details.former) : null;
        const offer = details.offer ? String(details.offer).trim() : null;
        if (!Number.isInteger(qty) || qty < 0 || qty > 1000000000) return fail('VARIANT_INVALID');
        if (former !== null && (!Number.isInteger(former) || former <= price || former > 999999999999)) return fail('VARIANT_INVALID');
        if (offer && offer.length > 100) return fail('VARIANT_INVALID');

        saveDb(db);
        const prodRes = await request('bemo_save_product', {
          product_id: args.product_id,
          title: details.title,
          description: details.description,
          category: details.category,
          expected_version: Number(details.version || 0)
        }, localSession, stateSnapshot);
        if (prodRes.error) return prodRes;
        const p = prodRes.data;

        const varRes = await request('bemo_save_priced_variant', {
          product_id: p.id,
          variant_id: args.variant_id,
          sku: details.sku,
          label: details.label || '',
          price_minor: price,
          enabled: true,
          expected_version: 0,
          former,
          offer
        }, localSession, stateSnapshot);
        if (varRes.error) return varRes;
        const v = varRes.data;

        if (qty > 0) {
          const stkRes = await request('bemo_adjust_stock', {
            variant_id: v.id,
            delta: qty,
            reason: 'Initial listing quantity',
            request_id: v.id,
            expected_version: 1
          }, localSession, stateSnapshot);
          if (stkRes.error) return stkRes;
        }
        return ok(p);
      }

      if (name === 'bemo_prepare_media') {
        const s = requireStore(db, ctx);
        const p = db.products[args.product_id];
        if (!p || p.store_id !== s.id || ['SUSPENDED', 'ARCHIVED'].includes(p.status)) return fail('PRODUCT_UNAVAILABLE');
        const mid = UUID_RE.test(String(args.media_id || '')) ? args.media_id : uuid();
        const alt_text = String(args.alt_text || '').trim();
        if (alt_text.length < 1 || alt_text.length > 240) return fail('MEDIA_INVALID');
        const existing = db.media[mid];
        if (existing) {
          if (existing.product_id !== p.id || existing.store_id !== s.id || existing.alt_text !== alt_text || existing.status === 'REMOVED') {
            return fail('IDEMPOTENCY_CONFLICT');
          }
          return ok({ ...existing });
        }
        const curCount = Object.values(db.media).filter(m => m.product_id === p.id && m.status !== 'REMOVED').length;
        if (curCount >= 10) return fail('MEDIA_LIMIT');
        const saved = {
          id: mid,
          product_id: p.id,
          store_id: s.id,
          storage_key: `${s.id}/${p.id}/${mid}.jpg`,
          alt_text,
          status: 'PENDING',
          created_at: nowIso()
        };
        db.media[mid] = saved;
        saveDb(db);
        return ok({ ...saved });
      }

      if (name === 'bemo_finish_media') {
        const s = requireStore(db, ctx);
        const m = db.media[args.media_id];
        if (!m || m.store_id !== s.id) return fail('MEDIA_UNAVAILABLE');
        const p = db.products[m.product_id];
        if (!p || ['SUSPENDED', 'ARCHIVED'].includes(p.status)) return fail('MEDIA_UNAVAILABLE');
        if (args.remove_media) {
          const otherReady = Object.values(db.media).some(x => x.product_id === m.product_id && x.status === 'READY' && x.id !== m.id);
          if (p.status === 'ACTIVE' && !otherReady) return fail('PRODUCT_IMAGE_REQUIRED');
          m.status = 'REMOVED';
        } else {
          const mediaMap = loadMediaStore();
          if (m.status === 'REMOVED' || !mediaMap[m.storage_key]) return fail('MEDIA_UPLOAD_REQUIRED');
          m.status = 'READY';
        }
        saveDb(db);
        window.dispatchEvent(new CustomEvent('bemo:catalog'));
        return ok({ ...m });
      }

      if (name === 'bemo_merchant_media') {
        const s = requireStore(db, ctx);
        const p = db.products[args.product_id];
        if (!p || p.store_id !== s.id) return fail('PRODUCT_UNAVAILABLE');
        const list = Object.values(db.media)
          .filter(m => m.product_id === p.id && m.status !== 'REMOVED')
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
          .map(m => ({ id: m.id, storage_key: m.storage_key, alt_text: m.alt_text, status: m.status }));
        saveDb(db);
        return ok(list);
      }

      if (name === 'bemo_product_status') {
        const s = requireStore(db, ctx);
        const p = db.products[args.product_id];
        if (!p || p.store_id !== s.id || p.status === 'SUSPENDED') return fail('PRODUCT_UNAVAILABLE');
        const newStatus = args.new_status;
        if (!['ACTIVE', 'HIDDEN_BY_OWNER', 'ARCHIVED'].includes(newStatus)) return fail('PRODUCT_INVALID');
        if (p.version !== Number(args.expected_version)) return fail('VERSION_CONFLICT');
        if (p.status === 'ARCHIVED' && newStatus !== 'ARCHIVED') return fail('PRODUCT_UNAVAILABLE');
        if (newStatus === 'ACTIVE') {
          const hasVar = Object.values(db.variants).some(v => v.product_id === p.id && v.active);
          if (!hasVar) return fail('VARIANT_REQUIRED');
          const hasImg = Object.values(db.media).some(m => m.product_id === p.id && m.status === 'READY');
          if (!hasImg) return fail('PRODUCT_IMAGE_REQUIRED');
        }
        if (p.status !== newStatus) {
          p.status = newStatus;
          p.version += 1;
          p.updated_at = nowIso();
        }
        saveDb(db);
        window.dispatchEvent(new CustomEvent('bemo:catalog'));
        return ok({ ...p });
      }

      if (name === 'bemo_delete_product') {
        const s = requireStore(db, ctx);
        const p = db.products[args.product_id];
        if (!p || p.store_id !== s.id) return fail('PRODUCT_UNAVAILABLE');
        if (args.expected_version != null && p.version !== Number(args.expected_version)) return fail('VERSION_CONFLICT');
        delete db.products[p.id];
        for (const v of Object.values(db.variants)) {
          if (v.product_id === p.id) {
            delete db.variants[v.id];
            delete db.stock[v.id];
          }
        }
        const mediaMap = loadMediaStore();
        for (const m of Object.values(db.media)) {
          if (m.product_id === p.id) {
            delete mediaMap[m.storage_key];
            delete db.media[m.id];
          }
        }
        writeJson(MEDIA_KEY, mediaMap);
        saveDb(db);
        window.dispatchEvent(new CustomEvent('bemo:catalog'));
        return ok({ deleted: true, id: p.id });
      }

      // 5. Balance, Commission & Top-ups
      if (name === 'bemo_balance_workspace') {
        const wallet = resolveWalletEntity(db, ctx);
        ensureStoreCurrencyBalance(db, wallet.id, wallet.defaultCurrency);
        const balMap = db.balances[wallet.id] || {};
        const balances = Object.values(balMap).filter(b => b && b.currency);
        const acct = db.finance_accounts[wallet.id] || { frozen: false };
        const txns = db.ledger.filter(t => t.store_id === wallet.id).slice(0, 100);
        saveDb(db);
        return ok({
          version: db.commission.version || 1,
          basis_points: db.commission.basis_points ?? 500,
          enabled: db.commission.enabled !== false,
          frozen: Boolean(acct.frozen),
          wallet_id: wallet.id,
          wallet_scope: wallet.isStore ? 'store' : 'account',
          slug: wallet.slug,
          balances,
          rules: db.commission_rules,
          transactions: txns,
          can_configure: true
        });
      }

      if (name === 'bemo_finance_admin_workspace') {
        const allTargets = listAdminWalletTargets(db);
        const reqTarget = resolveAdminWalletTarget(db, args.target_store);
        const targetId = reqTarget || store?.id || allTargets[0]?.id || null;
        const acct = targetId ? (db.finance_accounts[targetId] || { store_id: targetId, frozen: false, version: 1, bank: {} }) : { frozen: false, version: 1, bank: {} };
        if (targetId) ensureStoreCurrencyBalance(db, targetId, db.store_settings[targetId]?.currency || 'IQD');
        const balances = targetId ? Object.values(db.balances[targetId] || {}) : [];
        const history = targetId ? db.ledger.filter(t => t.store_id === targetId).slice(0, 50) : [];
        saveDb(db);
        return ok({
          stores: allTargets,
          account: { ...acct, bank: { ...(acct.bank || {}) } },
          balances,
          history
        });
      }

      if (name === 'bemo_save_commission_rule') {
        const product_id = args.product_id || null;
        const basis_points = Number(args.basis_points);
        const fixed_minor = Number(args.fixed_minor ?? 0);
        const currency = args.currency || null;
        const reason = String(args.reason || '').trim();
        if (!Number.isInteger(basis_points) || basis_points < 0 || basis_points > 5000 || !Number.isInteger(fixed_minor) || fixed_minor < 0 || reason.length < 3) {
          return fail('RULE_INVALID');
        }
        if (!product_id) {
          if (args.expected_version != null && Number(args.expected_version) !== (db.commission.version || 1)) {
            return fail('VERSION_CONFLICT');
          }
          db.commission.basis_points = basis_points;
          db.commission.enabled = true;
          db.commission.version = (db.commission.version || 1) + 1;
          db.admin_log.unshift({ id: uuid(), title: 'تحديث نسبة الاستقطاع العامة', status: `${basis_points / 100}%`, detail: reason, related: null, created_at: nowIso() });
        } else {
          if (!UUID_RE.test(product_id) || !currency || !CURRENCIES.some(c => c.code === currency)) return fail('RULE_INVALID');
          const idx = db.commission_rules.findIndex(r => r.product_id === product_id);
          const curVer = idx >= 0 ? (db.commission_rules[idx].version || 1) : 0;
          if (args.expected_version != null && Number(args.expected_version) !== curVer) return fail('VERSION_CONFLICT');
          const nextRule = { product_id, basis_points, fixed_minor, currency, note: reason, version: curVer + 1 };
          if (idx >= 0) db.commission_rules[idx] = nextRule;
          else db.commission_rules.push(nextRule);
        }
        saveDb(db);
        return ok({ saved: true });
      }

      if (name === 'bemo_finance_admin_action') {
        const action = args.action;
        const reason = String(args.reason || '').trim();
        const request_id = args.request_id || uuid();
        const payload = args.payload || {};
        if (reason.length < 3) return fail('FINANCE_INVALID');

        if (action === 'PAUSE') {
          db.commission.enabled = !db.commission.enabled;
          db.commission.version += 1;
          db.admin_log.unshift({ id: uuid(), title: db.commission.enabled ? 'تفعيل الاستقطاع' : 'إيقاف الاستقطاع مؤقتاً', status: 'FINANCE_PAUSE', detail: reason, related: null, created_at: nowIso() });
          saveDb(db);
          return ok({ enabled: db.commission.enabled });
        }

        let sid = resolveAdminWalletTarget(db, args.store_id);
        if (!sid) {
          sid = resolveWalletEntity(db, ctx).id;
        }
        if (!sid || (!db.stores[sid] && !(sid.startsWith('acct:') && db.users[sid.slice(5)]))) return fail('STORE_UNAVAILABLE');
        const acct = db.finance_accounts[sid] || (db.finance_accounts[sid] = { store_id: sid, frozen: false, version: 1, bank: {} });

        if (action === 'CREDIT' || action === 'ADJUST_DOWN') {
          const amount_minor = Number(payload.amount_minor);
          const currency = String(payload.currency || '').toUpperCase();
          const reference = String(payload.reference || '').trim();
          if (!Number.isInteger(amount_minor) || amount_minor <= 0 || !CURRENCIES.some(c => c.code === currency) || reference.length < 2) {
            return fail('FINANCE_INVALID');
          }
          const dup = db.ledger.find(t => t.request_id === request_id);
          if (dup) {
            if (dup.store_id !== sid || dup.kind !== action || Math.abs(dup.available_delta) !== amount_minor) return fail('REQUEST_CONFLICT');
            return ok(dup);
          }
          const bal = ensureStoreCurrencyBalance(db, sid, currency);
          if (action === 'ADJUST_DOWN' && bal.available_minor < amount_minor) {
            return fail('BALANCE_INSUFFICIENT');
          }
          bal.available_minor += action === 'CREDIT' ? amount_minor : -amount_minor;
          const entry = {
            id: uuid(),
            store_id: sid,
            kind: action,
            available_delta: action === 'CREDIT' ? amount_minor : -amount_minor,
            currency,
            reference,
            reason,
            suborder_id: null,
            request_id,
            created_at: nowIso()
          };
          db.ledger.unshift(entry);
          saveDb(db);
          return ok(entry);
        }

        if (action === 'FREEZE' || action === 'UNFREEZE') {
          acct.frozen = action === 'FREEZE';
          acct.version += 1;
          db.ledger.unshift({
            id: uuid(),
            store_id: sid,
            kind: action === 'FREEZE' ? 'ADJUST_DOWN' : 'CREDIT',
            available_delta: 0,
            currency: db.store_settings[sid]?.currency || 'IQD',
            reference: action,
            reason,
            suborder_id: null,
            created_at: nowIso()
          });
          saveDb(db);
          return ok({ frozen: acct.frozen });
        }

        if (action === 'BANK') {
          if (payload.version != null && Number(payload.version) !== acct.version) return fail('VERSION_CONFLICT');
          acct.bank = {
            bank_name: String(payload.bank_name || ''),
            beneficiary: String(payload.beneficiary || ''),
            account_number: String(payload.account_number || ''),
            iban: String(payload.iban || ''),
            card_last4: String(payload.card_last4 || ''),
            notes: String(payload.notes || '')
          };
          acct.version += 1;
          saveDb(db);
          return ok({ bank: acct.bank });
        }

        return fail('ACTION_INVALID');
      }

      if (name === 'bemo_topups') {
        const op = args.operation;
        const input = args.input || {};
        if (op === 'MINE') {
          const wallet = resolveWalletEntity(db, ctx);
          saveDb(db);
          return ok({
            slug: wallet.slug,
            wallet_scope: wallet.isStore ? 'store' : 'account',
            banks: (db.platform_banks || PLATFORM_BANKS).filter(b => b.active !== false),
            rows: db.topups.filter(r => r.store_id === wallet.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
          });
        }
        if (op === 'SUBMIT') {
          const wallet = resolveWalletEntity(db, ctx);
          const amount_minor = Number(input.amount_minor);
          const currency = String(input.currency || 'IQD').toUpperCase();
          const reference = String(input.reference || '').trim();
          const receipt_path = input.receipt_path || null;
          if (!Number.isInteger(amount_minor) || amount_minor <= 0 || !CURRENCIES.some(c => c.code === currency) || reference.length < 3 || !receipt_path) {
            return fail('FINANCE_INVALID');
          }
          const reqRow = {
            id: uuid(),
            store_id: wallet.id,
            slug: wallet.slug,
            amount_minor,
            currency,
            bank_id: input.bank_id || (db.platform_banks && db.platform_banks[0] ? db.platform_banks[0].id : PLATFORM_BANKS[0].id),
            reference,
            note: String(input.note || '').trim(),
            receipt_path,
            status: 'PENDING',
            state: 'PENDING',
            decision_note: '',
            created_at: nowIso()
          };
          db.topups.unshift(reqRow);
          saveDb(db);
          return ok(reqRow);
        }
        if (op === 'QUEUE') {
          saveDb(db);
          return ok({
            rows: db.topups.filter(r => r.status === 'PENDING').sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(r => {
              const st = db.stores[r.store_id];
              const usr = r.store_id?.startsWith('acct:') ? db.users[r.store_id.slice(5)] : null;
              return {
                ...r,
                store_slug: st ? st.slug : (usr ? usr.username : (r.slug || '')),
                store_title: st ? st.title : (usr ? `${usr.display_name || usr.username} (حساب شخصي)` : (r.store_title || ''))
              };
            })
          });
        }
        if (op === 'APPROVE' || op === 'REJECT') {
          const tRow = db.topups.find(r => r.id === input.id && r.status === 'PENDING');
          const reason = String(input.reason || '').trim();
          if (!tRow) return fail('ORDER_UNAVAILABLE');
          if (reason.length < 3) return fail('REASON_REQUIRED');
          const approved = op === 'APPROVE';
          tRow.status = approved ? 'APPROVED' : 'REJECTED';
          tRow.state = tRow.status;
          tRow.decision_note = reason;
          tRow.reviewed_at = nowIso();
          if (approved) {
            const bal = ensureStoreCurrencyBalance(db, tRow.store_id, tRow.currency);
            bal.available_minor += tRow.amount_minor;
            db.ledger.unshift({
              id: uuid(),
              store_id: tRow.store_id,
              kind: 'CREDIT',
              available_delta: tRow.amount_minor,
              currency: tRow.currency,
              reference: tRow.reference,
              reason,
              suborder_id: null,
              created_at: nowIso()
            });
          }
          const targetStore = db.stores[tRow.store_id];
          const targetUser = tRow.store_id?.startsWith('acct:') ? db.users[tRow.store_id.slice(5)] : null;
          const notifyUserId = targetStore ? targetStore.owner_user_id : targetUser?.id;
          const notifyLabel = targetStore ? `@${targetStore.slug}` : `@${targetUser?.username || tRow.slug || 'account'}`;
          if (notifyUserId) {
            db.notifications.unshift({
              id: uuid(),
              user_id: notifyUserId,
              suborder_id: null,
              kind: 'ADMIN_MESSAGE',
              body: approved
                ? `تمت الموافقة على شحن رصيد حسابك ${notifyLabel} وإضافة المبلغ (${tRow.reference}).`
                : `تم رفض طلب شحن الرصيد (${tRow.reference}): ${reason}`,
              created_at: nowIso(),
              read_at: null
            });
          }
          saveDb(db);
          return ok(tRow);
        }
        return fail('ACTION_INVALID');
      }

      if (name === 'bemo_admin_platform_banks') {
        const op = String(args.operation || 'LIST').toUpperCase();
        const input = args.input || {};
        if (op === 'LIST') {
          saveDb(db);
          return ok({ banks: db.platform_banks || [] });
        }
        if (op === 'SAVE' || op === 'ADD' || op === 'UPDATE') {
          const bankName = String(input.bank || '').trim();
          const currency = String(input.currency || 'IQD').toUpperCase();
          const beneficiary = String(input.beneficiary || '').trim();
          const acctNum = String(input.account_number || '').trim();
          const iban = String(input.iban || acctNum).trim();
          const instructions = String(input.instructions || '').trim();
          if (!bankName || !acctNum) return fail('BANK_INVALID');
          let target = db.platform_banks.find(b => b.id === input.id);
          if (target) {
            target.bank = bankName;
            target.currency = currency;
            target.beneficiary = beneficiary;
            target.account_number = acctNum;
            target.iban = iban;
            target.instructions = instructions;
            if (input.active != null) target.active = Boolean(input.active);
          } else {
            target = {
              id: input.id || ('bank-' + uuid().slice(0, 8)),
              bank: bankName,
              currency,
              beneficiary,
              account_number: acctNum,
              iban,
              instructions,
              active: input.active !== false
            };
            db.platform_banks.push(target);
          }
          saveDb(db);
          return ok({ ok: true, bank: target, banks: db.platform_banks });
        }
        if (op === 'DELETE') {
          const targetId = String(input.id || '');
          db.platform_banks = db.platform_banks.filter(b => b.id !== targetId);
          saveDb(db);
          return ok({ ok: true, banks: db.platform_banks });
        }
        return fail('ACTION_INVALID');
      }

      if (name === 'bemo_admin_site_stats') {
        return ok(computeSiteStats(db));
      }

      // 6. Orders, Checkout, Privacy, Receipts & Support
      if (name === 'bemo_place_order') {
        const itemsInput = Array.isArray(args.items) ? args.items : [];
        const delivery = args.delivery || {};
        if (!itemsInput.length) return fail('CART_INVALID');
        const createdOrders = [];
        const byStore = new Map();
        for (const rawIt of itemsInput) {
          const v = UUID_RE.test(String(rawIt.variant_id || '')) ? db.variants[rawIt.variant_id] : null;
          const sid = v?.store_id || store?.id || Object.keys(db.stores)[0] || uuid();
          if (!byStore.has(sid)) byStore.set(sid, []);
          const qty = Math.max(1, Number(rawIt.quantity || 1));
          const cur = v?.currency || rawIt.currency || 'IQD';
          const unitMinor = v?.price_minor ?? Math.round(Number(rawIt.price || 0) * minorUnitScale(cur));
          const prod = v ? db.products[v.product_id] : null;
          byStore.get(sid).push({
            id: uuid(),
            variant_id: v?.id || rawIt.variant_id || uuid(),
            product_id: prod?.id || uuid(),
            title: prod?.title || rawIt.title || 'منتج BEMO',
            variant_label: v?.label || rawIt.variant_label || 'أساسي',
            sku: v?.sku || '',
            quantity: qty,
            unit_price_minor: unitMinor,
            former_minor: v?.former_minor || null,
            currency: cur
          });
        }
        const parentId = uuid();
        for (const [sid, lineList] of byStore.entries()) {
          const targetStore = db.stores[sid];
          const ss = db.store_settings[sid];
          const currency = lineList[0].currency;
          const itemsMinor = lineList.reduce((acc, it) => acc + it.unit_price_minor * it.quantity, 0);
          const deliveryMinor = ss && ss.currency === currency ? ss.delivery_fee_minor : (currency === 'IQD' ? 5000000 : 5 * minorUnitScale(currency));
          const newOrder = {
            id: uuid(),
            parent_id: parentId,
            store_id: sid,
            store_title: targetStore?.title || lineList[0].store_title || 'متجر BEMO',
            store_slug: targetStore?.slug || 'bemo-store',
            buyer_id: actor.id,
            state: 'PENDING_SELLER',
            version: 1,
            currency,
            items_minor: itemsMinor,
            delivery_fee_minor: deliveryMinor,
            total_minor: itemsMinor + deliveryMinor,
            created_at: nowIso(),
            accepted_at: null,
            delivered_at: null,
            delivery: {
              recipient: String(delivery.recipient || actor.display_name || ''),
              phone: String(delivery.phone || ''),
              country: String(delivery.country || 'IQ'),
              region: String(delivery.region || ''),
              city: String(delivery.city || ''),
              address: String(delivery.address || ''),
              note: String(delivery.note || '')
            },
            items: lineList,
            events: [{ action: 'ORDER_PLACED', state: 'PENDING_SELLER', created_at: nowIso() }]
          };
          db.orders.unshift(newOrder);
          createdOrders.push(newOrder);
          if (targetStore) {
            db.notifications.unshift({
              id: uuid(),
              user_id: targetStore.owner_user_id,
              suborder_id: newOrder.id,
              kind: 'PENDING_SELLER',
              body: `طلب جديد برقم #${newOrder.id.slice(0, 8)} بانتظار المراجعة والقبول.`,
              created_at: nowIso(),
              read_at: null
            });
          }
        }
        saveDb(db);
        return ok({ parent_id: parentId, orders: createdOrders.map(o => projectOrder(o, true)) });
      }

      if (name === 'bemo_list_orders') {
        const view = args.view_as || 'buyer';
        if (!db.last_order_view || typeof db.last_order_view !== 'object') db.last_order_view = {};
        db.last_order_view[actor.id] = view;
        const limit = Number(args.limit_count ?? 24);
        const offset = Number(args.offset_count ?? 0);
        const hideBeforeAccept = db.features?.hide_buyer_before_accept !== false;
        const rows = db.orders.filter(o => {
          if (view === 'seller') return store && o.store_id === store.id;
          return o.buyer_id === actor.id || !db.stores[o.store_id] || o.buyer_id === undefined;
        }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        const pageRows = rows.slice(offset, offset + limit).map(o => {
          const disclose = view !== 'seller' || Boolean(o.accepted_at) || !hideBeforeAccept;
          return { ...projectOrder(o, disclose), receipt_ready: disclose };
        });
        saveDb(db);
        return ok(pageRows);
      }

      if (name === 'bemo_get_order') {
        const o = db.orders.find(x => x.id === args.order_id);
        if (!o) return fail('ORDER_UNAVAILABLE');
        const hideBeforeAccept = db.features?.hide_buyer_before_accept !== false;
        const inSellerTab = db.last_order_view?.[actor.id] === 'seller';
        const isSellerView = store && o.store_id === store.id && (inSellerTab || o.buyer_id !== actor.id);
        const disclose = !isSellerView || Boolean(o.accepted_at) || !hideBeforeAccept;
        saveDb(db);
        return ok({ ...projectOrder(o, disclose), receipt_ready: disclose });
      }

      if (name === 'bemo_order_action') {
        const o = db.orders.find(x => x.id === args.order_id);
        if (!o) return fail('ORDER_UNAVAILABLE');
        const action = args.action;
        const reason = String(args.reason || '');
        const expected = Number(args.expected_version);
        const reqId = args.request_id || uuid();

        if (db.order_requests[reqId]) {
          const prev = db.order_requests[reqId];
          if (prev.order_id !== o.id || prev.action !== action) return fail('REQUEST_CONFLICT');
          return ok(projectOrder(o, Boolean(o.accepted_at)));
        }
        if (o.version !== expected) return fail('VERSION_CONFLICT');

        let targetState = '';
        let caseKind = null;

        if (action === 'ACCEPT' && o.state === 'PENDING_SELLER') {
          if (!store || o.store_id !== store.id) return fail('ORDER_UNAVAILABLE');

          // Validate & reserve real inventory for items that exist in local variants
          for (const line of o.items) {
            const v = db.variants[line.variant_id];
            if (v) {
              const p = db.products[v.product_id];
              const sp = db.stock[v.id];
              if (!v.active || !p || p.status !== 'ACTIVE' || !sp || sp.stock_on_hand < line.quantity) {
                return fail('STOCK_INSUFFICIENT');
              }
            }
          }

          // Enforce commission hold lock BEFORE allowing acceptance!
          const holdMinor = calculateCommissionHold(db, o);
          if (db.commission.enabled && holdMinor > 0) {
            const acct = db.finance_accounts[o.store_id] || { frozen: false };
            if (acct.frozen) return fail('BALANCE_FROZEN');
            const bal = ensureStoreCurrencyBalance(db, o.store_id, o.currency);
            if (bal.available_minor < holdMinor) {
              return fail('BALANCE_INSUFFICIENT');
            }
            bal.available_minor -= holdMinor;
            bal.reserved_minor += holdMinor;
            db.commission_holds[o.id] = {
              suborder_id: o.id,
              store_id: o.store_id,
              state: 'HELD',
              currency: o.currency,
              amount_minor: holdMinor
            };
            db.ledger.unshift({
              id: uuid(),
              store_id: o.store_id,
              kind: 'RESERVE',
              available_delta: -holdMinor,
              currency: o.currency,
              reference: 'ORD-' + o.id.slice(0, 8),
              reason: 'Order commission reserved on acceptance',
              suborder_id: o.id,
              created_at: nowIso()
            });
          }

          // Deduct stock if variant exists locally
          for (const line of o.items) {
            const sp = db.stock[line.variant_id];
            if (sp) {
              const before = sp.stock_on_hand;
              sp.stock_on_hand -= line.quantity;
              sp.version += 1;
              db.inventory_movements.unshift({
                id: uuid(),
                variant_id: line.variant_id,
                store_id: o.store_id,
                actor_user_id: actor.id,
                kind: 'ACCEPT_DEBIT',
                delta: -line.quantity,
                before_quantity: before,
                after_quantity: sp.stock_on_hand,
                reason: 'ORDER_ACCEPTED',
                request_id: uuid(),
                created_at: nowIso()
              });
            }
          }

          targetState = 'ACCEPTED';
          o.accepted_at = nowIso();
        } else if (action === 'REJECT' && o.state === 'PENDING_SELLER') {
          if (reason.trim().length < 20) return fail('REASON_REQUIRED');
          targetState = 'REJECTED_BY_SELLER';
        } else if (action === 'CANCEL' && ['PENDING_SELLER', 'ESCALATED_TO_SUPPORT'].includes(o.state) && !o.accepted_at) {
          targetState = 'CANCELLED_BY_BUYER_PRE_ACCEPT';
        } else if (action === 'PACK' && o.state === 'ACCEPTED') {
          targetState = 'PACKING';
        } else if (action === 'SHIP' && ['ACCEPTED', 'PACKING'].includes(o.state)) {
          targetState = 'SHIPPED';
        } else if (action === 'ATTEMPT_DELIVERY' && o.state === 'SHIPPED') {
          targetState = 'DELIVERY_ATTEMPTED';
        } else if (action === 'DELIVER' && ['SHIPPED', 'DELIVERY_ATTEMPTED'].includes(o.state)) {
          targetState = 'DELIVERED';
          o.delivered_at = nowIso();
          const hold = db.commission_holds[o.id];
          if (hold && hold.state === 'HELD') {
            const bal = ensureStoreCurrencyBalance(db, o.store_id, hold.currency);
            bal.reserved_minor = Math.max(0, bal.reserved_minor - hold.amount_minor);
            hold.state = 'CAPTURED';
            db.ledger.unshift({
              id: uuid(),
              store_id: o.store_id,
              kind: 'CAPTURE',
              available_delta: 0,
              currency: hold.currency,
              reference: 'CAP-' + o.id.slice(0, 8),
              reason: 'Order commission captured on delivery',
              suborder_id: o.id,
              created_at: nowIso()
            });
          }
        } else if (action === 'FAIL_DELIVERY' && ['SHIPPED', 'DELIVERY_ATTEMPTED'].includes(o.state)) {
          if (reason.trim().length < 20) return fail('REASON_REQUIRED');
          targetState = 'FAILED_DELIVERY';
          caseKind = 'DELIVERY_FAILURE';
        } else if (action === 'REQUEST_CANCEL' && ['ACCEPTED', 'PACKING', 'SHIPPED', 'DELIVERY_ATTEMPTED'].includes(o.state)) {
          if (reason.trim().length < 20) return fail('REASON_REQUIRED');
          targetState = 'CANCEL_REQUESTED';
          caseKind = 'CANCELLATION';
        } else if (action === 'REQUEST_RETURN' && o.state === 'DELIVERED') {
          if (reason.trim().length < 20) return fail('REASON_REQUIRED');
          targetState = 'RETURN_REQUESTED';
          caseKind = 'RETURN';
        } else {
          return fail('TRANSITION_INVALID');
        }

        const oldState = o.state;
        o.state = targetState;
        o.version += 1;
        o.events.push({ action, state: targetState, created_at: nowIso() });
        db.order_requests[reqId] = { order_id: o.id, action, reason };

        if (targetState === 'ACCEPTED' && !db.receipts[o.id]) {
          db.receipts[o.id] = {
            receipt_number: uuid(),
            suborder_id: o.id,
            snapshot: buildReceiptSnapshot(db, o, db.stores[o.store_id])
          };
        }

        if (caseKind) {
          db.cases.unshift({
            id: uuid(),
            suborder_id: o.id,
            kind: caseKind,
            prior_state: oldState,
            reason: reason.trim(),
            state: 'OPEN',
            unassigned: true,
            assigned_to: null,
            created_at: nowIso()
          });
        }

        db.notifications.unshift({
          id: uuid(),
          user_id: actor.id,
          suborder_id: o.id,
          kind: targetState,
          body: `تحديث حالة الطلب #${o.id.slice(0, 8)} إلى ${targetState}`,
          created_at: nowIso(),
          read_at: null
        });

        saveDb(db);
        return ok(projectOrder(o, true));
      }

      if (name === 'bemo_order_receipt') {
        const o = db.orders.find(x => x.id === args.order_id);
        const hideBeforeAccept = db.features?.hide_buyer_before_accept !== false;
        const inSellerTab = db.last_order_view?.[actor.id] === 'seller';
        const isBuyerSelf = o && !inSellerTab && (o.buyer_id === actor.id || !store || o.store_id !== store.id);
        if (!o || (!o.accepted_at && hideBeforeAccept && !isBuyerSelf)) return fail('ORDER_UNAVAILABLE');
        if (!o.accepted_at) {
          return ok({
            ...buildReceiptSnapshot(db, o, db.stores[o.store_id]),
            receipt_number: 'SUM-' + o.id.slice(0, 8).toUpperCase(),
            state: o.state,
            accepted_at: null,
            delivered_at: o.delivered_at,
            pre_accept: true
          });
        }
        let r = db.receipts[o.id];
        if (!r) {
          r = { receipt_number: uuid(), suborder_id: o.id, snapshot: buildReceiptSnapshot(db, o, db.stores[o.store_id]) };
          db.receipts[o.id] = r;
          saveDb(db);
        }
        return ok({
          ...r.snapshot,
          receipt_number: r.receipt_number,
          state: o.state,
          delivered_at: o.delivered_at
        });
      }

      if (name === 'bemo_receipt_finance') {
        const hold = db.commission_holds[args.order_id] || null;
        return ok(hold ? { state: hold.state, currency: hold.currency, amount_minor: hold.amount_minor } : null);
      }

      if (name === 'bemo_receipt_directory') {
        const q = String(args.search_text || '').trim().toLowerCase();
        const pageNum = Number(args.page_num ?? 0);
        const rows = Object.values(db.receipts).map(r => {
          const o = db.orders.find(x => x.id === r.suborder_id);
          return {
            id: r.receipt_number,
            title: r.snapshot.store_title,
            status: o?.state || r.snapshot.state,
            created_at: o?.accepted_at || r.snapshot.accepted_at,
            related: r.suborder_id,
            detail: r.snapshot.store_slug
          };
        }).filter(row => !q || JSON.stringify(row).toLowerCase().includes(q))
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        return ok({ rows: rows.slice(pageNum * 25, (pageNum + 1) * 25) });
      }

      if (name === 'bemo_support_queue') {
        const openCases = db.cases.filter(c => c.state !== 'RESOLVED').map(c => {
          const o = db.orders.find(x => x.id === c.suborder_id);
          return {
            id: c.id,
            kind: c.kind,
            unassigned: Boolean(c.unassigned),
            store_title: o?.store_title || 'BEMO',
            state: o?.state || 'ESCALATED_TO_SUPPORT',
            total_minor: o?.total_minor ?? 0,
            currency: o?.currency || 'IQD'
          };
        });
        return ok(openCases);
      }

      if (name === 'bemo_support_case') {
        const c = db.cases.find(x => x.id === args.case_id);
        if (!c) return fail('CASE_UNAVAILABLE');
        if (args.claim_case) {
          c.unassigned = false;
          c.assigned_to = actor.id;
          saveDb(db);
        }
        const o = db.orders.find(x => x.id === c.suborder_id);
        const hold = o ? db.commission_holds[o.id] : null;
        return ok({
          order: o ? projectOrder(o, true) : null,
          case: { ...c },
          commission_hold: hold ? { ...hold } : null
        });
      }

      if (name === 'bemo_support_decision' || name === 'bemo_support_decision_with_hold') {
        const c = db.cases.find(x => x.id === args.case_id);
        if (!c || c.state === 'RESOLVED') return fail('CASE_RESOLVED');
        const o = db.orders.find(x => x.id === c.suborder_id);
        if (!o) return fail('ORDER_UNAVAILABLE');
        const reason = String(args.reason || '').trim();
        if (reason.length < 20) return fail('REASON_REQUIRED');
        const decision = args.decision;
        c.state = 'RESOLVED';
        c.resolution = decision;
        c.resolved_at = nowIso();
        o.state = decision === 'APPROVE_CANCEL' ? 'CANCELLED_BY_SUPPORT' : decision === 'CONFIRM_RETURN' ? 'RETURNED' : 'CLOSED';
        o.version += 1;
        o.events.push({ action: decision, state: o.state, created_at: nowIso() });

        const hold = db.commission_holds[o.id];
        if (hold && args.release_funds === true && ['HELD', 'CAPTURED'].includes(hold.state)) {
          const bal = ensureStoreCurrencyBalance(db, o.store_id, hold.currency);
          if (hold.state === 'HELD') bal.reserved_minor = Math.max(0, bal.reserved_minor - hold.amount_minor);
          bal.available_minor += hold.amount_minor;
          const isRefund = hold.state === 'CAPTURED';
          hold.state = isRefund ? 'REFUNDED' : 'RELEASED';
          db.ledger.unshift({
            id: uuid(),
            store_id: o.store_id,
            kind: isRefund ? 'REFUND' : 'RELEASE',
            available_delta: hold.amount_minor,
            currency: hold.currency,
            reference: 'SUP-' + o.id.slice(0, 8),
            reason,
            suborder_id: o.id,
            created_at: nowIso()
          });
        }
        saveDb(db);
        return ok({ resolved: true, case: c });
      }

      if (name === 'bemo_notifications') {
        if (args.mark_read) {
          const n = db.notifications.find(x => x.id === args.mark_read);
          if (n) n.read_at = nowIso();
          saveDb(db);
          return ok({ read: true });
        }
        const storeOrderIds = store ? new Set(db.orders.filter(o => o.store_id === store.id).map(o => o.id)) : new Set();
        const rows = db.notifications
          .filter(n => n.user_id === actor.id || !n.user_id || (n.suborder_id && storeOrderIds.has(n.suborder_id)))
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        return ok(rows.slice(0, Number(args.limit_count ?? 24)));
      }

      // 7. Addresses
      if (name === 'bemo_list_addresses') {
        const list = Array.isArray(db.addresses[actor.id]) ? db.addresses[actor.id] : [];
        return ok(list);
      }

      if (name === 'bemo_save_address') {
        const list = Array.isArray(db.addresses[actor.id]) ? db.addresses[actor.id] : (db.addresses[actor.id] = []);
        const aid = UUID_RE.test(String(args.address_id || '')) ? args.address_id : uuid();
        const label = String(args.label || '').trim();
        const delivery = args.delivery || {};
        if (!label || !delivery.recipient || !delivery.phone || !delivery.address) return fail('ADDRESS_INVALID');
        const idx = list.findIndex(a => a.id === aid);
        if (idx < 0) {
          if (list.length >= 10) return fail('ADDRESS_LIMIT');
          const row = { id: aid, label, delivery, version: 1 };
          list.unshift(row);
          saveDb(db);
          return ok(row);
        }
        const cur = list[idx];
        if (Number(args.expected_version) !== cur.version) return fail('VERSION_CONFLICT');
        cur.label = label;
        cur.delivery = delivery;
        cur.version += 1;
        saveDb(db);
        return ok(cur);
      }

      if (name === 'bemo_delete_address') {
        const list = Array.isArray(db.addresses[actor.id]) ? db.addresses[actor.id] : [];
        const idx = list.findIndex(a => a.id === args.address_id);
        if (idx < 0) return fail('ADDRESS_UNAVAILABLE');
        if (list[idx].version !== Number(args.expected_version)) return fail('VERSION_CONFLICT');
        list.splice(idx, 1);
        saveDb(db);
        return ok(true);
      }

      // 8. Admin Console, Order/User Tracker, Feature Flags & Store Reviews
      if (name === 'bemo_console') {
        const section = args.section_name || 'accounts';
        const q = String(args.search_text || '').trim().toLowerCase();
        const pageNum = Number(args.page_num ?? 0);

        const accountsRows = Object.values(db.users).map(u => {
          const userAddrs = Array.isArray(db.addresses[u.id]) ? db.addresses[u.id] : [];
          const userOrders = db.orders.filter(o => o.buyer_id === u.id || o.delivery?.phone === u.phone);
          const phones = Array.from(new Set([u.phone, ...userAddrs.map(a => a.delivery?.phone), ...userOrders.map(o => o.delivery?.phone)].filter(Boolean)));
          const regions = Array.from(new Set([
            ...userAddrs.map(a => [a.delivery?.city, a.delivery?.region, a.delivery?.country].filter(Boolean).join('، ')),
            ...userOrders.map(o => [o.delivery?.city, o.delivery?.region, o.delivery?.country].filter(Boolean).join('، '))
          ].filter(Boolean)));
          const detailParts = [
            '@' + u.username,
            u.email || '',
            phones[0] || '',
            regions[0] || '',
            userOrders.length + ' طلبات'
          ].filter(Boolean);
          return {
            id: u.id,
            title: `${u.display_name} (@${u.username})`,
            status: u.status,
            detail: detailParts.join(' · '),
            related: null,
            username: u.username,
            email: u.email || '',
            phones,
            regions,
            created_at: u.created_at
          };
        });
        const storesRows = Object.values(db.stores).map(s => ({
          id: s.id,
          title: s.title,
          status: s.status,
          detail: `@${s.slug}${s.verified ? ' · موثق ✓' : ''}`,
          related: s.owner_user_id,
          created_at: s.created_at
        }));
        const productsRows = Object.values(db.products).map(p => ({
          id: p.id,
          title: p.title,
          status: p.status,
          detail: `${db.stores[p.store_id]?.title || 'Store'} · ${p.category}`,
          related: p.store_id,
          created_at: p.created_at
        }));
        const ordersRows = db.orders.map(o => {
          const buyer = db.users[o.buyer_id];
          const d = o.delivery || {};
          const buyerTag = buyer ? `@${buyer.username}${buyer.email ? ' · ' + buyer.email : ''}` : (d.recipient || '');
          const loc = [d.city, d.region, d.country].filter(Boolean).join('، ');
          return {
            id: o.id,
            title: `${o.store_title} · #${o.id.slice(0, 8)}`,
            status: o.state,
            detail: [
              buyerTag,
              d.phone || '',
              loc,
              `${(o.total_minor / minorUnitScale(o.currency)).toLocaleString()} ${o.currency}`
            ].filter(Boolean).join(' · '),
            related: o.store_id,
            buyer_id: o.buyer_id || null,
            buyer_username: buyer?.username || '',
            buyer_email: buyer?.email || '',
            buyer_phone: d.phone || '',
            buyer_region: loc,
            created_at: o.created_at
          };
        });
        const logRows = db.admin_log;

        const map = { accounts: accountsRows, stores: storesRows, products: productsRows, orders: ordersRows, log: logRows };
        const selected = (map[section] || []).filter(r => !q || JSON.stringify(r).toLowerCase().includes(q));
        return ok({
          counts: {
            accounts: accountsRows.length,
            stores: storesRows.length,
            products: productsRows.length,
            orders: ordersRows.length,
            log: logRows.length
          },
          cases: db.cases.filter(c => c.state !== 'RESOLVED').length,
          rows: selected.slice(pageNum * 25, (pageNum + 1) * 25)
        });
      }

      if (name === 'bemo_admin_track_order') {
        const q = String(args.query || args.order_id || '').trim().toLowerCase();
        if (!q) return fail('QUERY_INVALID');
        const matches = db.orders.filter(o => {
          const buyer = db.users[o.buyer_id];
          const st = db.stores[o.store_id];
          const haystack = [
            o.id, o.parent_id, o.store_title, o.store_slug, st?.slug,
            buyer?.username, buyer?.email, buyer?.display_name, buyer?.phone,
            o.delivery?.recipient, o.delivery?.phone, o.delivery?.city, o.delivery?.region, o.delivery?.country, o.delivery?.address
          ].filter(Boolean).join(' ').toLowerCase();
          return haystack.includes(q);
        }).slice(0, 15).map(o => ({
          order: projectOrder(o, true),
          buyer: db.users[o.buyer_id] || null,
          hold: db.commission_holds[o.id] || null,
          receipt_number: db.receipts[o.id]?.receipt_number || null
        }));
        return ok({ matches });
      }

      if (name === 'bemo_admin_features') {
        if (args.operation === 'SET') {
          if (typeof args.hide_buyer_before_accept === 'boolean') {
            db.features.hide_buyer_before_accept = args.hide_buyer_before_accept;
          }
          if (typeof args.commission_enabled === 'boolean') {
            db.commission.enabled = args.commission_enabled;
            db.commission.version += 1;
          }
          if (args.basis_points != null && Number.isInteger(Number(args.basis_points))) {
            const bp = Number(args.basis_points);
            if (bp < 0 || bp > 5000) return fail('RULE_INVALID');
            db.commission.basis_points = bp;
            db.commission.version += 1;
          }
          db.admin_log.unshift({
            id: uuid(),
            title: 'تحديث إعدادات ميزات المنصة',
            status: 'FEATURES_UPDATED',
            detail: `العمولة: ${db.commission.enabled ? 'مفعّلة' : 'متوقفة'} (${db.commission.basis_points / 100}%) | إخفاء بيانات الطلبات قبل القبول: ${db.features.hide_buyer_before_accept ? 'مفعّل' : 'متوقف'}`,
            related: null,
            created_at: nowIso()
          });
          saveDb(db);
        }
        return ok({
          commission_enabled: db.commission.enabled !== false,
          basis_points: db.commission.basis_points ?? 500,
          commission_version: db.commission.version || 1,
          hide_buyer_before_accept: db.features?.hide_buyer_before_accept !== false
        });
      }

      if (name === 'bemo_list_store_reviews') {
        const s = Object.values(db.stores).find(x => x.slug === args.store_slug) || null;
        const list = s && Array.isArray(db.store_reviews[s.id]) ? db.store_reviews[s.id] : [];
        const count = list.length;
        const average = count ? Number((list.reduce((acc, r) => acc + r.rating, 0) / count).toFixed(1)) : 0;
        return ok({ average, count, reviews: list });
      }

      if (name === 'bemo_submit_store_review') {
        const s = Object.values(db.stores).find(x => x.slug === args.store_slug && x.status === 'ACTIVE');
        if (!s) return fail('STORE_UNAVAILABLE');
        const rating = Number(args.rating);
        const comment = String(args.comment || '').trim();
        if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 3 || comment.length > 1000) {
          return fail('QUERY_INVALID');
        }
        const list = Array.isArray(db.store_reviews[s.id]) ? db.store_reviews[s.id] : (db.store_reviews[s.id] = []);
        const hasOrdered = db.orders.some(o => o.store_id === s.id && (o.buyer_id === actor.id || (actor.phone && o.delivery?.phone === actor.phone)) && !['REJECTED_BY_SELLER', 'CANCELLED_BY_BUYER_PRE_ACCEPT'].includes(o.state));
        const idx = list.findIndex(r => r.user_id === actor.id);
        const row = {
          id: idx >= 0 ? list[idx].id : uuid(),
          store_id: s.id,
          user_id: actor.id,
          author_name: actor.display_name || actor.username,
          username: actor.username,
          rating,
          comment,
          verified_buyer: hasOrdered,
          created_at: idx >= 0 ? list[idx].created_at : nowIso(),
          updated_at: nowIso()
        };
        if (idx >= 0) list[idx] = row;
        else list.unshift(row);
        saveDb(db);
        const count = list.length;
        const average = Number((list.reduce((acc, r) => acc + r.rating, 0) / count).toFixed(1));
        return ok({ review: row, average, count, reviews: list });
      }

      if (name === 'bemo_console_action') {
        const op = args.operation;
        const target = args.target;
        const reason = String(args.reason || '').trim();
        if (reason.length < 3) return fail('REASON_REQUIRED');
        if (op === 'account_suspend' && db.users[target]) db.users[target].status = 'SUSPENDED';
        else if (op === 'account_restore' && db.users[target]) db.users[target].status = 'ACTIVE';
        else if (op === 'store_suspend' && db.stores[target]) db.stores[target].status = 'SUSPENDED';
        else if (op === 'store_restore' && db.stores[target]) db.stores[target].status = 'ACTIVE';
        else if (op === 'product_suspend' && db.products[target]) db.products[target].status = 'SUSPENDED';
        else if (op === 'product_restore' && db.products[target]) db.products[target].status = 'DRAFT';
        else if (op === 'verify' && db.stores[target]) db.stores[target].verified = true;
        else if (op === 'reject' && db.stores[target]) db.stores[target].verified = false;
        else if (op === 'notify' || op === 'broadcast') {
          db.notifications.unshift({
            id: uuid(),
            user_id: op === 'notify' ? target : actor.id,
            suborder_id: null,
            kind: 'ADMIN_MESSAGE',
            body: reason,
            created_at: nowIso(),
            read_at: null
          });
        }
        db.admin_log.unshift({ id: uuid(), title: op, status: 'APPLIED', detail: reason, related: target, created_at: nowIso() });
        saveDb(db);
        window.dispatchEvent(new CustomEvent('bemo:catalog'));
        return ok({ applied: true });
      }

      if (name === 'bemo_set_discovery_entry') {
        const idx = db.discovery.findIndex(d => d.kind === args.kind && (d.store_id === args.target || d.variant_id === args.target));
        const entry = {
          id: uuid(),
          kind: args.kind,
          store_id: args.kind === 'offer' ? null : args.target,
          variant_id: args.kind === 'offer' ? args.target : null,
          title: args.label || db.stores[args.target]?.title || 'Featured',
          slug: db.stores[args.target]?.slug || '',
          former_price: args.former_price || null,
          currency: args.currency || null,
          enabled: args.enabled !== false,
          position: Number(args.sort_position || 0)
        };
        if (idx >= 0) db.discovery[idx] = entry;
        else db.discovery.push(entry);
        saveDb(db);
        return ok({ saved: true });
      }

      return fail('QUERY_INVALID');
    } catch (err) {
      return fail(err?.code || 'QUERY_INVALID', err?.message);
    }
  }

  async function media(action, path, file) {
    if (action === 'upload') {
      if (!file || !file.size) return fail('MEDIA_INVALID');
      const dataUrl = await fileToDataUrl(file);
      saveMediaBlob(path, dataUrl);
      return ok({ uploaded: true });
    }
    if (action === 'preview') {
      const store = loadMediaStore();
      if (!store[path]) return fail('MEDIA_UNAVAILABLE');
      return ok({ url: store[path] });
    }
    return fail('MEDIA_INVALID');
  }

  async function uploadStoreImage(file, localSession) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file?.type];
    if (!ext || !file.size || file.size > 5242880) throw { code: 'MEDIA_INVALID' };
    const idPrefix = String(localSession?.identity?.id || 'local').replace(/[^a-f0-9]/gi, '').padEnd(64, '0').slice(0, 64);
    const path = `${idPrefix}/${uuid()}.${ext === 'webp' ? 'jpg' : ext}`;
    const dataUrl = await fileToDataUrl(file);
    saveMediaBlob(path, dataUrl);
    return path;
  }

  async function transferProof(fileOrPath, localSession) {
    if (typeof fileOrPath === 'string') {
      const store = loadMediaStore();
      const url = store[fileOrPath];
      if (!url) throw new Error('MEDIA_INVALID');
      return url;
    }
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[fileOrPath?.type];
    if (!ext || !fileOrPath.size || fileOrPath.size > 5242880) throw new Error('MEDIA_INVALID');
    const actorId = localSession?.identity?.id || uuid();
    const path = `${actorId}/${uuid()}.${ext}`;
    const dataUrl = await fileToDataUrl(fileOrPath);
    saveMediaBlob(path, dataUrl);
    return path;
  }

  function getPublicCatalog(opts = {}) {
    const db = loadDb();
    const search = String(opts.search || '').trim().toLowerCase();
    const storeSlug = String(opts.store || '').trim();
    const category = String(opts.category || '').trim();
    const currencyFilter = String(opts.currency_filter || '').trim();
    const minMinor = opts.min_price_minor ?? null;
    const maxMinor = opts.max_price_minor ?? null;
    const inStockOnly = opts.in_stock_only === true;
    const sortOrder = opts.sort_order || 'newest';

    let list = Object.values(db.products)
      .filter(p => p.status === 'ACTIVE')
      .map(p => ({ raw: p, proj: projectPublicProduct(db, p) }))
      .filter(item => item.proj && item.proj.variants.length > 0);

    if (storeSlug) list = list.filter(x => x.proj.store_slug === storeSlug);
    if (category) list = list.filter(x => x.proj.category === category);
    if (search) {
      list = list.filter(x => (x.proj.title + ' ' + x.proj.description).toLowerCase().includes(search));
    }
    if (currencyFilter) list = list.filter(x => x.proj.currency === currencyFilter);
    if (minMinor !== null) list = list.filter(x => x.proj.variants.some(v => v.price_minor >= minMinor));
    if (maxMinor !== null) list = list.filter(x => x.proj.variants.some(v => v.price_minor <= maxMinor));
    if (inStockOnly) list = list.filter(x => x.proj.variants.some(v => v.stock_on_hand > 0));

    list.sort((a, b) => {
      if (sortOrder === 'price_asc') {
        const pa = Math.min(...a.proj.variants.map(v => v.price_minor));
        const pb = Math.min(...b.proj.variants.map(v => v.price_minor));
        return pa - pb;
      }
      if (sortOrder === 'price_desc') {
        const pa = Math.min(...a.proj.variants.map(v => v.price_minor));
        const pb = Math.min(...b.proj.variants.map(v => v.price_minor));
        return pb - pa;
      }
      return new Date(b.raw.created_at) - new Date(a.raw.created_at);
    });

    const offset = Number(opts.offset_count || 0);
    const limit = Number(opts.limit_count || 13);
    return list.slice(offset, offset + limit).map(x => x.proj);
  }

  function getPublicProduct(id) {
    if (!UUID_RE.test(String(id || ''))) return null;
    const db = loadDb();
    const p = db.products[id];
    if (!p || p.status !== 'ACTIVE') return null;
    return projectPublicProduct(db, p);
  }

  function getPublicStore(slug) {
    if (!slug || !SLUG_RE.test(slug)) return null;
    const db = loadDb();
    const s = Object.values(db.stores).find(x => x.slug === slug && x.status === 'ACTIVE');
    if (!s) return null;
    const activeProducts = Object.values(db.products).filter(p => p.store_id === s.id && p.status === 'ACTIVE');
    const categories = Array.from(new Set(activeProducts.map(p => VALID_CATEGORIES.includes(p.category) ? p.category : 'other'))).sort();
    const ss = db.store_settings[s.id];
    return {
      id: s.id,
      slug: s.slug,
      title: s.title,
      description: s.description || '',
      location_label: s.location_label || '',
      headline: s.headline || '',
      logo_path: s.logo_path || null,
      cover_path: s.cover_path || null,
      product_count: activeProducts.length,
      categories,
      currency: ss?.currency || null,
      delivery_fee_minor: ss?.delivery_fee_minor ?? null
    };
  }

  function getPublicStores(search = '') {
    const db = loadDb();
    const q = String(search || '').trim().toLowerCase();
    return Object.values(db.stores)
      .filter(s => s.status === 'ACTIVE' && (!q || s.title.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(s => ({ id: s.id, slug: s.slug, title: s.title, description: s.description || '' }));
  }

  function getPublicMedia(key) {
    if (!key) return null;
    const store = loadMediaStore();
    return store[key] || null;
  }

  function getPublicStoreReviews(slug) {
    const db = loadDb();
    const s = Object.values(db.stores).find(x => x.slug === slug);
    const list = s && Array.isArray(db.store_reviews[s.id]) ? db.store_reviews[s.id] : [];
    const count = list.length;
    const average = count ? Number((list.reduce((acc, r) => acc + r.rating, 0) / count).toFixed(1)) : 0;
    return { average, count, reviews: list };
  }

  function getPublicPlatformBanks() {
    const db = loadDb();
    return (db.platform_banks || PLATFORM_BANKS).filter(b => b.active !== false);
  }

  function computeSiteStats(db) {
    let localAccounts = {};
    try { localAccounts = JSON.parse(localStorage.getItem('bemo-local-users-v1') || '{}'); } catch (_) {}
    const usersCount = Math.max(Object.keys(db.users || {}).length, Object.keys(localAccounts || {}).length, 1);
    const stores = Object.values(db.stores || {});
    const activeStoresCount = stores.filter(s => (s.status || 'ACTIVE') === 'ACTIVE').length;
    const products = Object.values(db.products || {});
    const publishedProductsCount = products.filter(p => p.status === 'ACTIVE').length;
    let localOrders = [];
    try { localOrders = JSON.parse(localStorage.getItem('bemo-orders-local') || '[]'); } catch (_) {}
    const mergedMap = new Map();
    for (const o of (db.orders || [])) mergedMap.set(o.id, o);
    for (const o of localOrders) { if (!mergedMap.has(o.id)) mergedMap.set(o.id, o); }
    const allOrders = Array.from(mergedMap.values());
    const codByCurrency = {};
    for (const o of allOrders) {
      const cur = o.currency || 'IQD';
      codByCurrency[cur] = (codByCurrency[cur] || 0) + (Number(o.total_minor) || 0);
    }
    const commByCurrency = {};
    for (const h of Object.values(db.commission_holds || {})) {
      if (h && ['HELD', 'CAPTURED'].includes(h.state)) {
        const cur = h.currency || 'IQD';
        commByCurrency[cur] = (commByCurrency[cur] || 0) + (Number(h.amount_minor) || 0);
      }
    }
    const pendingTopups = (db.topups || []).filter(t => t.status === 'PENDING').length;
    return {
      total_users: usersCount,
      active_stores: activeStoresCount,
      published_products: publishedProductsCount,
      total_orders: allOrders.length,
      cod_by_currency: codByCurrency,
      commission_by_currency: commByCurrency,
      pending_topups: pendingTopups,
      stores: listAdminWalletTargets(db)
    };
  }

  function getSiteStats() {
    return computeSiteStats(loadDb());
  }

  function getAllStores() {
    return listAdminWalletTargets(loadDb());
  }

  function getAccountWalletSummary(localSession = null, stateSnapshot = null) {
    const db = loadDb();
    const ctx = syncActorAndStore(db, localSession, stateSnapshot);
    const wallet = resolveWalletEntity(db, ctx);
    ensureStoreCurrencyBalance(db, wallet.id, wallet.defaultCurrency);
    const balances = Object.values(db.balances[wallet.id] || {}).filter(b => b && b.currency);
    const acct = db.finance_accounts[wallet.id] || { frozen: false };
    saveDb(db);
    return {
      wallet_id: wallet.id,
      wallet_scope: wallet.isStore ? 'store' : 'account',
      slug: wallet.slug,
      frozen: Boolean(acct.frozen),
      balances
    };
  }

  window.BemoLocalWorkspace = Object.freeze({
    request,
    media,
    uploadStoreImage,
    transferProof,
    getPublicCatalog,
    getPublicProduct,
    getPublicStore,
    getPublicStores,
    getPublicMedia,
    getPublicStoreReviews,
    getPublicPlatformBanks,
    getSiteStats,
    getAllStores,
    getAccountWalletSummary
  });
})();
