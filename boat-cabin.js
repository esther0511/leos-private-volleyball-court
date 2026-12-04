/* 排球場｜小帆船第二階段：背包、信封、航海日誌、空白紙
 * 需在 world-items.js 之後載入，取代 boat-cabin.js（不可同時載入）。
 * 保留 vb-boat-cabin-v1 舊資料：letter / bag / log / notes。
 */
(() => {
  'use strict';
  const access = window.VBBoatAccess;
  const controls = document.querySelector('#vbBoatCtrl');
  const boat = access?.getObject?.();
  const arrows = controls?.querySelector('.arrows');
  const exitButton = controls?.querySelector('[data-exit]');
  if (!boat || !controls || !arrows || !exitButton || typeof vbStore === 'undefined') {
    console.warn('[boat-cabin-v2] 缺少小帆船或儲存接口。');
    return;
  }
  if (controls.dataset.cabinVersion === '2') return;
  controls.dataset.cabinVersion = '2';

  const KEY = 'vb-boat-cabin-v1';
  const BOOK_PAGES = 48;
  const LEGACY_PAGES = 100;
  const FIRST_LETTER_TEXT = `給返航後的我：

如你所知，每當身心感到沉重時，我總會來到大海，過上幾天漫無目的的日子。
寫下這封信，是想問問現在的你：是否還被出航前的那些事情困擾著？是否還會為此感到痛苦？
不論如何，希望至少這幾天的海風，讓你有感到稍微輕鬆一點。
偶爾可以當個漂流木，但也要記得回家。

From 啟航前的 L`;
  const MAX_TEXT = 1200;
  const limit = (s, max = MAX_TEXT) => typeof s === 'string' ? s.slice(0, max) : '';
  const safeInt = (v, lo, hi, fallback) => Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
  const newId = () => 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const clone = v => JSON.parse(JSON.stringify(v));
  let saved = {};
  try { saved = JSON.parse(vbStore.getItem(KEY) || '{}') || {}; } catch (_) {}
  if (!saved || Array.isArray(saved) || typeof saved !== 'object') saved = {};

  // v1 只有 notes:string[]；v2 轉成可翻閱、可編輯的頁面，不丟棄舊文字。
  const legacy = Array.isArray(saved.notes) ? saved.notes.filter(v => typeof v === 'string').slice(0, 100) : [];
  const validEntries = Array.isArray(saved.entries)
    ? saved.entries.filter(e => e && typeof e === 'object' && typeof e.text === 'string').slice(0, LEGACY_PAGES)
    : null;
  const entries = validEntries
    ? validEntries.map((e, i) => ({ id: limit(e.id, 70) || `old-${i}`, text: limit(e.text), at: safeInt(e.at, 0, 9999999999999, 0) }))
    : legacy.map((text, i) => ({ id: `legacy-${i}`, text: limit(text), at: 0 }));
  const validSheets = Array.isArray(saved.sheets)
    ? saved.sheets.filter(s => s && typeof s === 'object' && typeof s.text === 'string').slice(0, LEGACY_PAGES)
      .map((s, i) => ({ id: limit(s.id, 70) || `sheet-${i}`, text: limit(s.text), at: safeInt(s.at, 0, 9999999999999, 0) }))
    : [];
  const usedByContent = entries.length + validSheets.length;
  const oldCapacity = saved.pageCapacity === undefined ? LEGACY_PAGES :
    safeInt(saved.pageCapacity, BOOK_PAGES, 200, BOOK_PAGES);
  const used = Math.max(usedByContent, oldCapacity - safeInt(saved.pagesRemaining, 0, oldCapacity, oldCapacity));
  const pageCapacity = Math.max(BOOK_PAGES, used);
  const state = {
    letter: saved.letter === true,
    bag: saved.bag === true,
    deckUnpacked: saved.deckUnpacked ?? (saved.bag === true || saved.letter === true || saved.log === true),
    deckPicked: {
      letter: saved.deckPicked?.letter === true,
      log: saved.deckPicked?.log === true
    },
    unpackAnimationSeen: saved.unpackAnimationSeen === true,
    log: saved.log === true,
    letterOpened: saved.letterOpened === true,
    entries,
    sheets: validSheets,
    pageCapacity,
    pagesRemaining: pageCapacity - used,
    // 預留未來漂流瓶模組的收藏資料；此階段不生成故事瓶。
    letters: Array.isArray(saved.letters) ? saved.letters.filter(l => l && typeof l === 'object' && typeof l.text === 'string').slice(0, 100)
      .map(l => ({ id: limit(l.id,70), text: limit(l.text,4000), sender: limit(l.sender,100) })) : [],
    bottles: Array.isArray(saved.bottles) ? saved.bottles.filter(b => b && typeof b === 'object' && typeof b.id === 'string').slice(0, 100)
      .map(b => ({ id: limit(b.id,70), text: limit(b.text,MAX_TEXT) })) : [],
    afloat: Array.isArray(saved.afloat) ? saved.afloat.filter(m => m && typeof m.id === 'string' &&
      typeof m.bottleId === 'string' && typeof m.text === 'string' && m.text.trim() &&
      Number.isFinite(m.x) && Number.isFinite(m.z)).map(m => ({
        id: limit(m.id, 65), bottleId: limit(m.bottleId, 70), text: limit(m.text), x: m.x, z: m.z
      })) : [],
    // 單獨記錄撿過的瓶子：之後即使把空瓶放回海上也不會重刷。    
    collectedBottleIds: Array.isArray(saved.collectedBottleIds)
      ? [...new Set(
        saved.collectedBottleIds.filter(
          x => typeof x === 'string' && x.length <= 70
        )
      )].slice(0, 500)
    : []
  };
  // 以原本的 key 儲存；也保留 notes 以便舊版讀取。

  const persistState = snapshot => {
  const data = {
    ...snapshot,
    version: 2,
    notes: snapshot.entries.map(e => e.text)
  };
  try {
    vbStore.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.error('[boat-cabin-v2] 儲存失敗', err);
    return false;
  }
};

const persist = () => persistState(state);

function collectDriftBottle({
  id,
  kind,
  text = '',
  sender = ''
} = {}) {
  if (
    !state.bag ||
    typeof id !== 'string' ||
    !id ||
    id.length > 70 ||
    (kind === 'letter' && id.length > 65) ||
    !['letter', 'empty'].includes(kind) ||
    (kind === 'letter' &&
      (typeof text !== 'string' || !text.trim()))
  ) return false;

  if (state.collectedBottleIds.includes(id)) return false;

  const outgoing = state.afloat.find(m => m.id === id);
  const bottleId = outgoing?.bottleId || id;
  const letterId = `note-${id}`;

  const needsLetter =
    kind === 'letter' &&
    !state.letters.some(l => l.id === letterId);

  const needsBottle =
    !state.bottles.some(b => b.id === bottleId);

  if (
    (needsLetter && state.letters.length >= 100) ||
    (needsBottle && state.bottles.length >= 100)
  ) return false;

  const next = {
    ...state,
    letters: needsLetter
      ? [
          ...state.letters,
          {
            id: letterId,
            text: limit(text, 4000),
            sender: limit(sender, 100)
          }
        ]
      : [...state.letters],

    bottles: needsBottle
      ? [
          ...state.bottles,
          { id: bottleId, text: '' }
        ]
      : [...state.bottles],

    afloat: outgoing ? state.afloat.filter(m => m.id !== id) : state.afloat,
    collectedBottleIds: outgoing ? state.collectedBottleIds : [
      ...state.collectedBottleIds,
      id
    ].slice(-500)
  };

  if (!persistState(next)) return false;

  state.afloat = next.afloat;
  state.letters = next.letters;
  state.bottles = next.bottles;
  state.collectedBottleIds = next.collectedBottleIds;

  return true;
}

  const css = document.createElement('style');
  css.textContent = `
    #vbBoatCtrl, #vbBoatCabin, #vbGullPanel {
      box-sizing:border-box;border:1px solid rgba(255,255,255,.42);
      border-radius:16px;background:rgba(29,42,80,.50);color:#fff;
      box-shadow:0 12px 28px rgba(10,20,45,.22);
      font:13px/1.55 system-ui,'PingFang TC',sans-serif;
      backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
    }
    #vbBoatCtrl {left:calc(16px + env(safe-area-inset-left,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));
      width:min(242px,calc(100vw - 32px));padding:13px;user-select:none;-webkit-user-select:none;}
    #vbBoatCtrl .vb-boat-head, #vbBoatCabin .vb-boat-head, #vbGullPanel .vb-boat-head {display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:9px;}
    #vbBoatCtrl .vb-boat-head strong, #vbBoatCabin .vb-boat-head strong, #vbGullPanel .vb-boat-head strong {font-size:15px;letter-spacing:.08em;}
    #vbBoatCtrl button, #vbBoatCabin button, #vbGullPanel button, #vbBagButton {
      border:1px solid rgba(255,255,255,.34);border-radius:10px;background:rgba(255,255,255,.10);
      color:#fff;font:inherit;cursor:pointer;padding:9px;transition:background .18s ease,border-color .18s ease;
    }
    #vbBoatCtrl button:hover, #vbBoatCabin button:hover, #vbGullPanel button:hover, #vbBagButton:hover {background:rgba(255,255,255,.19);}
    #vbBoatCtrl button:focus-visible, #vbBoatCabin button:focus-visible, #vbGullPanel button:focus-visible, #vbBagButton:focus-visible {outline:2px solid #fff1c5;outline-offset:2px;}
    #vbBoatCtrl [data-exit], #vbBoatCabin [data-close], #vbGullPanel [data-close] {display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:4px 10px;font-size:12px;font-weight:600;}
    #vbBoatCtrl [data-cabin] {display:block;width:100%;margin:0 0 9px;min-height:40px;font-weight:600;}
    #vbBoatCtrl .arrows {display:grid;grid-template-columns:repeat(3,44px);justify-content:center;gap:5px;margin:0;}
    #vbBoatCtrl .arrows button {height:40px;padding:0;font-size:21px;font-weight:600;}
    #vbBagButton {position:fixed;z-index:18;top:calc(19px + env(safe-area-inset-top,0px));
      right:calc(82px + env(safe-area-inset-right,0px));height:43px;min-width:53px;padding:6px 9px;
      border-radius:999px;border-color:rgba(255,255,255,.52);background:rgba(29,42,80,.26);
      backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font:600 13px system-ui,'PingFang TC',sans-serif;}
    #vbBagButton[hidden] {display:none!important;}
    #vbBoatCabin {position:fixed;z-index:19;left:min(66.5%,calc(100% - 192px));top:54%;
      transform:translate(-50%,-50%);width:min(352px,calc(100vw - 32px));
      max-height:min(72dvh,calc(92dvh - 134px),660px);overflow-y:auto;padding:15px;user-select:text;-webkit-user-select:text;}
    #vbBoatCabin[data-anchored] {right:auto;bottom:auto;transform:none;}
    #vbGullPanel {position:fixed;z-index:42;width:min(260px,calc(100vw - 32px));
      max-height:min(62dvh,calc(100dvh - 120px));overflow:auto;padding:14px;overflow-wrap:anywhere;}
    #vbGullPanel .gull-actions {display:grid;gap:7px;}
    #vbGullPanel .gull-actions button {min-height:40px;font-weight:600;white-space:normal;}
    #vbGullPanel p {margin:0;white-space:pre-wrap;}
    #vbGullPanel [role=status]:not(:empty) {margin-top:8px;}
    #vbGullPanel input {min-width:0;box-sizing:border-box;width:100%;padding:8px;font:inherit;}
    #vbBoatCabin[hidden] {display:none!important;}
    #vbBoatCabin .vb-hint {margin:0 0 10px;font-size:12px;opacity:.83;line-height:1.6;}
    #vbBoatCabin .vb-row {padding:11px 0;border-top:1px solid rgba(255,255,255,.2);}
    #vbBoatCabin .vb-row strong {display:block;margin-bottom:3px;font-size:13px;}
    #vbBoatCabin .vb-row p {font-size:12px;margin:0 0 8px;opacity:.87;}
    #vbBoatCabin .vb-tabs {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:6px 0 12px;}
    #vbBoatCabin .vb-tabs button {display:flex;align-items:center;justify-content:center;gap:3px;padding:8px 1px;font-size:12px;white-space:nowrap;}
    #vbBoatCabin .vb-tabs img {width:clamp(12px,3vw,18px);height:auto;aspect-ratio:1;pointer-events:none;}
    #vbBoatCabin .vb-tabs button[aria-selected="true"] {background:rgba(224,161,118,.36);border-color:rgba(255,232,196,.9);}
    #vbBoatCabin .vb-tools {display:flex;flex-wrap:wrap;gap:7px;margin:8px 0;}
    #vbBoatCabin .vb-tools button {flex:1;min-width:75px;}
    #vbBoatCabin button:disabled {opacity:.4;cursor:not-allowed;}
    #vbBoatCabin textarea {display:block;box-sizing:border-box;width:100%;min-height:132px;resize:vertical;
      padding:11px;border-radius:10px;border:1px solid rgba(255,255,255,.35);color:#293850;
      background:#f9f1df;font:14px/1.7 system-ui,'PingFang TC',sans-serif;user-select:text;-webkit-user-select:text;}
    #vbBoatCabin textarea::placeholder {color:#77756f;}
    #vbBoatCabin .vb-paper {padding:14px 13px;border-radius:9px;background:#f9f1df;color:#263653;
      white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.75;min-height:66px;user-select:text;}
    #vbBoatCabin .vb-count {font-size:12px;color:#ffe4ba;}
    @media(max-width:560px) {
      #vbBoatCtrl {width:min(218px,calc(100vw - 32px));padding:11px;}
      #vbBoatCtrl .arrows {grid-template-columns:repeat(3,40px);}
      #vbBoatCtrl .arrows button {height:38px;}
      #vbBoatCabin {left:50%;top:52%;max-height:calc(96dvh - 224px);}
      #vbBagButton {right:calc(80px + env(safe-area-inset-right,0px));}
    }
  `;
  document.head.append(css);
  // ===== 小帆船介面簡化 =====

const boatHudStyle = document.createElement('style');

boatHudStyle.textContent = `
  /* 移除原本大型船舶操作面板 */
  #vbBoatCtrl {
    left: auto !important;
    right: 16px !important;
    top: 78px !important;
    bottom: auto !important;

    width: auto !important;
    padding: 0 !important;

    border: 0 !important;
    border-radius: 0 !important;

    background: transparent !important;
    box-shadow: none !important;

    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  #vbBoatCtrl .vb-boat-head {
    margin: 0 !important;
  }

  /* 隱藏標題與查看船上物品按鈕 */
  #vbBoatCtrl .vb-boat-head strong,
  #vbBoatCtrl [data-cabin] {
    display: none !important;
  }

  #vbBoatCtrl .arrows {display:none;}
  html.vb-sticks-enabled #vbBoatCtrl .arrows {display:grid;}
  #vbBoatCtrl .arrows {
    position:fixed;
    right:calc(16px + env(safe-area-inset-right,0px));
    bottom:calc(16px + env(safe-area-inset-bottom,0px));
  }
  #vbBoatCtrl .arrows button {background:rgba(29,42,80,.54);color:white;touch-action:none;}
  #vbBoatCtrl .arrows button:active {background:#355c97;}
  /* 保留獨立離船按鈕 */
  #vbBoatCtrl [data-exit] {
    min-height: 37px;
    padding: 7px 12px;

    background: rgba(29,42,80,.48);

    border: 1px solid
      rgba(255,255,255,.48);

    border-radius: 999px;
  }

`;

document.head.append(boatHudStyle);
  // 不重綁舊帆船按鍵，只改用相同視覺與增加船艙入口。
  const originalTitle = controls.firstElementChild;
  const head = document.createElement('div');
  head.className = 'vb-boat-head';
  const heading = document.createElement('strong');
  heading.textContent = '小帆船航行';
  head.append(heading, exitButton);
  if (originalTitle && originalTitle !== exitButton) originalTitle.remove();
  controls.prepend(head);
  exitButton.textContent = '離船 ×';
  exitButton.setAttribute('aria-label', '返回球場');
  const cabinButton = document.createElement('button');
  cabinButton.type = 'button';
  cabinButton.dataset.cabin = '1';
  cabinButton.textContent = '查看船上物品';
  controls.insertBefore(cabinButton, arrows);

  const bagButton = document.createElement('button');
  bagButton.id = 'vbBagButton';
  bagButton.type = 'button';
  bagButton.textContent = '防水背包';
  bagButton.setAttribute('aria-label', '打開防水背包');
  bagButton.hidden = !state.bag;
  document.body.append(bagButton);

  // 船上可見的實體物品；已取走便隱藏，不使用 PNG。
  const mesh = (g,w,h,d,x,y,z,color) => {
    const m = new T3.Mesh(new T3.BoxGeometry(w,h,d),new T3.MeshLambertMaterial({color}));
    m.position.set(x,y,z);g.add(m);return m;
  };
  const props = {};
  const envelope = new T3.Group();
  mesh(envelope,.31,.025,.22,0,0,0,0xf7f0d9);
  mesh(envelope,.085,.015,.045,0,.022,0,0xcb8f85);
  envelope.position.set(-.29,.67,-.37);boat.art.add(envelope);props.letter = envelope;
  const bag = new T3.Group();
  mesh(bag,.33,.25,.30,0,.1,0,0x886e58);
  mesh(bag,.37,.04,.32,0,.24,0,0xa8896c);
  const handle = new T3.Mesh(new T3.TorusGeometry(.105,.021,6,16,Math.PI),new T3.MeshLambertMaterial({color:0x6e5043}));
  handle.rotation.z = Math.PI;handle.position.y = .33;bag.add(handle);
  bag.position.set(.27,.67,-.37);boat.art.add(bag);props.bag = bag;
  const log = new T3.Group();
  mesh(log,.33,.04,.45,0,0,0,0xe9dec6);
  mesh(log,.06,.055,.46,-.145,.005,0,0x355c97);
  log.position.set(.24,.708,-.83);log.rotation.y = -.18;boat.art.add(log);props.log = log;
  const syncProps = () => { for (const id of ['letter','bag','log']) props[id].visible = !state[id] && (id === 'bag' || state.deckUnpacked);bagButton.hidden = !state.bag; };
  syncProps();

  const panel = document.createElement('section');
  panel.id = 'vbBoatCabin';panel.hidden = true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','船艙與背包');
  panel.innerHTML = `<div class="vb-boat-head"><strong data-title>船上物品</strong>
    <button type="button" data-close aria-label="關閉面板">×</button></div><div data-content></div>`;
  document.body.append(panel);
  const content = panel.querySelector('[data-content]');
  const title = panel.querySelector('[data-title]');
  let view = 'boat', tab = 'letters', entryIndex = 0;
  let seenSailing = false;
  const button = (text, fn, disabled=false) => {
    const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=disabled;
    if(fn)b.addEventListener('click',fn);return b;
  };
  const el = (tag, klass, text) => {
    const a=document.createElement(tag);if(klass)a.className=klass;if(text!==undefined)a.textContent=text;return a;
  };
  const hint = text => content.append(el('p','vb-hint',text));
  const row = (name, description) => {
    const r=el('div','vb-row');r.append(el('strong','',name));
    if(description)r.append(el('p','',description));content.append(r);return r;
  };
  const tools = host => {const d=el('div','vb-tools');host.append(d);return d;};
  const alreadyPicked = id => id === 'bag' ? state.bag : state.deckPicked[id];
  const picked = id => {
    if (alreadyPicked(id)) return true;
    if (id !== 'bag' && !state.deckUnpacked) return false;
    const next = {...state, [id]:true};
    if (id !== 'bag') next.deckPicked = {...state.deckPicked, [id]:true};
    if (!persistState(next)) return false;
    Object.assign(state, next);
    syncProps();
    window.VBDriftBottles?.syncDeckPapers?.();
    render();
    return true;
  };

  function renderBoat() {
    hint('船艙裡留下了一些東西。');
    for (const [id,name,desc,verb] of [
      ['letter','一封信','一封還未拆開的信。','收起信封'],
      ['bag','背包','可以裝信紙、空白紙和日後撿到的瓶子。','拿起背包'],
      ['log','航海日誌','裡面還有許多空白頁。','拿起日誌']
    ]) {
      if (id !== 'bag' && !state.deckUnpacked) continue;
      const r=row(name, alreadyPicked(id) ? '已收進物品。' : desc);
      const wrap=tools(r);
      wrap.append(button(alreadyPicked(id)?'已取得':verb,()=>picked(id),alreadyPicked(id)));
    }
    if(state.bag){
      const wrap=tools(content);
      wrap.append(button('打開背包',()=>open('bag')));
    }
  }
  function renderLetters() {
    if(state.letter){
      const r=row('船上找到的信',state.letterOpened?'已拆封，可再次閱讀。':'目前還是封好的。');
      tools(r).append(button(state.letterOpened?'閱讀':'拆開信封',()=>{
        playItemSound('paper-turn');state.letterOpened=true;persist();view='letter';render();
      }));
    }
    if(state.letters.length){
      for(const letter of state.letters){
        const r=row(letter.sender || '一封漂來的信','已收藏');
        tools(r).append(button('閱讀',()=>{playItemSound('paper-turn');view='found-letter';panel.dataset.letterId=letter.id;render();}));
      }
    }
    if(!state.letter && !state.letters.length)hint('目前還沒有收藏的信件。');
  }
  function renderFirstLetter() {
    const r=row('船上找到的信','');
    r.append(el('div','vb-paper',FIRST_LETTER_TEXT));
    tools(r).append(button('返回信件',()=>{view='bag';tab='letters';render();}));
  }
  function renderFoundLetter() {
    const letter=state.letters.find(l=>l.id===panel.dataset.letterId);
    const r=row(letter?.sender || '一封信','');
    r.append(el('div','vb-paper',letter?.text || ''));
    tools(r).append(button('返回信件',()=>{view='bag';tab='letters';render();}));
  }
  function renderJournal() {
    if(!state.log){hint('航海日誌還留在船上。');return;}
    hint(`共 ${state.pageCapacity} 頁，剩 ${state.pagesRemaining} 頁空白。日誌每頁文字會自動保存在這台裝置。`);
    const bar=tools(content);
    bar.append(button('寫新的一頁',()=>{
      if(state.pagesRemaining<=0)return;
      state.pagesRemaining--;state.entries.unshift({id:newId(),text:'',at:Date.now()});
      if (!persist()) { state.entries.shift(); state.pagesRemaining++; hint('儲存失敗，未新增頁面。'); return; }
      playItemSound('paper-turn');entryIndex=0;render();
    },state.pagesRemaining===0));
    bar.append(button('取出一張空白紙',()=>{
      if(state.pagesRemaining<=0)return;
      state.pagesRemaining--;state.sheets.unshift({id:newId(),text:'',at:Date.now()});
      if (!persist()) { state.sheets.shift(); state.pagesRemaining++; hint('儲存失敗，未取出紙張。'); return; }
      playItemSound('paper-turn');tab='sheets';render();
    },state.pagesRemaining===0));
    if(state.entries.length===0){hint('這本日誌目前還沒有寫過的頁面。');return;}
    entryIndex=Math.min(entryIndex,state.entries.length-1);
    const entry=state.entries[entryIndex];
    const r=row(`第 ${state.entries.length-entryIndex} 頁`,'');
    const box=el('textarea');box.maxLength=MAX_TEXT;
    box.value=entry.text;box.placeholder='在這一頁留下文字……';
    box.setAttribute('aria-label','航海日誌內容');
    box.addEventListener('input',()=>{entry.text=box.value;persist();});
    r.append(box);
    const turn=tools(r);
    turn.append(button('上一頁',()=>{playItemSound('paper-turn');entryIndex++;render();},entryIndex>=state.entries.length-1));
    turn.append(button('下一頁',()=>{playItemSound('paper-turn');entryIndex--;render();},entryIndex===0));
  }
  function packSheet(sheet) {
    const empty = state.bottles.find(b => !b.text);
    if (!empty || !sheet.text.trim() || !state.sheets.includes(sheet)) return;
    const next = { ...state,
      sheets: state.sheets.filter(s => s !== sheet),
      bottles: state.bottles.map(b => b === empty ? { ...b, text: sheet.text } : b)
    };
    if (!persistState(next)) { hint('裝瓶未能儲存，紙條仍在背包裡。'); return; }
    Object.assign(state, next);
    tab = 'bottles';
    render();
  }

  function launchMessage(id, x, z) {
    const bottle = state.bottles.find(b => b.id === id);
    if (!access.isSailing() || !bottle?.text.trim() || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    const message = { id: newId(), bottleId: id, text: bottle.text, x, z };
    const next = { ...state, bottles: state.bottles.filter(b => b !== bottle),
      afloat: [...state.afloat, message] };
    if (!persistState(next)) return null;
    Object.assign(state, next);
    return message;
  }

  function renderSheets() {
    if(!state.log){hint('取得航海日誌後，才能從裡面取出紙張。');return;}
    if(!state.sheets.length){hint('背包裡沒有取出的紙張。可以從航海日誌取一頁。');
      tools(content).append(button('打開航海日誌',()=>{tab='journal';render();}));return;}
    for (const [index, sheet] of state.sheets.entries()) {
      const r=row(`取出的紙張 ${index+1}`,'寫下想讓它帶走的話。');
      const box=el('textarea');box.maxLength=MAX_TEXT;box.value=sheet.text;
      box.placeholder='想寫給誰，或單純留下什麼……';
      box.setAttribute('aria-label','紙張文字');
      r.append(box);
      const empty = state.bottles.some(b => !b.text);
      const pack = button('放入空瓶', () => packSheet(sheet), !empty || !sheet.text.trim());
      tools(r).append(pack);
      if (!empty) r.append(el('p','vb-hint','先從海上撿一個漂流瓶。收藏瓶中信後，也會得到空瓶。'));
      const status = el('p','vb-hint','');
      status.setAttribute('role','status');
      r.append(status);
      box.addEventListener('input', () => {
        sheet.text = box.value;
        status.textContent = persist() ? '' : '文字尚未儲存，請先複製備份。';
        pack.disabled = !empty || !sheet.text.trim();
      });
    }
  }
  function renderBottles() {
    if(!state.bottles.length){hint('背包裡還沒有瓶子。以後出航時，可能會撿到漂流瓶或空瓶。');return;}
    for (const [i, bottle] of state.bottles.entries()) {
      const r = row(`瓶子 ${i+1}`, bottle.text ? '已裝入紙條' : '空瓶');
      if (!bottle.text) {
        tools(r).append(button('選擇紙張', () => { tab='sheets'; render(); }));
        continue;
      }
      r.append(el('div','vb-paper',bottle.text));
      tools(r).append(button('投回大海', () => {
        if (!window.VBDriftBottles?.releaseBottle(bottle.id)) hint('未能投出，瓶子仍在背包裡。');
      }, !access.isSailing()));
      if (!access.isSailing()) r.append(el('p','vb-hint','上船後即可投回大海。'));
    }
  }
  // Match the deck envelope, blue journal, loose journal page and corked glass bottle.
  const bagIconShapes = {
    letters: '<path fill="#f9f0d9" stroke="#685e55" d="M2 5.5h20v14H2z"/><path fill="none" stroke="#ad977e" d="m3 7 9 6 9-6"/><path fill="#c99088" d="M10 10h4v3h-4z"/>',
    journal: '<path fill="#263653" d="M4 4 17 2l4 2v16L7 23l-3-2z"/><path fill="#f0e5d2" d="m7 19 13-2v2L7 22z"/><path fill="#355c97" stroke="#94aecb" stroke-width=".7" d="m4 4 13-2 3 2v13L7 20l-3-2z"/><path fill="#263653" d="m4 4 3 1v15l-3-2z"/>',
    sheets: '<path fill="#f9f1df" stroke="#9a8970" d="M5 2h11l4 4v15L5 22z"/><path fill="#d5c5a8" d="M16 2v5l4-1z"/>',
    bottles: '<g transform="rotate(38 12 12)"><path fill="#c9eef2" fill-opacity=".65" stroke="#c9eef2" d="M10 4h4v4l2.5 2v10q-4.5 2-9 0V10L10 8z"/><path fill="#ffefcf" d="M10 11h3v8h-3z"/><path fill="#cba47b" stroke="#856647" stroke-width=".7" d="M9.7 1.5h4.6v3.2H9.7z"/></g>'
  };
  function renderBag() {
    hint('這些物品可以帶離小帆船，隨時回來查看。');
    const tabs=el('div','vb-tabs');tabs.setAttribute('role','tablist');
    for (const [id,name] of [['letters','信件'],['journal','日誌'],['sheets','紙張'],['bottles','瓶子']]) {
      const b=button(name,()=>{tab=id;render();});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(tab===id));
      const icon = document.createElement('img');
      icon.alt = '';
      icon.draggable = false;
      icon.src = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + bagIconShapes[id] + '</svg>'
      );
      b.prepend(icon);
      tabs.append(b);
    }
    content.append(tabs);
    if(tab==='letters')renderLetters();
    else if(tab==='journal')renderJournal();
    else if(tab==='sheets')renderSheets();
    else renderBottles();
  }
  function render() {
    content.replaceChildren();
    title.textContent=view==='boat'?'船上物品':view==='bag'?'防水背包':'閱讀信件';
    if(view==='boat')renderBoat();
    else if(view==='bag')renderBag();
    else if(view==='letter')renderFirstLetter();
    else renderFoundLetter();
  }
  // Keep the hull, sail and mast bounds in boat coordinates, before wave animation.
  const shipCorners = [];
  for (const mesh of boat.art.children) {
    if (!mesh.isMesh || !(mesh.material.opacity > 0)) continue;
    mesh.updateMatrix();
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const {min, max} = mesh.geometry.boundingBox;
    for (let i = 0; i < 8; i++) {
      shipCorners.push(new T3.Vector3(i & 1 ? max.x : min.x,
        i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(mesh.matrix));
    }
  }
  const levelBoat = new T3.Matrix4();
  const projected = new T3.Vector3();
  function placeBesideBoat() {
    if (panel.hidden) return;
    if (!access.isSailing()) {
      if (panel.hasAttribute('data-anchored')) {
        panel.removeAttribute('data-anchored');
        for (const prop of ['left','top','max-height']) panel.style.removeProperty(prop);
      }
      return;
    }
    panel.dataset.anchored = '';
    // Use navigation position and heading. The rendered hull is free to bob and roll.
    levelBoat.makeRotationY(boat.root.rotation.y + boat.art.rotation.y);
    levelBoat.setPosition(boat.x, .1, boat.z);
    placeBesideObject(panel, shipCorners, levelBoat);
  }

  function placeBesideObject(panel, corners, matrix) {
    const viewport = cv.getBoundingClientRect();
    const toX = x => viewport.left + (1 + x) * viewport.width / 2;
    const toY = y => viewport.top + (1 - y) * viewport.height / 2;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    cam.updateMatrixWorld();
    for (const corner of corners) {
      projected.copy(corner).applyMatrix4(matrix).project(cam);
      if (projected.z < -1 || projected.z > 1) continue;
      const x = toX(projected.x), y = toY(projected.y);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
    }
    if (panel.id === 'vbGullPanel') {
      const outside = right < viewport.left || left > viewport.right ||
        bottom < viewport.top || top > viewport.bottom;
      panel.style.visibility = outside ? 'hidden' : '';
      if (outside) return;
    }
    if (!Number.isFinite(left)) return;
    const gap = 12;
    const width = panel.offsetWidth;
    const minX = viewport.left + gap;
    const maxX = Math.max(minX, viewport.right - gap - width);
    const minY = Math.max(viewport.top + gap, exitButton.getBoundingClientRect().bottom + gap);
    const controlTop = arrows.offsetHeight ? arrows.getBoundingClientRect().top : viewport.bottom;
    const maxY = Math.max(minY + 64, Math.min(controlTop, viewport.bottom) - gap);
    let x, y;
    let heightLimit = maxY - minY;
    const beside = right + gap <= maxX || left - gap - width >= minX;
    if (beside) {
      x = right + gap <= maxX ? right + gap : left - gap - width;
    } else {
      // A narrow screen can fit the panel above or below the boat.
      x = (left + right - width) / 2;
      const above = top - gap - minY, below = maxY - bottom - gap;
      heightLimit = Math.min(heightLimit, Math.max(100, above, below));
      y = above >= below ? top - gap : bottom + gap;
    }
    panel.style.maxHeight = Math.round(heightLimit) + 'px';
    const height = panel.offsetHeight;
    if (beside) y = (top + bottom - height) / 2;
    else if (top - gap - minY >= maxY - bottom - gap) y -= height;
    panel.style.left = Math.round(Math.max(minX, Math.min(maxX, x))) + 'px';
    panel.style.top = Math.round(Math.max(minY, Math.min(maxY - height, y))) + 'px';
  }

  const renderWorldItems = window.worldItemsRenderStep;
  window.worldItemsRenderStep = (...args) => {
    renderWorldItems?.(...args);
    placeBesideBoat();
  };
  function close() {panel.hidden=true;}
  let unpacking = false;
  function open(which='bag', sound='bag-zipper', requestedTab='letters') {
    if(which==='boat' && !access.isSailing())return;
    if(which==='bag' && !state.bag)return;
    if (unpacking) return;
    if(which==='bag') playItemSound(sound);
    const showPanel = () => {
      view=which;tab=requestedTab;
      if(access.isSailing())access.pauseControls?.();
      render();panel.hidden=false;placeBesideBoat();
    };
    if (which === 'bag' && access.isSailing() && !state.unpackAnimationSeen &&
        window.VBDriftBottles?.unpackDeckPapers) {
      close();
      access.pauseControls?.();
      unpacking = true;
      window.VBDriftBottles.unpackDeckPapers(completed => {
        unpacking = false;
        if (!completed) return;
        const next = {...state, deckUnpacked:true, unpackAnimationSeen:true};
        if (persistState(next)) Object.assign(state,next);
        else popText('背包未能儲存，請再試一次。');
        showPanel();
      });
      return;
    }
    showPanel();
  }
  cabinButton.addEventListener('click',()=>{
    if(!access.isSailing())return;
    if(!panel.hidden){close();return;}
    open('boat');
  });
  bagButton.addEventListener('click',()=>{
    if(!panel.hidden){close();return;}
    open('bag');
  });
  panel.querySelector('[data-close]').addEventListener('click',close);
  exitButton.addEventListener('click',close);
  // 船艙打開後，鍵盤不會同時控制帆船或觸發其他球場操作。
  window.addEventListener('keydown',e=>{
    if(panel.hidden)return;
    if(access.isSailing() && /^(arrow(up|down|left|right)|[wasd])$/i.test(e.key) &&
        !['TEXTAREA','INPUT','SELECT'].includes(document.activeElement?.tagName)) { close(); return; }
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D',' ','Enter'].includes(e.key)){
      if(!['TEXTAREA','INPUT'].includes(document.activeElement?.tagName))e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
  // 離開特殊視角時若船艙還開著，收起面板；背包在陸地開啟不受影響。
  const observer=new MutationObserver(()=>{
    if(controls.style.display==='none' && view==='boat')close();
  });
  observer.observe(controls,{attributes:true,attributeFilter:['style']});

  // 公開接口保留原始方法；後續漂流瓶可以直接與同一份存檔接軌。
  window.VBBoatCabin = {
  placeBesideObject,
  getState: () => clone(state),
  ...(VB_IS_DEV ? {createGullTestSheet() {
    if (!state.pagesRemaining || state.sheets.length>=100) throw Error('測試日誌已用完。');
    const sheets=[{id:newId(), text:'海風今天很輕，這是一張測試紙條。', at:Date.now()},...state.sheets];
    const next={...state, sheets, pagesRemaining:state.pagesRemaining-1};
    if (!persistState(next)) throw Error('測試紙條無法儲存。');
    Object.assign(state,next);
  }} : {}),
  courierSheets: () => state.sheets.filter(s=>s.text.trim()).map(s=>({...s})),
  keepCourierReply(id, text) {
    if (state.letters.some(l=>l.id===id)) return true;
    if (state.letters.length >= 100 || !text || text.length > 4000) return false;
    const letters = [...state.letters, {id, text, sender:'創作者的回信'}];
    if (!persistState({...state, letters})) return false;
    state.letters = letters;
    if (!panel.hidden) render();
    return true;
  },

  show: () => open('boat'),

  hide: close,

  openBackpack: () => open('bag'),

  // 直接打開背包內指定分類
  openBackpackTab: (name = 'letters') => {
    if (!state.bag) return false;

    const section = ['letters','journal','sheets','bottles'].includes(name) ? name : 'letters';
    open('bag', section === 'journal' ? 'paper-turn' : 'bag-zipper', section);
    return true;
  },

  // 點擊船上的實體物件時取得物品
  takeItem: id => {
    if (!['bag', 'letter', 'log'].includes(id)) {
      return false;
    }

    return picked(id);
  },

  // 直接閱讀船上原本的信件
  openBoatLetter: () => {
    if (!state.letter) return false;

    if (!state.letterOpened) {
      state.letterOpened = true;
      persist();
    }

    open('boat');
    playItemSound('paper-turn');
    view = 'letter';
    render();

    return true;
  },

  isOpen: () => !panel.hidden,

  collectDriftBottle,
  launchMessage,
    addLetter:(id,text,sender='')=>{
      if(!state.bag || typeof id!=='string' || !id || typeof text!=='string')return false;
      if(state.letters.some(l=>l.id===id))return false;
      state.letters.push({id:limit(id,70),text:limit(text,4000),sender:limit(sender,100)});
      return persist();
    },
    addBottle:(id,text='')=>{
      if(!state.bag || typeof id!=='string' || !id || typeof text!=='string')return false;
      if(state.bottles.some(b=>b.id===id))return false;
      state.bottles.push({id:limit(id,70),text:limit(text)});
      return persist();
    },

    hasCollectedBottle: id =>
  state.collectedBottleIds.includes(id),

markCollectedBottle: id => {
  if (typeof id !== 'string' || !id || id.length > 70)
    return false;

  if (!state.collectedBottleIds.includes(id))
    state.collectedBottleIds.push(id);

  state.collectedBottleIds =
    state.collectedBottleIds.slice(-500);

  return persist();
},
    listSheets:()=>clone(state.sheets)
  };
})();
