(() => {
  'use strict';
  const form = document.getElementById('entry');
  const fields = form.elements;
  const words = {
    title:['مركز الإدارة','Admin center'], signin:['الدخول بحساب الإدارة','Sign in as an administrator'],
    finance:['إدارة الأرصدة والرسوم','Balances and fees'], support:['طلبات الدعم','Support cases'],
    discovery:['إدارة أشرطة الرئيسية','Homepage discovery'], section:['القسم','Section'],
    brand:['الماركات','Brands'], verified:['المتاجر الموثوقة','Verified stores'], offer:['العروض','Offers'],
    storeId:['معرّف المتجر','Store ID'], variantId:['معرّف خيار المنتج','Product variant ID'],
    brandName:['اسم الماركة','Brand name'], former:['السعر السابق للخيار','Previous variant price'],
    currency:['العملة','Currency'], position:['ترتيب الظهور','Display order'],
    visible:['ظاهر في الرئيسية','Visible on homepage'], save:['حفظ','Save'],
    ADMIN_REQUIRED:['هذه المساحة مخصصة للإدارة.','Administrator access required.']
  };
  const w = window.BemoWorkspace.create(words, {
    onReady: () => w.run(async request => {
      const access = await request('bemo_workspace_access');
      if (!access.admin) throw {code:'ADMIN_REQUIRED'};
      w.$('adminControls').hidden = false;
      await loadDirectory(request);
      await loadSiteStats(request);
      await loadTopupsQueue(request);
      await loadBankAccounts(request);
      try {
        const feat = await request('bemo_admin_features', { operation: 'GET' });
        if (feat) fillFeatures(feat);
      } catch (_) {}
    }),
    onClear: () => { w.$('adminControls').hidden = true; data=null;query='';page=0;section='accounts';draw();form.reset(); layout(); },
    onLanguage: () => {layout();draw();}
  });
  function layout() {
    const offer = fields.kind.value === 'offer';
    w.$('targetLabel').textContent = w.t(offer ? 'variantId' : 'storeId');
    w.$('brandField').hidden = fields.kind.value !== 'brand';
    fields.label.required = !w.$('brandField').hidden;
    w.$('offerFields').hidden = !offer;
    fields.former.required = offer;
    w.$('supportLink').href = w.url('orders.html',{view:'support'});
  }
  for (const currency of window.BemoLive.currencies) fields.currency.add(new Option(currency,currency));
  fields.kind.addEventListener('change',layout);
  form.addEventListener('submit', event => {
    event.preventDefault();
    w.run(async request => {
      const kind = fields.kind.value;
      await request('bemo_set_discovery_entry', {
        kind, target:fields.target.value.trim(), label:kind === 'brand' ? fields.label.value.trim() : null,
        former_price:kind === 'offer' ? window.BemoLive.priceMinor(fields.former.value,fields.currency.value) : null,
        currency:kind === 'offer' ? fields.currency.value : null, enabled:fields.enabled.checked, sort_position:Number(fields.position.value)
      });
    },'saving');
  });
const sections={receipts:['الوصولات','Receipts'],accounts:['الحسابات','Accounts'],stores:['المتاجر والتوثيق','Stores & verification'],products:['المنشورات','Listings'],orders:['الطلبات','Orders'],log:['سجل الإدارة','Admin history']};
const operations={account_suspend:['تعليق الحساب','Suspend account'],account_restore:['تفعيل الحساب','Restore account'],store_suspend:['إخفاء المتجر','Hide store'],store_restore:['إعادة المتجر','Restore store'],product_suspend:['إخفاء المنشور','Hide listing'],product_restore:['إعادة إلى المسودة','Restore to draft'],verify:['اعتماد التوثيق','Approve verification'],reject:['رفض التوثيق','Reject verification'],notify:['إشعار خاص','Direct notification'],broadcast:['إشعار لجميع الحسابات النشطة','Notify all active accounts']};
let section='accounts',page=0,query='',data=null;
Object.assign(words,sections,operations,{search:['بحث بالاسم أو المعرّف','Search by name or ID'],cases:['شكاوى مفتوحة','Open cases'],empty:['لا توجد نتائج','No results'],next:['التالي','Next'],prev:['السابق','Previous']});
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function button(label,fn){const b=el('button',label,'secondary-button');b.type='button';b.onclick=fn;return b;}
async function loadDirectory(request){if(section==='receipts'){const found=await request('bemo_receipt_directory',{search_text:query,page_num:page});data={...data,rows:found.rows};draw();return;}data=await request('bemo_console',{section_name:section,search_text:query,page_num:page});draw();}
function refresh(){w.run(loadDirectory);}
function operate(op,row){
 const promptText=w.lang()==='ar'?'اكتب نص الإشعار أو سبب القرار':'Enter notification text or decision reason';
 const reason=window.prompt(w.t(op)+' · '+(row?.title||'BEMO')+'\n'+promptText)?.trim();
 if(!reason||reason.length<3||reason.length>500)return;
 if(!window.confirm(w.t(op)+'\n'+reason))return;
 const key=crypto.randomUUID();
 w.run(async request=>{await request('bemo_console_action',{operation:op,target:row?.id||null,reason,request_id:key});await loadDirectory(request);},'saving');
}
function draw(){
 const root=w.$('directory');root.replaceChildren();if(!data)return;
 const metrics=el('div',null,'console-metrics'),nav=el('nav',null,'form-actions');
 for(const k of Object.keys(sections)){
 const b=button(k==='receipts'?w.t(k):w.t(k)+' · '+(data.counts?.[k]||0),()=>{section=k;page=0;query='';refresh();});
 b.setAttribute('aria-pressed',String(k===section));metrics.append(b);}
 metrics.append(el('span',w.t('cases')+' · '+data.cases));
 const search=el('form',null,'form-actions'),input=el('input');input.value=query;input.placeholder=w.lang()==='ar'?'ابحث بالاسم، @username، الإيميل، الهاتف، المنطقة أو رقم الطلب':'Search by name, @username, email, phone, region or order ID';input.setAttribute('aria-label',w.t('search'));input.maxLength=160;
 const submit=el('button',w.t('search'),'primary-button');search.append(input,submit);search.onsubmit=e=>{e.preventDefault();query=input.value.trim();page=0;refresh();};
 root.append(metrics,el('h2',w.t(section)),search);
 if(section==='receipts'&&data.rows.length)root.append(button(w.lang()==='ar'?'تصدير النتائج':'Export results',()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify(data.rows,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='BEMO-receipts.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }));
 if(section==='accounts')root.append(button(w.t('broadcast'),()=>operate('broadcast')));
 if(!data.rows.length)root.append(el('p',w.t('empty')));
 for(const row of data.rows){const article=el('article',null,'console-entry'),actions=el('div',null,'form-actions');
 article.append(el('strong',row.title),el('p',[row.status,row.detail,row.related].filter(Boolean).join(' · ')),el('small',row.id+' · '+new Date(row.created_at).toLocaleDateString(w.lang())));
 const choices=section==='accounts'?['notify',row.status==='ACTIVE'?'account_suspend':'account_restore']:section==='stores'?[row.status==='ACTIVE'?'store_suspend':'store_restore','verify','reject']:section==='products'?[row.status==='SUSPENDED'?'product_restore':'product_suspend']:[];
 for(const op of choices)actions.append(button(w.t(op),()=>operate(op,row)));
 if(section==='accounts')actions.append(button(w.lang()==='ar'?'📦 تتبع طلبات المستخدم':'Track user orders',()=>{const i=w.$('adminTrackInput');if(i){i.value=row.username||row.email||row.id;runTrack(i.value);}}));
 if(section==='orders')actions.append(button(w.lang()==='ar'?'🔍 تتبع الطلب الكامل':'Track full order',()=>{const i=w.$('adminTrackInput');if(i){i.value=row.id;runTrack(row.id);}}));
 article.append(actions);root.append(article);}
 if(page)nav.append(button(w.t('prev'),()=>{page--;refresh();}));
 if(data.rows.length===25)nav.append(button(w.t('next'),()=>{page++;refresh();}));root.append(nav);
}
  function initOperationsHub(){
    const qEl=document.getElementById('adminTicketsQueue');
    const secList=document.getElementById('securityEventsList');
    const monEl=document.getElementById('monitorModeStatus');
    const pSelect=document.getElementById('policySlugSelect');
    const pTitle=document.getElementById('policyTitleArInput');
    const pBody=document.getElementById('policyBodyArInput');
    const pStatus=document.getElementById('policySaveStatus');

    function drawTickets(){
      if(!qEl||!window.BemoSupport)return;
      const rows=window.BemoSupport.listTickets({onlyMine:false});
      qEl.replaceChildren();
      if(!rows.length){qEl.textContent='لا توجد تذاكر أو بلاغات مفتوحة حالياً.';return;}
      for(const t of rows.slice(0,25)){
        const card=el('div');card.style.cssText='padding:12px;border:1px solid var(--bemo-border);border-radius:8px;background:var(--bemo-surface);';
        card.append(el('strong',`[${t.ticket_type}] ${t.subject} (${t.status})`),el('p',`${t.message}\nمن: ${t.reporter_name} · ${t.reporter_contact} ${t.target_ref?'· الهدف: '+t.target_ref:''}`));
        if(t.status==='OPEN'){
          const acts=el('div');acts.style.cssText='display:flex;gap:8px;margin-top:8px;';
          acts.append(button('اعتماد / حل',()=>{const n=window.prompt('ملاحظة الحل الإداري:')||'تمت المراجعة وحل الحالة.';window.BemoSupport.resolveLocalTicket(t.id,'RESOLVED',n);drawTickets();}));
          acts.append(button('رفض',()=>{const n=window.prompt('سبب الرفض:')||'تمت المراجعة والرفض.';window.BemoSupport.resolveLocalTicket(t.id,'REJECTED',n);drawTickets();}));
          card.append(acts);
        }
        qEl.append(card);
      }
    }

    function drawSecurity(){
      if(!window.BemoSupport)return;
      const st=window.BemoSupport.getSecurityState();
      if(monEl)monEl.textContent=st.monitorMode?'الوضع الحالي: وضع المراقبة الآمن (Monitor Mode — تسجيل بدون حظر تلقائي مفرط)':'الوضع الحالي: وضع التفعيل (Enforce Mode — تقييد مؤقت للحالات المرتفعة)';
      if(secList){
        secList.replaceChildren();
        const suspKeys=Object.keys(st.suspended||{});
        const allowKeys=st.allowlist||[];
        secList.textContent=`الحسابات المعلقة حالياً: ${suspKeys.length?suspKeys.join('، '):'لا يوجد'} · المستثنون (Allowlist): ${allowKeys.length?allowKeys.join('، '):'لا يوجد'} · السجلات المسجلة: ${(st.events||[]).length}`;
      }
    }

    document.getElementById('refreshTicketsBtn')?.addEventListener('click',drawTickets);
    document.getElementById('toggleMonitorBtn')?.addEventListener('click',()=>{
      const st=window.BemoSupport.getSecurityState();
      st.monitorMode=!st.monitorMode;
      window.BemoSupport.saveSecurityState(st);
      drawSecurity();
    });

    document.getElementById('securityControlForm')?.addEventListener('submit',e=>{
      e.preventDefault();
      const target=document.getElementById('secTargetId').value.trim().toLowerCase().replace(/^@/,'');
      const act=document.getElementById('secAction').value;
      const reason=document.getElementById('secReason').value.trim();
      const st=window.BemoSupport.getSecurityState();
      st.suspended=st.suspended||{};
      st.allowlist=st.allowlist||[];
      st.events=st.events||[];
      if(act==='LIFT_BLOCK'){delete st.suspended[target];}
      else if(act==='TEMP_SUSPEND'){st.suspended[target]={reason,rule:'admin_manual',until:new Date(Date.now()+86400000).toISOString()};}
      else if(act==='ALLOWLIST'){if(!st.allowlist.includes(target))st.allowlist.push(target);}
      else if(act==='REMOVE_ALLOWLIST'){st.allowlist=st.allowlist.filter(x=>x!==target);}
      st.events.unshift({target,action:act,reason,at:new Date().toISOString()});
      window.BemoSupport.saveSecurityState(st);
      e.target.reset();
      drawSecurity();
    });

    if(pSelect&&window.BemoPolicies){
      window.BemoPolicies.loadPolicies().then(rows=>{
        pSelect.replaceChildren();
        for(const p of rows){const o=new Option(p.titleAr,p.slug);pSelect.add(o);}
        const fillPolicy=()=>{const cur=rows.find(x=>x.slug===pSelect.value)||rows[0];if(cur){pTitle.value=cur.titleAr;pBody.value=cur.bodyAr;}};
        pSelect.addEventListener('change',fillPolicy);
        fillPolicy();
        document.getElementById('policyEditorForm')?.addEventListener('submit',e=>{
          e.preventDefault();
          const slug=pSelect.value;
          window.BemoPolicies.saveLocalOverride(slug,{titleAr:pTitle.value.trim(),bodyAr:pBody.value.trim(),version:(rows.find(x=>x.slug===slug)?.version||1)+1});
          pStatus.textContent='تم حفظ وتحديث نص السياسة بنجاح!';
        });
      });
    }

    drawTickets();
    drawSecurity();
  }
  function fillFeatures(feat) {
    if (w.$('toggleCommissionChk')) w.$('toggleCommissionChk').checked = feat.commission_enabled !== false;
    if (w.$('togglePrivacyHideChk')) w.$('togglePrivacyHideChk').checked = feat.hide_buyer_before_accept !== false;
    if (w.$('adminCommRateInput') && feat.basis_points != null) w.$('adminCommRateInput').value = String(feat.basis_points / 100);
  }
  function drawTrackMatches(matches) {
    const box = w.$('adminTrackResults');
    if (!box) return;
    box.replaceChildren();
    if (!matches || !matches.length) {
      box.append(el('p', w.lang() === 'ar' ? 'لا توجد طلبات مطابقة لبيانات البحث.' : 'No matching orders found.'));
      return;
    }
    for (const m of matches) {
      const o = m.order, d = o.delivery || {}, buyer = m.buyer;
      const card = el('div', null, 'account-card');
      card.style.cssText = 'padding:14px;border:1px solid var(--bemo-border);border-radius:10px;background:var(--bemo-surface);';
      card.append(el('strong', `#${o.id} · ${o.store_title} (${o.state})`));
      card.append(el('p', `المشتري: ${buyer ? `${buyer.display_name} (@${buyer.username}) · ${buyer.email || ''}` : (d.recipient || '—')} · هاتف: ${d.phone || '—'}`));
      card.append(el('p', `العنوان والمنطقة: ${[d.city, d.region, d.country, d.address].filter(Boolean).join(' — ')}`));
      card.append(el('p', `الإجمالي: ${window.BemoLive.money(o.total_minor, o.currency, w.lang())} ${m.hold ? `· عمولة (${m.hold.state}): ${window.BemoLive.money(m.hold.amount_minor, m.hold.currency, w.lang())}` : ''}${m.receipt_number ? ` · وصل: ${m.receipt_number.slice(0, 8)}` : ''}`));
      if (o.events?.length) {
        const tl = el('small', 'المراحل: ' + o.events.map(ev => `${ev.action} (${new Date(ev.created_at).toLocaleString(w.lang())})`).join(' ➔ '));
        tl.style.cssText = 'display:block;margin-top:6px;color:var(--bemo-muted);';
        card.append(tl);
      }
      box.append(card);
    }
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function runTrack(queryStr) {
    w.run(async request => {
      const res = await request('bemo_admin_track_order', { query: queryStr });
      drawTrackMatches(res.matches || []);
    });
  }
  function formatCurrencyMap(mapObj, zeroLabel = '0') {
    const entries = Object.entries(mapObj || {}).filter(([, val]) => Number(val) > 0);
    if (!entries.length) return zeroLabel;
    return entries.map(([cur, minor]) => window.BemoLive.money(minor, cur, w.lang())).join(' · ');
  }

  async function loadSiteStats(request) {
    try {
      const stats = await request('bemo_admin_site_stats', {});
      if (!stats) return;
      if (w.$('statUsers')) w.$('statUsers').textContent = stats.total_users ?? 0;
      if (w.$('statStores')) w.$('statStores').textContent = stats.active_stores ?? 0;
      if (w.$('statProducts')) w.$('statProducts').textContent = stats.published_products ?? 0;
      if (w.$('statOrders')) w.$('statOrders').textContent = stats.total_orders ?? 0;
      if (w.$('statCodVolume')) w.$('statCodVolume').textContent = formatCurrencyMap(stats.cod_by_currency, window.BemoLive.money(0, 'IQD', w.lang()));
      if (w.$('statCommission')) w.$('statCommission').textContent = formatCurrencyMap(stats.commission_by_currency, window.BemoLive.money(0, 'IQD', w.lang()));
      if (w.$('statPendingTopups')) w.$('statPendingTopups').textContent = stats.pending_topups ?? 0;
      if (Array.isArray(stats.stores) && w.$('admBalStoreSelect')) {
        const sel = w.$('admBalStoreSelect');
        const prev = sel.value;
        sel.replaceChildren();
        for (const st of stats.stores) {
          const flags = [st.frozen ? (w.lang() === 'ar' ? 'مجمد' : 'Frozen') : '', st.status === 'SUSPENDED' ? (w.lang() === 'ar' ? 'مخفي' : 'Hidden') : ''].filter(Boolean);
          const suffix = flags.length ? ` [${flags.join('، ')}]` : '';
          sel.add(new Option(`${st.title} (@${st.slug})${suffix}`, st.id));
        }
        if (prev && stats.stores.some(s => s.id === prev)) sel.value = prev;
      }
    } catch (_) {}
  }

  function initDirectBalanceHub() {
    const actSel = w.$('admBalActionSelect');
    const amtGroup = w.$('admBalAmountGroup');
    const amtInput = w.$('admBalAmountInput');
    const curSel = w.$('admBalCurrencySelect');
    if (curSel && !curSel.options.length) {
      for (const c of window.BemoLive.currencies) curSel.add(new Option(c, c));
    }
    const syncAmtVisibility = () => {
      const isFreeze = actSel?.value === 'FREEZE' || actSel?.value === 'UNFREEZE';
      if (amtGroup) amtGroup.style.display = isFreeze ? 'none' : 'grid';
      if (amtInput) amtInput.required = !isFreeze;
    };
    actSel?.addEventListener('change', syncAmtVisibility);
    syncAmtVisibility();

    w.$('adminDirectBalanceForm')?.addEventListener('submit', e => {
      e.preventDefault();
      const storeId = w.$('admBalStoreSelect')?.value;
      const action = actSel?.value;
      const currency = curSel?.value || 'IQD';
      const amtRaw = amtInput?.value?.trim() || '';
      const amtVal = Number(amtRaw);
      const reference = w.$('admBalRefInput')?.value?.trim() || 'ADM-MANUAL';
      const reason = w.$('admBalReasonInput')?.value?.trim();
      const isFreeze = action === 'FREEZE' || action === 'UNFREEZE';

      if (!storeId) return;
      if (!isFreeze && (!amtVal || amtVal <= 0)) {
        window.alert(w.lang() === 'ar' ? 'يرجى إدخال مبلغ صحيح' : 'Enter a valid amount');
        return;
      }
      if (!reason || reason.length < 3) {
        window.alert(w.lang() === 'ar' ? 'يرجى إدخال سبب العملية (3 أحرف على الأقل)' : 'Enter a valid reason');
        return;
      }

      w.run(async request => {
        const payload = isFreeze ? {} : {
          amount_minor: window.BemoLive.priceMinor(amtRaw, currency),
          currency,
          reference
        };
        await request('bemo_finance_admin_action', {
          action,
          store_id: storeId,
          request_id: crypto.randomUUID(),
          reason,
          payload
        });
        if (w.$('admBalStatus')) {
          w.$('admBalStatus').textContent = w.lang() === 'ar' ? '✓ تم تنفيذ العملية وتحديث الحساب فوراً!' : '✓ Balance operation completed!';
          setTimeout(() => { if (w.$('admBalStatus')) w.$('admBalStatus').textContent = ''; }, 4500);
        }
        if (amtInput) amtInput.value = '';
        if (w.$('admBalReasonInput')) w.$('admBalReasonInput').value = '';
        await loadSiteStats(request);
        await loadDirectory(request);
      }, 'saving');
    });
  }

  async function loadTopupsQueue(request) {
    const listEl = w.$('adminTopupsList');
    if (!listEl) return;
    try {
      const res = await request('bemo_topups', { operation: 'QUEUE' });
      listEl.replaceChildren();
      const rows = res?.rows || [];
      if (!rows.length) {
        listEl.append(el('p', w.lang() === 'ar' ? 'لا توجد طلبات تعبئة رصيد معلقة حالياً.' : 'No pending top-up requests.'));
        return;
      }
      for (const r of rows) {
        const card = el('div', null, 'account-card');
        card.style.cssText = 'background:var(--bemo-surface);border:1px solid var(--bemo-border);border-radius:10px;padding:14px;display:grid;gap:8px;';

        const topRow = el('div');
        topRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;';
        topRow.append(
          el('strong', `🏬 @${r.store_slug || 'store'}${r.store_title ? ' (' + r.store_title + ')' : ''}`),
          el('span', window.BemoLive.money(r.amount_minor, r.currency, w.lang()), 'order-id-bold')
        );

        const metaRow = el('p', `${w.lang() === 'ar' ? 'الحساب المستلم' : 'Receiving bank'}: ${r.bank_id} · ${w.lang() === 'ar' ? 'المرجع' : 'Ref'}: ${r.reference} · ${new Date(r.created_at).toLocaleString(w.lang())}`);
        metaRow.style.cssText = 'margin:0;font-size:12px;color:var(--bemo-muted);';
        card.append(topRow, metaRow);

        if (r.note) {
          const noteP = el('p', `${w.lang() === 'ar' ? 'ملاحظة التاجر' : 'Merchant note'}: "${r.note}"`);
          noteP.style.cssText = 'margin:0;font-size:12px;font-style:italic;';
          card.append(noteP);
        }

        if (r.receipt_path) {
          const proofWrap = el('div');
          proofWrap.style.cssText = 'display:flex;align-items:center;gap:10px;background:var(--bemo-surface-secondary);padding:8px 12px;border-radius:8px;border:1px dashed var(--bemo-border);';
          let imgSrc = r.receipt_path;
          if (!imgSrc.startsWith('data:') && !imgSrc.startsWith('http')) {
            imgSrc = window.BemoLocalWorkspace?.getPublicMedia(r.receipt_path) || r.receipt_path;
          }
          if (imgSrc.startsWith('data:') || imgSrc.startsWith('http')) {
            const img = el('img');
            img.src = imgSrc;
            img.alt = w.lang() === 'ar' ? 'وصل التحويل البنكي' : 'Bank transfer receipt';
            img.style.cssText = 'width:64px;height:64px;object-fit:cover;border-radius:6px;cursor:pointer;border:1px solid var(--bemo-border);';
            img.title = w.lang() === 'ar' ? 'انقر لتكبير الوصل' : 'Click to enlarge receipt';
            img.onclick = () => {
              const win = window.open('');
              if (win) {
                win.document.title = 'Receipt Preview';
                win.document.body.style.cssText = 'margin:0;background:#111;display:flex;align-items:center;justify-content:center;height:100vh;';
                const full = win.document.createElement('img');
                full.src = imgSrc;
                full.style.cssText = 'max-width:95vw;max-height:95vh;border-radius:8px;';
                win.document.body.append(full);
              }
            };
            proofWrap.append(img);
          }
          proofWrap.append(el('span', w.lang() === 'ar' ? '📄 وصل التحويل البنكي المرفوع من التاجر (انقر على الصورة للتكبير)' : 'Uploaded bank transfer receipt (click to enlarge)'));
          card.append(proofWrap);
        }

        const actions = el('div');
        actions.style.cssText = 'display:flex;gap:8px;margin-top:4px;flex-wrap:wrap;';
        actions.append(
          button(w.lang() === 'ar' ? '✅ اعتماد وإضافة الرصيد' : 'Approve & Credit', () => {
            const promptText = w.lang() === 'ar' ? 'ملاحظة التدقيق والاعتماد الإداري:' : 'Audit note:';
            const reason = window.prompt(promptText, w.lang() === 'ar' ? 'تم التحقق من الوصل البنكي واعتماد الشحن' : 'Verified and approved')?.trim();
            if (!reason) return;
            w.run(async req => {
              await req('bemo_topups', { operation: 'APPROVE', input: { id: r.id, reason } });
              await loadTopupsQueue(req);
              await loadSiteStats(req);
              await loadDirectory(req);
            }, 'saving');
          }),
          button(w.lang() === 'ar' ? '❌ رفض الطلب' : 'Reject', () => {
            const promptText = w.lang() === 'ar' ? 'سبب الرفض المسجل للتاجر:' : 'Rejection reason:';
            const reason = window.prompt(promptText, w.lang() === 'ar' ? 'الوصل البنكي غير واضح أو غير مطابق' : 'Receipt invalid')?.trim();
            if (!reason) return;
            w.run(async req => {
              await req('bemo_topups', { operation: 'REJECT', input: { id: r.id, reason } });
              await loadTopupsQueue(req);
              await loadSiteStats(req);
            }, 'saving');
          })
        );

        card.append(actions);
        listEl.append(card);
      }
    } catch (_) {}
  }

  async function loadBankAccounts(request) {
    const listEl = w.$('adminBanksList');
    const formEl = w.$('adminBankForm');
    const curSel = w.$('bankFormCurrency');
    if (curSel && !curSel.options.length) {
      for (const c of window.BemoLive.currencies) curSel.add(new Option(c, c));
    }
    if (!listEl) return;
    try {
      const res = await request('bemo_admin_platform_banks', { operation: 'LIST' });
      const banks = res?.banks || [];
      listEl.replaceChildren();
      if (!banks.length) {
        listEl.append(el('p', w.lang() === 'ar' ? 'لا توجد حسابات بنكية مضافة حالياً.' : 'No bank accounts found.'));
        return;
      }
      for (const b of banks) {
        const card = el('div', null, 'account-card');
        card.style.cssText = 'background:var(--bemo-surface);border:1px solid var(--bemo-border);border-radius:10px;padding:14px;display:grid;gap:6px;';

        const head = el('div');
        head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;';
        head.append(
          el('strong', `🏦 ${b.bank} (${b.currency})`),
          el('span', b.beneficiary || '', 'field-help')
        );

        const details = el('div');
        details.style.cssText = 'font-size:12px;display:grid;gap:4px;';
        const acctLine = el('div');
        acctLine.append(el('strong', (w.lang() === 'ar' ? 'رقم الحساب: ' : 'Account #: ')));
        const acctCode = el('code', b.account_number);
        acctCode.dir = 'ltr';
        acctCode.style.cssText = 'background:var(--bemo-surface-secondary);padding:2px 6px;border-radius:4px;';
        acctLine.append(acctCode);
        details.append(acctLine);

        if (b.iban) {
          const ibanLine = el('div');
          ibanLine.append(el('strong', (w.lang() === 'ar' ? 'الآيبان IBAN: ' : 'IBAN: ')));
          const ibanCode = el('code', b.iban);
          ibanCode.dir = 'ltr';
          ibanCode.style.cssText = 'background:var(--bemo-surface-secondary);padding:2px 6px;border-radius:4px;';
          ibanLine.append(ibanCode);
          details.append(ibanLine);
        }
        if (b.instructions) {
          const instLine = el('div');
          instLine.append(el('strong', (w.lang() === 'ar' ? 'تعليمات التحويل: ' : 'Instructions: ')), el('em', b.instructions));
          details.append(instLine);
        }

        const acts = el('div');
        acts.style.cssText = 'display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;';
        acts.append(
          button(w.lang() === 'ar' ? '✏️ تعديل الحساب' : 'Edit account', () => {
            if (formEl) {
              formEl.hidden = false;
              if (w.$('bankFormHeading')) w.$('bankFormHeading').textContent = w.lang() === 'ar' ? 'تعديل الحساب البنكي للمنصة' : 'Edit platform bank account';
              w.$('bankFormId').value = b.id;
              w.$('bankFormName').value = b.bank;
              w.$('bankFormCurrency').value = b.currency;
              w.$('bankFormBeneficiary').value = b.beneficiary || '';
              w.$('bankFormAccountNumber').value = b.account_number;
              w.$('bankFormIban').value = b.iban || b.account_number;
              w.$('bankFormInstructions').value = b.instructions || '';
              formEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }),
          button(w.lang() === 'ar' ? '🗑️ حذف' : 'Delete', () => {
            if (!window.confirm(w.lang() === 'ar' ? `هل أنت متأكد من حذف الحساب البنكي "${b.bank}"؟` : `Delete "${b.bank}"?`)) return;
            w.run(async req => {
              await req('bemo_admin_platform_banks', { operation: 'DELETE', input: { id: b.id } });
              await loadBankAccounts(req);
            }, 'saving');
          })
        );

        card.append(head, details, acts);
        listEl.append(card);
      }
    } catch (_) {}
  }

  function initBankAccountsHub() {
    const formEl = w.$('adminBankForm');
    w.$('addNewBankBtn')?.addEventListener('click', () => {
      if (formEl) {
        formEl.hidden = false;
        formEl.reset();
        if (w.$('bankFormHeading')) w.$('bankFormHeading').textContent = w.lang() === 'ar' ? 'إضافة حساب بنكي جديد للمنصة' : 'Add new platform bank account';
        w.$('bankFormId').value = '';
        formEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    w.$('cancelBankFormBtn')?.addEventListener('click', () => {
      if (formEl) formEl.hidden = true;
    });
    formEl?.addEventListener('submit', e => {
      e.preventDefault();
      const id = w.$('bankFormId')?.value?.trim() || null;
      const bank = w.$('bankFormName')?.value?.trim();
      const currency = w.$('bankFormCurrency')?.value;
      const beneficiary = w.$('bankFormBeneficiary')?.value?.trim();
      const account_number = w.$('bankFormAccountNumber')?.value?.trim();
      const iban = w.$('bankFormIban')?.value?.trim() || account_number;
      const instructions = w.$('bankFormInstructions')?.value?.trim() || '';

      w.run(async req => {
        await req('bemo_admin_platform_banks', {
          operation: 'SAVE',
          input: { id, bank, currency, beneficiary, account_number, iban, instructions }
        });
        if (formEl) formEl.hidden = true;
        await loadBankAccounts(req);
      }, 'saving');
    });
  }

  w.$('refreshStatsBtn')?.addEventListener('click', () => w.run(loadSiteStats));
  w.$('refreshTopupsBtn')?.addEventListener('click', () => w.run(loadTopupsQueue));
  w.$('adminTrackForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const val = w.$('adminTrackInput')?.value?.trim();
    if (val) runTrack(val);
  });
  w.$('adminFeaturesForm')?.addEventListener('submit', e => {
    e.preventDefault();
    w.run(async request => {
      const bp = Math.round(Number(w.$('adminCommRateInput')?.value || 0) * 100);
      const next = await request('bemo_admin_features', {
        operation: 'SET',
        commission_enabled: Boolean(w.$('toggleCommissionChk')?.checked),
        hide_buyer_before_accept: Boolean(w.$('togglePrivacyHideChk')?.checked),
        basis_points: bp
      });
      fillFeatures(next);
      if (w.$('adminFeaturesStatus')) {
        w.$('adminFeaturesStatus').textContent = `✓ تم الحفظ: العمولة ${next.commission_enabled ? 'مفعّلة' : 'متوقفة'} (${next.basis_points / 100}%) · إخفاء بيانات الطلبات ${next.hide_buyer_before_accept ? 'مفعّل' : 'متوقف'}`;
      }
      await loadDirectory(request);
    }, 'saving');
  });
  initDirectBalanceHub();
  initBankAccountsHub();
  initOperationsHub();
  w.start();
})();
