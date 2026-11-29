/**
 * BEMO Commercial Buyer Center, Multi-Vendor Cart & Checkout Controller
 * Matches BEMOBuyerCenterCartCheckoutOrders.png
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const live = window.BemoLive;
  const api = window.BemoAccount;
  const params = new URL(location.href).searchParams;

  let lang = params.get('lang') === 'en' ? 'en' : 'ar';
  let activeView = params.get('view') === 'orders' ? 'orders' : 'cart';
  let appliedDiscount = 0;
  let promoCode = '';
  let trackedOrder = null;

  const words = {
    skip: ['انتقل إلى المحتوى', 'Skip to content'],
    flashPromo: ['تخفيضات كبرى حتى 70% + دفع عند الاستلام لجميع الطلبات', 'Mega Sale up to 70% off + COD for all orders'],
    homeLink: ['الرئيسية', 'Home'],
    cartOrdersNav: ['السلة والطلبات', 'Cart & Orders'],
    sellerCenter: ['المتجر', 'Store'],
    help: ['المساعدة', 'Help'],
    search: ['بحث', 'Search'],
    orders: ['طلباتي', 'My Orders'],
    account: ['حسابي', 'Account'],
    kicker: ['مركز المشتري BEMO', 'BEMO BUYER CENTER'],
    cartView: ['سلة التسوق وإتمام الطلب', 'Shopping Bag & Checkout'],
    stepCart: ['سلة المنتجات', 'Bag'],
    stepAddress: ['بيانات التوصيل', 'Shipping'],
    stepConfirm: ['تأكيد COD', 'COD Confirm'],
    cart: ['المنتجات في سلتك', 'Items in your bag'],
    stockNotice: ['ℹ️ الدفع عند الاستلام مستقل لكل متجر. إضافة المنتج للسلة لا تحجز المخزون حتى مراجعة وتجهيز الطلب.', 'ℹ️ COD is paid per seller on arrival. Items in bag are reserved when processed.'],
    deliveryTitle: ['عنوان التوصيل والتواصل', 'Delivery & Contact Details'],
    manageAddresses: ['إدارة العناوين ↗', 'Manage Addresses ↗'],
    savedAddressLabel: ['اختر من عناوينك المحفوظة:', 'Choose from saved addresses:'],
    recipient: ['اسم المستلم الكامل *', 'Full recipient name *'],
    phone: ['رقم الهاتف (للتواصل والتوصيل) *', 'Contact phone number *'],
    country: ['الدولة *', 'Country *'],
    region: ['المحافظة / المنطقة *', 'Region / Governorate *'],
    city: ['المدينة / الحي *', 'City / District *'],
    address: ['العنوان التفصيلي (الشارع، رقم المبنى، أقرب معلم مميز) *', 'Detailed address (Street, building, landmark) *'],
    note: ['ملاحظة توصيل للمندوب (اختيارية)', 'Delivery note (optional)'],
    privacy: ['حماية خصوصية المشتري: تبقى بيانات التواصل والعنوان التفصيلي محمية ولا تُكشف للتاجر إلا عند بدء مراجعة وتجهيز الطلب. المبلغ يُدفع نقدًا عند الاستلام.', 'Buyer Privacy: Your contact details and full address remain protected until order processing begins. Pay cash on delivery.'],
    paymentTitle: ['طريقة الدفع', 'Payment Method'],
    summary: ['ملخص الطلب', 'Order Summary'],
    subtotal: ['إجمالي المنتجات:', 'Products subtotal:'],
    platformFee: ['عمولة منصة BEMO:', 'BEMO platform fee:'],
    grandTotal: ['الإجمالي عند الاستلام:', 'Total payable on delivery:'],
    confirm: ['أوافق على تفاصيل التوصيل والشروط والدفع عند الاستلام لكل متجر.', 'I agree to delivery details, terms, and COD payment per store.'],
    place: ['إتمام الطلب — الدفع عند الاستلام ➔', 'Place COD order ➔'],
    trackOrders: ['📦 متابعة في قائمة طلباتي ➔', '📦 Track in My Orders ➔'],
    keepShopping: ['العودة للرئيسية', 'Back to Home'],
    successTitle: ['تم إنشاء وإرسال طلبك بنجاح!', 'Your order has been placed successfully!'],
    successSub: ['تم تسجيل طلبك وإرساله للمراجعة والتجهيز. يمكنك متابعة حالته والجدول الزمني من تبويب طلباتي.', 'Your order has been registered for review and preparation. Track progress in My Orders tab.'],
    emptyCartTitle: ['سلتك فارغة حالياً', 'Your bag is empty'],
    emptyCartCopy: ['تصفح الصفحة الرئيسية واختر منتجاتك المفضلة للبدء بالتسوق!', 'Explore our home storefront to start shopping!'],
    startShopping: ['تصفح الرئيسية ➔', 'Browse Home ➔'],
    remove: ['حذف', 'Remove'],
    inStock: ['متوفر بالمخزون', 'In stock'],
    promoValid: ['تم تطبيق خصم 10% بنجاح!', '10% discount applied successfully!'],
    promoInvalid: ['كود الخصم غير صحيح أو منتهي', 'Invalid or expired promo code'],
    requiredFields: ['يرجى ملء جميع الحقول الإلزامية لعنوان التوصيل', 'Please fill in all required delivery fields'],
    consentRequired: ['يرجى الموافقة على شروط الطلب والدفع عند الاستلام', 'Please confirm order and COD terms']
  };

  const t = k => words[k]?.[lang === 'ar' ? 0 : 1] || k;

  function formatMoney(amount, currency = 'USD', minorAmount = null) {
    if (minorAmount != null && Number.isSafeInteger(minorAmount) && live?.money && /^[A-Z]{3}$/.test(currency)) {
      return live.money(minorAmount, currency, lang);
    }
    if (window.BemoRegion && typeof amount === 'number' && currency === 'USD') {
      return window.BemoRegion.formatMoney(amount, lang !== 'en');
    }
    if (typeof amount !== 'number') return `$${amount}`;
    if (currency === 'USD') return `$${amount.toFixed(2)}`;
    if (currency === 'EGP') return `${Math.round(amount)} EGP`;
    if (currency === 'SAR') return `${amount.toFixed(2)} ر.س`;
    if (currency === 'IQD') return `${Math.round(amount).toLocaleString()} د.ع`;
    return `${amount.toFixed(2)} ${currency}`;
  }

  function language() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-t]').forEach(n => {
      n.textContent = t(n.dataset.t);
    });
    $('languageButton').textContent = lang === 'ar' ? 'English' : 'العربية';
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
    renderCart();
  }

  // Load Saved Profile / Defaults
  function loadSavedAddress() {
    try {
      const saved = JSON.parse(localStorage.getItem('bemo-profile-defaults') || '{}');
      if (saved.recipient && !$('recipient').value) $('recipient').value = saved.recipient;
      if (saved.phone && !$('phone').value) $('phone').value = saved.phone;
      if (saved.country && !$('country').value) $('country').value = saved.country;
      if (saved.region && !$('region').value) $('region').value = saved.region;
      if (saved.city && !$('city').value) $('city').value = saved.city;
      if (saved.address && !$('address').value) $('address').value = saved.address;
    } catch (_) {}
  }

  function saveCurrentAddress() {
    try {
      const data = {
        recipient: $('recipient').value.trim(),
        phone: $('phone').value.trim(),
        country: $('country').value.trim(),
        region: $('region').value.trim(),
        city: $('city').value.trim(),
        address: $('address').value.trim()
      };
      localStorage.setItem('bemo-profile-defaults', JSON.stringify(data));
    } catch (_) {}
  }

  // Auto-save address inputs on blur
  ['recipient', 'phone', 'country', 'region', 'city', 'address'].forEach(id => {
    $(id)?.addEventListener('blur', saveCurrentAddress);
  });

  // Resolve item details against local workspace + static catalog
  function resolveItem(cartItem) {
    const localRows = window.BemoLocalWorkspace?.getPublicCatalog({ limit_count: 100 }) || [];
    let matchedProd = null;
    let matchedVariant = null;
    let isNative = false;

    for (const lp of localRows) {
      if (lp.id === cartItem.product_id || lp.id === cartItem.variant_id || (lp.variants && lp.variants.some(v => v.id === cartItem.variant_id))) {
        matchedProd = lp;
        matchedVariant = lp.variants?.find(v => v.id === cartItem.variant_id) || lp.variants?.[0];
        isNative = true;
        break;
      }
    }

    if (!matchedProd) {
      const catalog = window.BEMO_CATALOG || [];
      for (const p of catalog) {
        if (p.id === cartItem.variant_id || (p.variants && p.variants.some(v => v.id === cartItem.variant_id))) {
          matchedProd = p;
          matchedVariant = p.variants?.find(v => v.id === cartItem.variant_id) || p.variants?.[0];
          break;
        }
      }
    }

    const currency = cartItem.currency || matchedVariant?.currency || matchedProd?.currency || 'USD';
    const scale = 10 ** (live?.digits(currency) ?? 2);
    const localImg = matchedProd?.media?.[0]?.storage_key ? (window.BemoLocalWorkspace?.getPublicMedia(matchedProd.media[0].storage_key) || '') : '';
    const title = matchedProd?.ar || matchedProd?.name || matchedProd?.title || cartItem.title || 'منتج BEMO';
    const store_title = matchedProd?.store_title || matchedProd?.store || cartItem.store_title || 'Noor Fashion';
    const store_slug = matchedProd?.store_slug || cartItem.store_slug || 'noor-fashion';
    const product_id = matchedProd?.id || cartItem.product_id || cartItem.variant_id.split('-v')[0];
    const image = localImg || cartItem.image || matchedProd?.image || (matchedProd?.images && matchedProd.images[0]) || 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=400&auto=format&fit=crop&q=80';
    const price_minor = matchedVariant?.price_minor ?? (cartItem.price_minor || null);
    if (price_minor != null && currency !== 'USD') isNative = true;
    const price = price_minor != null ? (price_minor / scale) : (matchedProd?.price || 45);
    const variant_label = matchedVariant?.label || cartItem.variant_label || (lang === 'ar' ? 'اللون / المقاس القياسي' : 'Standard option');
    const delivery_fee_minor = matchedProd?.delivery_fee_minor ?? cartItem.delivery_fee_minor ?? null;
    const delivery_fee = delivery_fee_minor != null ? (delivery_fee_minor / scale) : (matchedProd?.delivery_fee || 45);
    const qty = cartItem.quantity || 1;

    return {
      variant_id: cartItem.variant_id,
      product_id,
      quantity: qty,
      title,
      store_title,
      store_slug,
      image,
      price,
      price_minor: isNative && price_minor != null ? price_minor : (currency !== 'USD' ? Math.round(price * scale) : null),
      currency,
      variant_label,
      delivery_fee,
      delivery_fee_minor: isNative && delivery_fee_minor != null ? delivery_fee_minor : (currency !== 'USD' ? Math.round(delivery_fee * scale) : null),
      isNative,
      line_total: price * qty,
      line_total_minor: isNative && price_minor != null ? (price_minor * qty) : null
    };
  }

  function renderCart() {
    const rawCart = live.cart();
    const totalQty = rawCart.reduce((acc, it) => acc + (it.quantity || 1), 0);
    if ($('headerCartCount')) $('headerCartCount').textContent = String(totalQty);
    const container = $('cartGroupedContainer');
    const headerCount = $('cartHeaderCount');
    const placeBtn = $('placeOrderBtn');

    if (!rawCart.length) {
      headerCount.textContent = lang === 'ar' ? '0 منتجات' : '0 items';
      container.innerHTML = `
        <div style="text-align:center;padding:48px 20px;background:var(--bemo-surface-secondary,#FAFAFA);border-radius:12px;border:1px dashed var(--bemo-border,#DDD);">
          <div style="font-size:48px;margin-bottom:12px;">🛍️</div>
          <h3 style="font-size:18px;font-weight:800;margin:0 0 8px;color:var(--bemo-text,#171717);">${t('emptyCartTitle')}</h3>
          <p style="color:var(--bemo-muted,#737373);font-size:13px;max-width:400px;margin:0 auto 20px;">${t('emptyCartCopy')}</p>
          <a href="index.html?lang=${lang}" class="btn-place-order-orange" style="display:inline-block;width:auto;padding:10px 24px;text-decoration:none;">
            ${t('startShopping')}
          </a>
        </div>
      `;
      $('summaryItemsTotal').textContent = formatMoney(0);
      $('summaryDeliveryStores').innerHTML = '';
      $('summaryGrandTotal').textContent = formatMoney(0);
      placeBtn.disabled = true;
      return;
    }

    placeBtn.disabled = false;
    const items = rawCart.map(resolveItem);
    headerCount.textContent = lang === 'ar' ? `${items.length} منتجات` : `${items.length} items`;

    // Group items by store_title
    const groups = {};
    for (const item of items) {
      const storeKey = item.store_title;
      if (!groups[storeKey]) {
        groups[storeKey] = {
          store_title: item.store_title,
          store_slug: item.store_slug,
          delivery_fee: item.delivery_fee,
          delivery_fee_minor: item.delivery_fee_minor,
          currency: item.currency,
          isNative: item.isNative,
          items: []
        };
      }
      groups[storeKey].items.push(item);
    }

    // Render Store Groups
    container.innerHTML = Object.values(groups).map(group => {
      const storeInitials = group.store_title.slice(0, 2).toUpperCase();
      const itemsHtml = group.items.map(item => `
        <div class="cart-item-row" data-variant-id="${item.variant_id}">
          <img src="${item.image}" alt="${item.title}" class="cart-item-thumb" loading="lazy">
          <div class="cart-item-details">
            <h3 class="cart-item-title">
              <a href="product.html?id=${item.product_id}&lang=${lang}">${item.title}</a>
            </h3>
            <span class="cart-item-variant">${item.variant_label}</span>
            <p class="cart-stock-status">✓ ${t('inStock')}</p>
          </div>

          <!-- Quantity Stepper -->
          <div class="cart-item-stepper-wrap">
            <button type="button" class="cart-step-btn" data-action="minus" data-id="${item.variant_id}">−</button>
            <input type="text" class="cart-step-input" value="${item.quantity}" readonly>
            <button type="button" class="cart-step-btn" data-action="plus" data-id="${item.variant_id}">+</button>
          </div>

          <!-- Price & Action -->
          <div class="cart-item-pricing">
            <span class="cart-line-price">${formatMoney(item.line_total, item.currency, item.line_total_minor)}</span>
            <span class="cart-unit-price">${formatMoney(item.price, item.currency, item.price_minor)} / قطعة</span>
          </div>

          <div class="cart-item-actions">
            <button type="button" class="cart-action-icon-btn" data-action="delete" data-id="${item.variant_id}" title="${t('remove')}">
              <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/></svg>
            </button>
          </div>
        </div>
      `).join('');

      return `
        <div class="store-group-box">
          <div class="store-group-header">
            <div class="store-brand-info">
              <span class="store-avatar-circle">${storeInitials}</span>
              <a href="store.html?store=${group.store_slug}&lang=${lang}" class="store-name-link">${group.store_title}</a>
              <span class="verified-tag-green">✔ ${lang === 'ar' ? 'موثق' : 'Verified'}</span>
              <span class="store-slug-dim">@${group.store_slug}</span>
            </div>
            <div class="store-delivery-meta">
              <span class="delivery-fee-badge">🚚 ${formatMoney(group.delivery_fee, group.currency, group.delivery_fee_minor)} · ${lang === 'ar' ? '2-4 أيام' : '2-4 days'}</span>
              <a href="store.html?store=${group.store_slug}&lang=${lang}" class="visit-store-anchor">${lang === 'ar' ? 'زيارة المتجر ➔' : 'Visit store ➔'}</a>
            </div>
          </div>
          <div class="store-items-list">
            ${itemsHtml}
          </div>
        </div>
      `;
    }).join('');

    // Update Summary Sidebar
    const subtotal = items.reduce((acc, it) => acc + it.line_total, 0);
    const totalDelivery = Object.values(groups).reduce((acc, g) => acc + g.delivery_fee, 0);
    const activeCurrency = items[0]?.currency || 'USD';
    const allNative = items.every(it => it.line_total_minor != null && it.currency === activeCurrency);
    const subtotalMinor = allNative ? items.reduce((acc, it) => acc + it.line_total_minor, 0) : null;
    const totalDeliveryMinor = allNative ? Object.values(groups).reduce((acc, g) => acc + (g.delivery_fee_minor || 0), 0) : null;

    $('summaryItemsTotal').textContent = formatMoney(subtotal, activeCurrency, subtotalMinor);

    // Delivery Breakdown
    $('summaryDeliveryStores').innerHTML = Object.values(groups).map(g => `
      <div class="summary-delivery-row">
        <span>${lang === 'ar' ? 'توصيل ' + g.store_title : g.store_title + ' Delivery'}:</span>
        <strong>${formatMoney(g.delivery_fee, g.currency, g.delivery_fee_minor)}</strong>
      </div>
    `).join('');

    // Promo Discount
    const discountAmount = appliedDiscount > 0 ? subtotal * appliedDiscount : 0;
    const discountMinor = subtotalMinor != null ? Math.round(subtotalMinor * appliedDiscount) : null;
    if (discountAmount > 0) {
      $('discountRow').hidden = false;
      $('discountLabel').textContent = `${lang === 'ar' ? 'خصم كود ' : 'Discount '}${promoCode}:`;
      $('discountValue').textContent = `-${formatMoney(discountAmount, activeCurrency, discountMinor)}`;
    } else {
      $('discountRow').hidden = true;
    }

    const grandTotal = Math.max(0, (subtotal + totalDelivery) - discountAmount);
    const grandMinor = (subtotalMinor != null && totalDeliveryMinor != null) ? Math.max(0, (subtotalMinor + totalDeliveryMinor) - (discountMinor || 0)) : null;
    $('summaryGrandTotal').textContent = formatMoney(grandTotal, activeCurrency, grandMinor);
  }

  // Cart Stepper & Delete Click Delegation
  $('cartGroupedContainer')?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const rawCart = live.cart();
    const item = rawCart.find(x => x.variant_id === id);

    if (action === 'delete') {
      live.set(id, 0);
      renderCart();
    } else if (action === 'plus' && item) {
      live.set(id, item.quantity + 1, item.title);
      renderCart();
    } else if (action === 'minus' && item) {
      if (item.quantity > 1) {
        live.set(id, item.quantity - 1, item.title);
      } else {
        live.set(id, 0);
      }
      renderCart();
    }
  });

  // Promo Code Voucher Application
  $('applyPromoBtn')?.addEventListener('click', () => {
    const input = $('promoInput');
    const val = input.value.trim().toUpperCase();
    const feedback = $('promoFeedback');

    if (['BEMO10', 'SAVE10', 'WELCOME'].includes(val)) {
      appliedDiscount = 0.10;
      promoCode = val;
      feedback.className = 'promo-feedback-text success';
      feedback.textContent = t('promoValid');
      feedback.hidden = false;
    } else if (val) {
      appliedDiscount = 0;
      promoCode = '';
      feedback.className = 'promo-feedback-text error';
      feedback.textContent = t('promoInvalid');
      feedback.hidden = false;
    } else {
      appliedDiscount = 0;
      promoCode = '';
      feedback.hidden = true;
    }
    renderCart();
  });

  // Place COD Order
  $('placeOrderBtn')?.addEventListener('click', async () => {
    const errorEl = $('error');
    errorEl.hidden = true;

    // Validate Address fields
    const recipient = $('recipient').value.trim();
    const phone = $('phone').value.trim();
    const country = $('country').value.trim();
    const region = $('region').value.trim();
    const city = $('city').value.trim();
    const address = $('address').value.trim();
    const note = $('note').value.trim();

    if (!recipient || !phone || !country || !region || !city || !address) {
      errorEl.textContent = t('requiredFields');
      errorEl.hidden = false;
      $('deliverySection').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!$('confirmQuote').checked) {
      errorEl.textContent = t('consentRequired');
      errorEl.hidden = false;
      return;
    }

    saveCurrentAddress();

    const rawCart = live.cart();
    if (!rawCart.length) {
      renderCart();
      return;
    }

    const items = rawCart.map(resolveItem);
    let orderId = `BEMO-ORD-${Math.floor(100000 + Math.random() * 900000)}`;
    const deliveryObj = { recipient, phone, country, region, city, address, note };
    let placedViaScope = false;

    if (api && api.getState().phase === 'ready') {
      try {
        const res = await api.orderScope().request('bemo_place_order', {
          items: items.map(it => ({
            variant_id: it.variant_id,
            quantity: it.quantity,
            title: it.title,
            variant_label: it.variant_label,
            price: it.price,
            currency: it.currency,
            store_title: it.store_title,
            store_slug: it.store_slug
          })),
          delivery: deliveryObj,
          promo_code: promoCode || null
        });
        if (!res.error && res.data?.orders?.[0]?.id) {
          orderId = res.data.orders[0].id;
          placedViaScope = true;
        }
      } catch (_) {}
    }

    if (!placedViaScope) {
      const activeCurrency = items[0]?.currency || 'USD';
      const subtotal = items.reduce((acc, it) => acc + it.line_total, 0);
      const scale = 10 ** (live?.digits(activeCurrency) ?? 2);
      const localOrder = {
        id: orderId,
        created_at: new Date().toISOString(),
        accepted_at: null,
        state: 'PENDING_SELLER',
        currency: activeCurrency,
        items: items.map(it => ({
          variant_id: it.variant_id,
          title: it.title,
          variant_label: it.variant_label,
          quantity: it.quantity,
          unit_price_minor: Math.round(it.price * (10 ** (live?.digits(it.currency) ?? 2))),
          currency: it.currency,
          store_title: it.store_title,
          image: it.image
        })),
        delivery: deliveryObj,
        total_minor: Math.round(subtotal * scale),
        events: [
          { action: 'ORDER_CREATED', state: 'PENDING_SELLER', created_at: new Date().toISOString() }
        ]
      };
      try {
        const prevOrders = JSON.parse(localStorage.getItem('bemo-orders-local') || '[]');
        prevOrders.unshift(localOrder);
        localStorage.setItem('bemo-orders-local', JSON.stringify(prevOrders));
      } catch (_) {}
    }

    const summaryBox = $('instantOrderSummary');
    if (summaryBox) {
      summaryBox.hidden = true;
      const storeDeliveries = new Map();
      for (const it of items) {
        if (!storeDeliveries.has(it.store_title)) {
          storeDeliveries.set(it.store_title, { fee: it.delivery_fee || 0, minor: it.delivery_fee_minor });
        }
      }
      const subtotalVal = items.reduce((acc, it) => acc + it.line_total, 0);
      const delivVal = Array.from(storeDeliveries.values()).reduce((acc, x) => acc + x.fee, 0);
      const curCode = items[0]?.currency || 'IQD';
      const allNat = items.every(it => it.line_total_minor != null && it.currency === curCode);
      const subMin = allNat ? items.reduce((acc, it) => acc + it.line_total_minor, 0) : null;
      const delMin = allNat ? Array.from(storeDeliveries.values()).reduce((acc, x) => acc + (x.minor || 0), 0) : null;
      summaryBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--bemo-border);padding-bottom:10px;margin-bottom:12px;">
          <strong style="font-size:15px;">📄 ${lang==='ar'?'ملخص الطلب الفوري — BEMO':'Instant Order Summary — BEMO'}</strong>
          <button type="button" id="doPrintSummaryBtn" class="secondary-button" style="padding:4px 12px;font-size:12px;">🖨️ ${lang==='ar'?'طباعة':'Print'}</button>
        </div>
        <p style="margin:4px 0;font-size:13px;"><strong>${lang==='ar'?'رقم الطلب:':'Order ID:'}</strong> <code dir="ltr">#${orderId}</code></p>
        <p style="margin:4px 0;font-size:13px;"><strong>${lang==='ar'?'المستلم والعنوان:':'Recipient & Address:'}</strong> ${recipient} · ${phone} · ${[city, region, country].filter(Boolean).join('، ')} — ${address}</p>
        <ul style="margin:10px 0;padding-inline-start:20px;font-size:13px;">
          ${items.map(it => `<li>${it.title} (${it.variant_label}) × ${it.quantity} — ${formatMoney(it.line_total, it.currency, it.line_total_minor)}</li>`).join('')}
        </ul>
        <p style="margin:4px 0;font-size:14px;font-weight:800;color:#FF5000;">${lang==='ar'?'الإجمالي المستحق عند الاستلام:':'COD Total:'} ${formatMoney(subtotalVal + delivVal, curCode, (subMin != null && delMin != null) ? subMin + delMin : null)}</p>
        <small style="color:var(--bemo-muted);">${lang==='ar'?'* يصدر الوصل الإلكتروني الرسمي الكامل بالباركود من تبويب طلباتي عند مراجعة واعتماد الطلب.':'* Official barcode receipt is issued in My Orders once processed.'}</small>
      `;
      $('printInstantSummaryBtn')?.addEventListener('click', () => {
        summaryBox.hidden = !summaryBox.hidden;
      }, { once: false });
      $('doPrintSummaryBtn')?.addEventListener('click', () => window.print());
    }

    // Clear bag
    live.clear();

    // Show 5-Stage Stepper Success View
    if ($('buyerCenterLayout')) {
      $('buyerCenterLayout').hidden = true;
      $('buyerCenterLayout').style.display = 'none';
    }
    if ($('successSection')) {
      $('successSection').hidden = false;
      $('successSection').style.display = '';
    }
    $('orderReference').textContent = `#${orderId}`;
    $('deliveryEta').textContent = lang === 'ar' ? 'خلال 2 إلى 4 أيام عمل' : 'Within 2–4 business days';
    $('step1')?.classList.remove('active');
    $('step2')?.classList.remove('active');
    $('step3')?.classList.add('active');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // --- Unified Buyer Orders & Tracking Center ---
  const buyerCardStates = {
    PENDING_SELLER: ['⏳ قيد المراجعة والتجهيز', '⏳ In review & processing'],
    ACCEPTED: ['⏳ قيد المراجعة والتجهيز', '⏳ In review & processing'],
    PACKING: ['📦 قيد التجهيز والتغليف', '📦 Packing & preparation'],
    PACKED: ['📦 جاهز للشحن', '📦 Packed'],
    SHIPPED: ['🚚 في الطريق للتسليم', '🚚 Out for delivery'],
    DELIVERY_ATTEMPTED: ['📍 وصل المندوب لموقعك', '📍 Driver arrived'],
    DELIVERED: ['✅ تم التسليم بنجاح', '✅ Delivered'],
    REJECTED_BY_SELLER: ['❌ تعذر تأكيد الطلب', '❌ Could not confirm'],
    CANCELLED_BY_BUYER_PRE_ACCEPT: ['❌ تم الإلغاء', '❌ Cancelled'],
    CANCELLED_BY_SUPPORT: ['❌ ملغي من الدعم', '❌ Cancelled by support'],
    CANCEL_REQUESTED: ['📝 طلب إلغاء قيد المراجعة', '📝 Cancellation requested'],
    RETURN_REQUESTED: ['🔄 طلب إرجاع قيد المراجعة', '🔄 Return requested'],
    RETURN_IN_REVIEW: ['🔍 الإرجاع قيد الفحص', '🔍 Return under review'],
    RETURNED: ['✅ تم استلام المرتجع', '✅ Return received'],
    FAILED_DELIVERY: ['⚠️ تعذر التسليم', '⚠️ Delivery failed'],
    ESCALATED_TO_SUPPORT: ['🎧 قيد متابعة الدعم', '🎧 Under support review'],
    CLOSED: ['✅ مكتمل ومغلق', '✅ Closed']
  };

  const trackStates = {
    PENDING_SELLER: ['تم استلام الطلب (بانتظار قبول التاجر)', 'Order received (awaiting seller acceptance)'],
    ACCEPTED: ['تم قبول الطلب من التاجر', 'Accepted by seller'],
    PACKING: ['جاري التجهيز والتغليف', 'Packing order'],
    SHIPPED: ['خرج مع المندوب للتوصيل', 'Out for delivery'],
    DELIVERY_ATTEMPTED: ['وصل المندوب للموقع', 'Driver arrived'],
    DELIVERED: ['تم التسليم بنجاح', 'Delivered'],
    REJECTED_BY_SELLER: ['رفضه التاجر', 'Rejected by seller'],
    CANCELLED_BY_BUYER_PRE_ACCEPT: ['ألغاه المشتري قبل القبول', 'Cancelled by buyer'],
    CANCELLED_BY_SUPPORT: ['ألغاه الدعم', 'Cancelled by support'],
    ESCALATED_TO_SUPPORT: ['أُحيل للدعم', 'Escalated to support'],
    ORDER_CREATED: ['تم تسجيل الطلب بنجاح', 'Order placed']
  };

  const dom = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  function labelFrom(map, key) {
    const entry = map[key];
    if (!entry) return key || '—';
    return entry[lang === 'ar' ? 0 : 1];
  }

  function setActiveView(view) {
    activeView = view === 'orders' ? 'orders' : 'cart';
    const tabCart = $('tabCartBtn');
    const tabOrders = $('tabOrdersBtn');
    const wizard = $('cartWizardStrip');
    const cartLayout = $('buyerCenterLayout');
    const successSec = $('successSection');
    const ordersSec = $('buyerOrdersSection');

    if (tabCart && tabOrders) {
      const isCart = activeView === 'cart';
      tabCart.classList.toggle('active', isCart);
      tabOrders.classList.toggle('active', !isCart);
      tabCart.setAttribute('aria-current', isCart ? 'page' : 'false');
      tabOrders.setAttribute('aria-current', !isCart ? 'page' : 'false');
      tabCart.style.background = isCart ? '#FF5000' : 'var(--bemo-surface)';
      tabCart.style.color = isCart ? '#fff' : 'var(--bemo-text)';
      tabCart.style.border = isCart ? 'none' : '1px solid var(--bemo-border)';
      tabOrders.style.background = !isCart ? '#FF5000' : 'var(--bemo-surface)';
      tabOrders.style.color = !isCart ? '#fff' : 'var(--bemo-text)';
      tabOrders.style.border = !isCart ? 'none' : '1px solid var(--bemo-border)';
    }

    if (activeView === 'orders') {
      if (wizard) { wizard.hidden = true; wizard.style.display = 'none'; }
      if (cartLayout) { cartLayout.hidden = true; cartLayout.style.display = 'none'; }
      if (successSec) { successSec.hidden = true; successSec.style.display = 'none'; }
      if (ordersSec) { ordersSec.hidden = false; ordersSec.style.display = 'grid'; }
      loadBuyerOrders();
    } else {
      if (ordersSec) { ordersSec.hidden = true; ordersSec.style.display = 'none'; }
      if (wizard) { wizard.hidden = false; wizard.style.display = ''; }
      if (successSec && !successSec.hidden) {
        if (cartLayout) { cartLayout.hidden = true; cartLayout.style.display = 'none'; }
      } else {
        if (cartLayout) { cartLayout.hidden = false; cartLayout.style.display = ''; }
      }
    }

    const u = new URL(location.href);
    u.searchParams.set('lang', lang);
    u.searchParams.set('view', activeView);
    history.replaceState(null, '', u);
  }

  $('tabCartBtn')?.addEventListener('click', () => setActiveView('cart'));
  $('tabOrdersBtn')?.addEventListener('click', () => setActiveView('orders'));
  $('goToMyOrdersTabBtn')?.addEventListener('click', () => setActiveView('orders'));
  $('closeBuyerTrackBtn')?.addEventListener('click', () => {
    trackedOrder = null;
    if ($('buyerOrderTrackPanel')) {
      $('buyerOrderTrackPanel').hidden = true;
      $('buyerOrderTrackPanel').style.display = 'none';
    }
  });
  $('refreshBuyerOrdersBtn')?.addEventListener('click', () => loadBuyerOrders());

  async function fetchFullOrder(orderStub) {
    if (api && api.getState().phase === 'ready' && !String(orderStub.id).startsWith('BEMO-ORD-')) {
      try {
        const res = await api.orderScope().request('bemo_get_order', { order_id: orderStub.id });
        if (!res.error && res.data) return res.data;
      } catch (_) {}
    }
    return orderStub;
  }

  async function openBuyerTrack(orderStub, showReceiptImmediately = false) {
    const o = await fetchFullOrder(orderStub);
    trackedOrder = o;
    const panel = $('buyerOrderTrackPanel');
    const titleEl = $('buyerTrackTitle');
    const bodyEl = $('buyerTrackBody');
    const rcptEl = $('buyerTrackReceiptArea');
    if (!panel || !bodyEl || !rcptEl) return;

    panel.hidden = false;
    panel.style.display = 'grid';
    rcptEl.replaceChildren();
    bodyEl.replaceChildren();

    const stateLabel = labelFrom(trackStates, o.state);
    titleEl.textContent = `${o.store_title} · ${stateLabel}`;

    const refP = dom('div');
    refP.style.cssText = 'display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px;';
    const codeSpan = dom('code', `#${o.id}`);
    codeSpan.dir = 'ltr';
    refP.append(codeSpan, dom('span', new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(o.created_at))));
    bodyEl.append(refP);

    // Full 6-stage tracking progress (revealing Seller Acceptance stage here in Tracking view)
    const recorded = new Set((o.events || []).flatMap(ev => [ev.state, ev.action]));
    recorded.add(o.state);
    recorded.add('PENDING_SELLER');
    if (o.accepted_at) recorded.add('ACCEPTED');

    const stages = [
      ['PENDING_SELLER', 'تم تسجيل الطلب', 'Placed'],
      ['ACCEPTED', 'قبول التاجر للطلب', 'Seller Accepted'],
      ['PACKING', 'تجهيز وتغليف الطلب', 'Packing'],
      ['SHIPPED', 'في الطريق للتوصيل', 'Out for Delivery'],
      ['DRIVER_ARRIVED', 'وصول المندوب', 'Driver Arrived'],
      ['DELIVERED', 'تم الاستلام بنجاح', 'Delivered']
    ];

    const trackBox = dom('ol', null, 'delivery-progress');
    trackBox.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;list-style:none;padding:12px;margin:0;background:var(--bemo-surface-secondary);border-radius:10px;border:1px solid var(--bemo-border);';
    for (const [key, ar, en] of stages) {
      const done = recorded.has(key);
      const item = dom('li');
      item.style.cssText = `padding:8px 10px;border-radius:8px;font-size:12px;display:flex;align-items:center;gap:6px;background:${done ? '#ECFDF5' : 'var(--bemo-surface)'};border:1px solid ${done ? '#10B981' : 'var(--bemo-border)'};color:${done ? '#065F46' : 'var(--bemo-muted)'};font-weight:${done ? '700' : '600'};`;
      item.append(dom('span', done ? '✓' : '○'), dom('span', lang === 'ar' ? ar : en));
      trackBox.append(item);
    }
    bodyEl.append(trackBox);

    if (o.accepted_at) {
      const accInfo = dom('div', `${lang === 'ar' ? '✓ تم قبول الطلب من قِبل المتجر وتأكيد توفر المخزون في:' : '✓ Accepted by merchant & stock confirmed at:'} ${new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(o.accepted_at))}`);
      accInfo.style.cssText = 'background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;padding:10px 14px;border-radius:8px;font-size:13px;font-weight:700;';
      bodyEl.append(accInfo);
    } else if (o.state === 'PENDING_SELLER') {
      const pendInfo = dom('div', lang === 'ar' ? '⏳ الطلب بانتظار قبول التاجر ومراجعة المخزون قبل تسليم الشحنة للمندوب.' : '⏳ Order is awaiting seller acceptance & inventory confirmation.');
      pendInfo.style.cssText = 'background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;padding:10px 14px;border-radius:8px;font-size:13px;font-weight:700;';
      bodyEl.append(pendInfo);
    }

    // Items list
    if (Array.isArray(o.items) && o.items.length) {
      const ul = dom('ul');
      ul.style.cssText = 'margin:4px 0;padding-inline-start:18px;font-size:13px;display:grid;gap:4px;';
      for (const it of o.items) {
        const lineMinor = (it.unit_price_minor || 0) * (it.quantity || 1);
        ul.append(dom('li', `${it.title} (${it.variant_label || ''}) × ${it.quantity} — ${formatMoney(lineMinor / (10 ** (live?.digits(it.currency || o.currency) ?? 2)), it.currency || o.currency, lineMinor)}`));
      }
      bodyEl.append(ul);
    }

    if (o.total_minor != null) {
      const totP = dom('p', `${lang === 'ar' ? 'الإجمالي المستحق عند الاستلام (شامل التوصيل):' : 'Total payable on delivery:'} ${formatMoney(0, o.currency || 'IQD', o.total_minor)}`);
      totP.style.cssText = 'margin:0;font-size:14px;font-weight:800;color:#FF5000;';
      bodyEl.append(totP);
    }

    if (o.delivery) {
      const d = o.delivery;
      const dCard = dom('div');
      dCard.style.cssText = 'background:var(--bemo-surface-secondary);border:1px solid var(--bemo-border);padding:12px;border-radius:8px;font-size:12px;display:grid;gap:4px;';
      dCard.append(
        dom('strong', lang === 'ar' ? '📍 بيانات التوصيل المعتمدة:' : '📍 Delivery details:'),
        dom('span', `${d.recipient || ''} · ${d.phone || ''}`),
        dom('span', [d.city, d.region, d.country, d.address].filter(Boolean).join(' — '))
      );
      bodyEl.append(dCard);
    }

    if (Array.isArray(o.events) && o.events.length) {
      const histWrap = dom('details');
      histWrap.open = true;
      histWrap.append(dom('summary', lang === 'ar' ? 'السجل الزمني الدقيق للطلب' : 'Order Timeline'));
      const evList = dom('ol');
      evList.style.cssText = 'font-size:12px;padding-inline-start:20px;margin:6px 0 0;display:grid;gap:4px;';
      for (const ev of o.events) {
        evList.append(dom('li', `${labelFrom(trackStates, ev.state || ev.action)} · ${new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ev.created_at))}`));
      }
      histWrap.append(evList);
      bodyEl.append(histWrap);
    }

    // Actions Row (Receipt + Cancel Pre-Accept)
    const acts = dom('div');
    acts.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;';

    const showReceiptFn = async () => {
      rcptEl.replaceChildren();
      if (api && api.getState().phase === 'ready' && !String(o.id).startsWith('BEMO-ORD-') && window.BemoReceipt) {
        try {
          const res = await api.orderScope().request('bemo_order_receipt', { order_id: o.id });
          if (!res.error && res.data) {
            window.BemoReceipt(rcptEl, res.data, lang, live.money, labelFrom(trackStates, res.data.state));
            return;
          }
        } catch (_) {}
      }
      // Fallback printable local receipt snapshot
      const box = dom('div');
      box.style.cssText = 'background:var(--bemo-surface-secondary);border:1px solid var(--bemo-border);padding:14px;border-radius:10px;margin-top:10px;font-size:13px;';
      box.append(
        dom('strong', `${lang === 'ar' ? '📄 ملخص ووصول الطلب' : 'Order Summary'} #${o.id}`),
        dom('p', `${lang === 'ar' ? 'المتجر:' : 'Store:'} ${o.store_title}`),
        dom('p', `${lang === 'ar' ? 'الحالة:' : 'Status:'} ${labelFrom(trackStates, o.state)}`),
        dom('p', `${lang === 'ar' ? 'الإجمالي COD:' : 'COD Total:'} ${formatMoney(0, o.currency || 'IQD', o.total_minor)}`)
      );
      const printB = dom('button', lang === 'ar' ? '🖨️ طباعة الوصل' : 'Print Receipt', 'secondary-button');
      printB.type = 'button';
      printB.onclick = () => window.print();
      box.append(printB);
      rcptEl.append(box);
    };

    const rcptBtn = dom('button', lang === 'ar' ? '📄 عرض الوصل الإلكتروني والباركود' : 'View Electronic Receipt', 'secondary-button');
    rcptBtn.type = 'button';
    rcptBtn.onclick = showReceiptFn;
    acts.append(rcptBtn);

    if (o.state === 'PENDING_SELLER' && api && api.getState().phase === 'ready' && !String(o.id).startsWith('BEMO-ORD-')) {
      const cancelBtn = dom('button', lang === 'ar' ? 'إلغاء الطلب' : 'Cancel order', 'secondary-button');
      cancelBtn.type = 'button';
      cancelBtn.onclick = async () => {
        if (!window.confirm(lang === 'ar' ? 'هل تريد إلغاء هذا الطلب قبل تجهيزه؟' : 'Cancel this order?')) return;
        const r = await api.orderScope().request('bemo_order_action', {
          order_id: o.id,
          action: 'CANCEL',
          reason: '',
          expected_version: o.version || 1,
          request_id: crypto.randomUUID()
        });
        if (!r.error) {
          await loadBuyerOrders();
          await openBuyerTrack({ ...o, state: 'CANCELLED_BY_BUYER_PRE_ACCEPT' });
        }
      };
      acts.append(cancelBtn);
    }

    bodyEl.append(acts);
    if (showReceiptImmediately) await showReceiptFn();
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function loadBuyerOrders() {
    const listEl = $('buyerOrdersRows');
    const guestBanner = $('buyerOrdersGuestBanner');
    if (!listEl) return;

    listEl.replaceChildren(dom('p', lang === 'ar' ? 'جاري تحميل طلباتك...' : 'Loading your orders...'));
    let remoteOrders = [];
    const signedIn = Boolean(api && api.getState().phase === 'ready');
    if (guestBanner) guestBanner.hidden = signedIn;

    if (signedIn) {
      try {
        const res = await api.orderScope().request('bemo_list_orders', { view_as: 'buyer', limit_count: 50, offset_count: 0 });
        if (!res.error && Array.isArray(res.data)) remoteOrders = res.data;
      } catch (_) {}
    }

    let localOrders = [];
    try {
      const raw = JSON.parse(localStorage.getItem('bemo-orders-local') || '[]');
      if (Array.isArray(raw)) localOrders = raw;
    } catch (_) {}

    const seenIds = new Set(remoteOrders.map(o => o.id));
    const combined = [...remoteOrders, ...localOrders.filter(o => o && o.id && !seenIds.has(o.id))];
    combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    listEl.replaceChildren();
    if (!combined.length) {
      const emptyCard = dom('div');
      emptyCard.style.cssText = 'background:var(--bemo-surface);border:1px dashed var(--bemo-border);border-radius:12px;padding:36px 20px;text-align:center;';
      emptyCard.append(
        dom('div', '📦'),
        dom('h3', lang === 'ar' ? 'لا توجد طلبات مسجلة حتى الآن' : 'No orders yet'),
        dom('p', lang === 'ar' ? 'أضف منتجاتك من الصفحة الرئيسية وأتمم طلبك ليظهر هنا فوراً للمتابعة.' : 'Add products from the homepage and place an order to track it here.')
      );
      const goHome = dom('a', lang === 'ar' ? 'تصفح الصفحة الرئيسية ➔' : 'Browse Home ➔', 'primary-button');
      goHome.href = 'index.html?lang=' + lang;
      goHome.style.cssText = 'display:inline-block;margin-top:12px;background:#FF5000;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:700;';
      emptyCard.append(goHome);
      listEl.append(emptyCard);
      return;
    }

    for (const o of combined) {
      const card = dom('article');
      card.style.cssText = 'background:var(--bemo-surface);border:1px solid var(--bemo-border);border-radius:12px;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;box-shadow:var(--bemo-shadow-sm,0 1px 3px rgba(0,0,0,0.04));';

      const infoCol = dom('div');
      infoCol.style.cssText = 'display:grid;gap:6px;min-width:220px;flex:1;';

      const head = dom('div');
      head.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;';
      head.append(dom('strong', o.store_title || 'متجر BEMO'));

      // MASKED STATUS ON BUYER ORDER CARD (Never reveals Merchant Acceptance before Tracking)
      const statusBadge = dom('span', labelFrom(buyerCardStates, o.state));
      statusBadge.style.cssText = 'font-size:12px;font-weight:700;padding:3px 10px;border-radius:20px;background:var(--bemo-primary-soft,#FFF3ED);color:#FF5000;border:1px solid rgba(255,80,0,0.25);';
      head.append(statusBadge);

      const meta = dom('div');
      meta.style.cssText = 'font-size:12px;color:var(--bemo-muted);display:flex;gap:12px;flex-wrap:wrap;';
      const idSpan = dom('span', `#${o.id}`);
      idSpan.dir = 'ltr';
      const dtSpan = dom('span', new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(o.created_at)));
      meta.append(idSpan, dtSpan);

      const totalP = dom('div', `${lang === 'ar' ? 'الإجمالي عند الاستلام:' : 'COD Total:'} ${o.total_minor != null ? formatMoney(0, o.currency || 'IQD', o.total_minor) : '—'}`);
      totalP.style.cssText = 'font-size:14px;font-weight:800;color:var(--bemo-text);';

      infoCol.append(head, meta, totalP);

      const btnCol = dom('div');
      btnCol.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
      const trackBtn = dom('button', lang === 'ar' ? '🔍 تتبع تفاصيل الطلب' : '🔍 Track Order Details', 'primary-button');
      trackBtn.type = 'button';
      trackBtn.style.cssText = 'background:#FF5000;color:#fff;padding:8px 16px;border-radius:8px;font-size:13px;font-weight:700;border:none;cursor:pointer;';
      trackBtn.onclick = () => openBuyerTrack(o, false);

      const rcptBtn = dom('button', lang === 'ar' ? '📄 الوصل' : '📄 Receipt', 'secondary-button');
      rcptBtn.type = 'button';
      rcptBtn.style.cssText = 'padding:8px 14px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;';
      rcptBtn.onclick = () => openBuyerTrack(o, true);

      btnCol.append(trackBtn, rcptBtn);
      card.append(infoCol, btnCol);
      listEl.append(card);
    }
  }

  // Language switcher
  $('languageButton')?.addEventListener('click', () => {
    lang = lang === 'ar' ? 'en' : 'ar';
    language();
    setActiveView(activeView);
  });

  // Global Cart Event listener
  window.addEventListener('bemo:cart', renderCart);
  window.addEventListener('bemo:region-change', renderCart);

  // Initialize
  loadSavedAddress();
  language();
  setActiveView(activeView);

  if (api) {
    api.subscribe(s => {
      if (s.phase === 'ready' && s.profile) {
        if (!$('recipient').value && s.profile.display_name) $('recipient').value = s.profile.display_name;
        if (!$('phone').value && s.profile.phone) $('phone').value = s.profile.phone;
        loadSavedAddress();
      }
      if (activeView === 'orders') loadBuyerOrders();
    });
    api.initialize();
  }
})();
