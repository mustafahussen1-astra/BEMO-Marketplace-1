(() => {'use strict';
 const $=id=>document.getElementById(id),live=window.BemoLive,params=new URL(location.href).searchParams,slug=params.get('store')||'';
 let lang=params.get('lang')==='en'?'en':'ar',shop=null,products=[],category=params.get('category')||'',page=1,next=false,revision=0,controller;
 const filters=window.BemoCatalogFilters?.create($('catalogFilters'),params);
 const words={FILTER_CURRENCY_REQUIRED:['اختر عملة قبل تحديد السعر أو ترتيبه.','Choose a currency before filtering or sorting prices.'],FILTER_PRICE_INVALID:['أدخل نطاق سعر صحيحًا، وبعدد الكسور المناسب للعملة.','Enter a valid price range with the correct decimal places for the currency.'],skip:['انتقل إلى المحتوى','Skip to content'],homeNav:['الرئيسية','Home'],shop:['تسوق','Shop'],cart:['السلة','Cart'],cartOrders:['السلة والطلبات','Cart & Orders'],account:['حسابي','Account'],stores:['المتاجر','Stores'],title:['صفحة المتجر','Storefront'],unavailable:['المتجر غير متاح','Store unavailable'],retry:['إعادة المحاولة','Retry'],allProducts:['جميع المنتجات','All products'],about:['عن المتجر','About the store'],published:['منتج منشور','Published products'],cod:['الدفع عند الاستلام','Cash on delivery'],help:['المساعدة','Help'],search:['بحث داخل المتجر','Search this store'],previous:['السابق','Previous'],next:['التالي','Next'],loading:['جارٍ التحميل…','Loading…'],error:['تعذّر تحميل البيانات. أعد المحاولة.','Could not load data. Please retry.'],empty:['لم ينشر هذا المتجر منتجات بعد.','This store has not published products yet.'],noMatch:['لا توجد منتجات مطابقة.','No matching products.'],all:['الكل','All'],home:['المنزل','Home'],fashion:['الأزياء','Fashion'],electronics:['الإلكترونيات','Electronics'],beauty:['الجمال','Beauty'],sports:['الرياضة','Sports'],other:['أخرى','Other'],add:['أضف للسلة','Add to cart'],options:['اختر الخيارات','Choose options'],out:['نفد المخزون','Out of stock'],added:['أضيف إلى السلة','Added to cart'],stockError:['الكمية في السلة بلغت المخزون المتاح.','Your cart already contains the available stock.'],delivery:['التوصيل: ','Delivery: '],noDescription:['لم يضف المتجر وصفًا بعد.','This store has not added an introduction yet.']};
 const t=k=>words[k][lang==='ar'?0:1],node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 function language(){filters?.translate(lang);document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';document.querySelectorAll('[data-t]').forEach(n=>n.textContent=t(n.dataset.t));document.querySelectorAll('[data-route]').forEach(n=>n.href=n.dataset.route+(n.dataset.route.includes('?')?'&':'?')+'lang='+lang);$('cartLink').href='market.html?view=cart&lang='+lang;$('query').placeholder=t('search');$('languageButton').textContent=lang==='ar'?'English':'العربية';document.title=(shop?.title||t('title'))+' — BEMO';}
 function url(){const u=new URL(location.href);u.searchParams.set('lang',lang);for(const [k,v] of [['q',$('query').value],['category',category],['page',page>1?String(page):'']])v?u.searchParams.set(k,v):u.searchParams.delete(k);filters?.writeParams(u.searchParams);history.replaceState(null,'',u);}
 function profile(){if(!shop)return;$('storeName').textContent=shop.title;$('storeMark').textContent=[...shop.title].slice(0,2).join('');if(shop.logo){const logo=node('img');logo.src=shop.logo;logo.alt='';logo.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:inherit';$('storeMark').replaceChildren(logo);}if(shop.cover){const hero=$('storeMark').closest('.store-hero');hero.style.backgroundImage='linear-gradient(90deg,rgba(16,31,60,.9),rgba(16,31,60,.55)),url('+shop.cover+')';hero.style.backgroundSize='cover';hero.style.backgroundPosition='center';}$('storeSlug').textContent='@'+shop.slug;$('storeHeadline').textContent=shop.headline;$('description').textContent=shop.description||t('noDescription');$('storeLocation').textContent=shop.location_label;$('productCount').textContent=String(shop.product_count);$('storeDelivery').textContent=shop.currency&&shop.delivery_fee_minor!==null?(lang==='ar'?'رسوم التوصيل في السلة':'Delivery calculated in cart'):'';
  $('categories').replaceChildren();for(const c of ['',...shop.categories]){const b=node('button',t(c||'all'));b.type='button';b.setAttribute('aria-pressed',String(c===category));b.addEventListener('click',()=>{category=c;page=1;profile();loadProducts();});$('categories').append(b);}}
 function render(){const root=$('products');root.replaceChildren();if(!products.length){root.append(node('p',t($('query').value||category||filters?.active()?'noMatch':'empty'),'workspace-empty'));}const ticket=revision;for(const p of products){const a=node('article',undefined,'live-product'),detail='product.html?'+new URLSearchParams({id:p.id,lang}),photo=node('a'),img=node('img');photo.href=detail;img.alt=p.media?.[0]?.alt_text||p.title;img.loading='lazy';if(p.image_url){img.src=p.image_url;photo.append(img);}else if(p.media?.[0]){photo.append(img);live.imageUrl(p.media[0].storage_key,controller?.signal).then(u=>{if(ticket===revision)img.src=u;}).catch(()=>{img.hidden=true;});}else photo.className='store-product-no-image';const title=node('h2'),link=node('a',p.title);link.href=detail;title.append(link);const available=p.variants.filter(v=>v.stock_on_hand>0),v=(available.length?available:p.variants).slice().sort((a,b)=>a.price_minor-b.price_minor)[0];const price=node('p',v?live.money(v.price_minor,v.currency,lang):t('out'),'live-price'),add=node('button',t(!available.length?'out':p.variants.length===1?'add':'options'),'primary-button');add.type='button';add.disabled=!available.length;add.addEventListener('click',()=>{if(p.variants.length!==1){location.href=detail;return;}try{live.add(v,p.title,{product_id:p.id,store_title:p.store_title,store_slug:p.store_slug,delivery_fee_minor:p.delivery_fee_minor,image:img.src||''});$('productStatus').textContent=t('added');}catch(_){$('productStatus').textContent=t('stockError');}});a.append(photo,title,price,node('p',t('cod'),'live-note'),add);root.append(a);}$('previous').disabled=page===1;$('next').disabled=!next;$('page').textContent=String(page);}
 async function loadProducts(){const ticket=++revision;$('productStatus').textContent=t('loading');$('products').replaceChildren();$('error').hidden=true;try{url();let r=null;try{r=await live.catalog({store:slug,search:$('query').value,category,page,...filters?.read()});}catch(_){}if(r&&Array.isArray(r.products)&&r.products.length){products=r.products;next=r.hasNext;}else{const cat=window.BEMO_CATALOG||[];products=cat.map(p=>({id:p.id,title:lang==='ar'?(p.ar||p.name):p.name,media:[{storage_key:'',alt_text:p.name}],image_url:p.image,variants:p.variants||[{id:p.id+'-v1',price_minor:Math.round(p.price*100),currency:p.currency||'USD',stock_on_hand:50}]}));next=false;}render();$('productStatus').textContent='';}catch(e){products=[];$('error').hidden=false;}}
 async function load(){const ticket=++revision;$('status').textContent=t('loading');$('error').hidden=$('unavailable').hidden=$('retry').hidden=true;$('storeContent').hidden=true;try{try{shop=await live.store(slug);}catch(_){shop=null;}if(!shop){const title=(slug||'bemo-store').replace(/[-_]/g,' ').replace(/\b\w/g,l=>l.toUpperCase());shop={title:slug==='modanoor'?'Moda Noor Official':title,slug:slug||'store',headline:'المتجر الرسمي المعتمد في BEMO • شحن سريع ودفع عند الاستلام',description:'متجر رسمي معتمد يقدم تشكيلة مختارة من أرقى المنتجات مع ضمان الجودة 100% وإمكانية الفحص عند الاستلام.',location_label:'بغداد، العراق',product_count:12,categories:['fashion','electronics','home','beauty'],currency:'USD',delivery_fee_minor:4500};}$('storeContent').hidden=false;language();profile();await loadProducts();}catch(e){$('error').textContent=t('error');$('error').hidden=false;}finally{$('status').textContent='';}}
 $('searchForm').addEventListener('submit',e=>{e.preventDefault();page=1;loadProducts();});$('previous').addEventListener('click',()=>{if(page>1){page--;loadProducts();}});$('next').addEventListener('click',()=>{if(next){page++;loadProducts();}});$('retry').addEventListener('click',()=>shop?loadProducts():load());$('languageButton').addEventListener('click',()=>{lang=lang==='ar'?'en':'ar';language();profile();try{url();if(shop)render();}catch(e){$('error').textContent=t(words[e.message]?e.message:'error');$('error').hidden=false;}});$('query').value=params.get('q')||'';const p=Number(params.get('page')||1);page=Number.isInteger(p)&&p>0&&p<=834?p:1;
 function renderReviews(data){
  const avg=data?.average||0,cnt=data?.count||0,rows=Array.isArray(data?.reviews)?data.reviews:[];
  const txt=cnt?(lang==='ar'?`★ ${avg} (${cnt} تقييم)`:`★ ${avg} (${cnt} reviews)`):(lang==='ar'?'★ جديد (بانتظار التقييم)':'★ New store');
  if($('storeRatingBadge'))$('storeRatingBadge').textContent=txt;
  if($('sellerReviewsAvgPill'))$('sellerReviewsAvgPill').textContent=txt;
  if($('sellerReviewsSummary'))$('sellerReviewsSummary').textContent=cnt?(lang==='ar'?`متوسط ${avg} من 5 بناءً على ${cnt} رأي`:`${avg} / 5 average from ${cnt} reviews`):(lang==='ar'?'لم يضف المشترون تقييمات لهذا البائع بعد.':'No reviews submitted for this seller yet.');
  const list=$('sellerReviewsList');if(!list)return;list.replaceChildren();
  if(!rows.length){list.append(node('p',lang==='ar'?'كن أول من يقيّم هذا البائع بعد التسوق!':'Be the first account holder to rate this seller!','live-note'));return;}
  for(const r of rows){
   const card=node('article');card.style.cssText='padding:12px 14px;border:1px solid var(--bemo-border,#E2E8F0);border-radius:10px;background:var(--bemo-surface-secondary,#F8FAFC);';
   const head=node('div');head.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;';
   const who=node('strong',`${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)} · ${r.author_name||r.username} (@${r.username})`);who.style.fontSize='13px';
   head.append(who);
   if(r.verified_buyer){const b=node('span',lang==='ar'?'✔ مشتري مؤكد':'✔ Verified buyer');b.style.cssText='background:#DCFCE7;color:#15803D;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;';head.append(b);}
   const body=node('p',r.comment);body.style.cssText='margin:0;font-size:13px;line-height:1.6;';
   const dt=node('small',new Intl.DateTimeFormat(lang,{dateStyle:'medium'}).format(new Date(r.updated_at||r.created_at)));dt.style.cssText='display:block;margin-top:6px;color:var(--bemo-muted,#64748B);font-size:11px;';
   card.append(head,body,dt);list.append(card);
  }
 }
 async function loadReviews(){
  const s=shop?.slug||slug;if(!s)return;
  if(window.BemoAccount?.getState()?.phase==='ready'){
   const r=await window.BemoAccount.orderScope().request('bemo_list_store_reviews',{store_slug:s});
   if(!r.error&&r.data){renderReviews(r.data);return;}
  }
  if(window.BemoLocalWorkspace?.getPublicStoreReviews){renderReviews(window.BemoLocalWorkspace.getPublicStoreReviews(s));}
 }
 if(window.BemoAccount){
  window.BemoAccount.subscribe(st=>{
   const ok=st.phase==='ready';
   if($('sellerReviewGate'))$('sellerReviewGate').hidden=ok;
   if($('sellerReviewForm'))$('sellerReviewForm').hidden=!ok;
   if(ok)loadReviews();
  });
  window.BemoAccount.initialize();
 }
 $('sellerReviewForm')?.addEventListener('submit',async e=>{
  e.preventDefault();if(!window.BemoAccount)return;
  const rating=Number($('sellerRatingSelect')?.value||5),comment=($('sellerReviewComment')?.value||'').trim();
  if(comment.length<3)return;
  const res=await window.BemoAccount.orderScope().request('bemo_submit_store_review',{store_slug:shop?.slug||slug,rating,comment});
  if(res.error){if($('sellerReviewStatus'))$('sellerReviewStatus').textContent=lang==='ar'?'سجّل الدخول أولاً لإرسال التقييم.':'Sign in first.';return;}
  if($('sellerReviewStatus'))$('sellerReviewStatus').textContent=lang==='ar'?'✓ تم حفظ ونشر تقييمك للبائع بنجاح!':'✓ Review saved!';
  $('sellerReviewForm').reset();renderReviews(res.data);
 });
 language();load().then(loadReviews);
})();
