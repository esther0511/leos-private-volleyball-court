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
  const voyagePages = [
    { date: '2022/02/14', text: `這次帶了克萊爾推薦給我的書，原本打算至少讀完一章。

但海風實在太冷，一點也不想把手伸出來。勉強翻了幾頁，還是決定把書收起來，準備返航。

還是早點回家幫克萊爾做菜好了。` },
    { date: '2022/06/18', text: `今天經過了一塊形狀像是鯨魚的礁岩。

突然有點好奇，在我還沒出生以前，它是不是就已經在這裡了？

不知道曾有多少人經過它，又有多少人和我一樣，盯著它發呆。` },
    { date: '2023/12/01', text: `剛才整理衣服時，發現上面還黏著幾根安琪的毛。

不知道她現在是不是又睡在我的枕頭上。` },
    { date: '2023/12/02', text: `有時候出航前會覺得，只要在海上待幾天，應該就能想清楚一些事情。

但常常是回去以後，還是不知道該怎麼辦。

不過，通常那幾天都能睡得滿好的。` },
    { date: '2024/10/30', text: `想了很久，還是不知道回去以後該怎麼和她聊那件事。

在心裡演練了幾次，怎麼說都覺得有些奇怪。

平常明明有那麼多話可以聊，偏偏這種時候，卻連第一句話都不知道該怎麼開口。` },
    { date: '2025/07/15', text: `上次出航前寫的信，竟然直到這次出航才想起來要拆。看著上面寫的煩惱，我一點也想不起是什麼事情。看來航行使我忘記煩惱。

— — —

剛剛突然想起來是什麼事了。大概半年前，咖啡廳一直請不到人，生意也不太好。老闆一度考慮把店收起來，那時候還以為自己要沒工作了，幾乎每天都睡不好。幸好後來有繼續經營下去，因為沒過多久生意就好了起來。

不過回想起這件事時，我印象最深刻的是返航那天，克萊爾在岸邊拿給我的焦糖布蕾。那是我吃過最好吃的布蕾。看來是克萊爾會使我忘記煩惱，好想見她呀。` },
    { date: '2025/07/16', text: `下午有一隻海鷗在船上待了很久。

本來以為牠只是飛累了，後來發現牠一直盯著我用保鮮盒裝起來的三明治。

分了一點給牠以後，牠就飛走了。

真是個目的明確的傢伙。` },
    { date: '2026/12/03', text: `原本預計昨晚就要到家的，但在返航時天空飄起雨滴，接著雨勢變得又快又急，風浪也愈來愈強。

後來幾乎沒辦法控制船的航向，連自己被吹到了哪裡都不太清楚。

就在我以為自己可能再也回不了家的時候，小船被海浪推到一片礁岩後方，擱在了兩塊岩石之間。我就在那裡熬到了天亮。

今天上午，天空晴朗得像昨晚無事發生。

甚至還出現了一道彩虹，像是在慶祝我撿回一條命，又或者，它知道今天是我的生日。

看著陽光落在海面上，隨著波浪一閃一閃的，突然想起第一次學習駕駛帆船的時候，也是被這樣的景色吸引。

海浪有自己的起伏，而我能做的，是順著風向調整船帆，讓小船在海浪間前行。

在海上的時候，總會特別清楚地感覺到，人類真的很渺小。` }
  ];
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
    // Older saves mixed inventory ownership with placement, so replay the
    // introduction once while retaining all journal and letter contents.
    deckUnpacked: saved.deckPlacementVersion === 1 && saved.deckUnpacked === true,
    deckPlacementVersion: 1,
    log: saved.log === true,
    letterOpened: saved.letterOpened === true,
    entries,
    sheets: validSheets,
    pageCapacity,
    pagesRemaining: pageCapacity - used,
    // 沿用漂流瓶與回信共用的收藏資料。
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
    #vbBoatCtrl button, #vbBoatCabin button, #vbGullPanel button {
      border:1px solid rgba(255,255,255,.34);border-radius:10px;background:rgba(255,255,255,.10);
      color:#fff;font:inherit;cursor:pointer;padding:9px;transition:background .18s ease,border-color .18s ease;
    }
    #vbBoatCtrl button:hover, #vbBoatCabin button:hover, #vbGullPanel button:hover {background:rgba(255,255,255,.19);}
    #vbBoatCtrl button:focus-visible, #vbBoatCabin button:focus-visible, #vbGullPanel button:focus-visible {outline:2px solid #fff1c5;outline-offset:2px;}
    #vbBoatCtrl [data-exit], #vbBoatCabin [data-close], #vbGullPanel [data-close] {display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:4px 10px;font-size:12px;font-weight:600;}
    #vbBoatCtrl [data-cabin] {display:block;width:100%;margin:0 0 9px;min-height:40px;font-weight:600;}
    #vbBoatCtrl .arrows {display:grid;grid-template-columns:repeat(3,44px);justify-content:center;gap:5px;margin:0;}
    #vbBoatCtrl .arrows button {height:40px;padding:0;font-size:21px;font-weight:600;}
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
    #vbBoatCabin .vb-paper.vb-voyage-ink {color:#355c97;}
    #vbBoatCabin .vb-count {font-size:12px;color:#ffe4ba;}
    @media(max-width:560px) {
      #vbBoatCtrl {width:min(218px,calc(100vw - 32px));padding:11px;}
      #vbBoatCtrl .arrows {grid-template-columns:repeat(3,40px);}
      #vbBoatCtrl .arrows button {height:38px;}
      #vbBoatCabin {left:50%;top:52%;max-height:calc(96dvh - 224px);}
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



  const panel = document.createElement('section');
  panel.id = 'vbBoatCabin';panel.hidden = true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','船艙與背包');
  panel.innerHTML = `<div class="vb-boat-head"><strong data-title>船上物品</strong>
    <button type="button" data-close aria-label="關閉面板">×</button></div><div data-content></div>`;
  document.body.append(panel);
  const content = panel.querySelector('[data-content]');
  const title = panel.querySelector('[data-title]');
  let view = 'bag', tab = 'bottles', journalPage = 0;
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
  function picked(id) {
    if (!access.isSailing() || (id !== 'bag' && !state.deckUnpacked)) return false;
    if (state[id]) return true;
    const next = {...state, [id]:true};
    // Grant once, in the same save as the first pickup. An empty bag may be a used bag.
    if (id === 'bag' && !state.bottles.length && !state.afloat.length) {
      next.bottles = Array.from({length:3}, (_,i) => ({id:'starter-'+(i+1), text:''}));
    }
    if (!persistState(next)) return false;
    Object.assign(state, next);
    return true;
  }
  function renderFirstLetter() {
    content.append(el('div','vb-paper vb-voyage-ink',FIRST_LETTER_TEXT));
  }
  function renderLetters() {
    if (!state.letters.length) {
      hint('收藏的漂流瓶信件和回信會放在這裡。');
      return;
    }
    for (const letter of [...state.letters].reverse()) {
      const details = el('details', 'vb-row');
      const preview = letter.text.trim().replace(/\s+/g, ' ');
      const label = preview.length > 24 ? preview.slice(0, 24) + '…' : preview;
      const summary = el('summary', '', label);
      details.addEventListener('toggle', () => {
        summary.textContent = details.open ? '收起信件' : label;
      });
      details.append(summary, el('div', 'vb-paper', letter.text));
      content.append(details);
    }
  }
  function renderJournal() {
    if(!state.log){hint('航海日誌還留在船上。');return;}
    const totalPages = voyagePages.length + state.pageCapacity;
    hint('日誌每頁文字會自動保存在這台裝置。');
    const bar=tools(content);
    bar.append(button('寫新的一頁',()=>{
      if(state.pagesRemaining<=0)return;
      state.pagesRemaining--;state.entries.unshift({id:newId(),text:'',at:Date.now()});
      if (!persist()) { state.entries.shift(); state.pagesRemaining++; hint('儲存失敗，未新增頁面。'); return; }
      playItemSound('paper-turn');journalPage=voyagePages.length+state.entries.length-1;render();
    },state.pagesRemaining===0));
    bar.append(button('取出一張空白紙',()=>{
      if(state.pagesRemaining<=0)return;
      state.pagesRemaining--;state.sheets.unshift({id:newId(),text:'',at:Date.now()});
      if (!persist()) { state.sheets.shift(); state.pagesRemaining++; hint('儲存失敗，未取出紙張。'); return; }
      playItemSound('paper-turn');tab='sheets';render();
    },state.pagesRemaining===0));
    const pageCount = voyagePages.length + state.entries.length;
    journalPage = Math.min(journalPage, pageCount - 1);
    const story = voyagePages[journalPage];
    const r = row(`${journalPage + 1}/${totalPages}`, '');
    if (story) {
      r.append(el('div', 'vb-paper vb-voyage-ink', `${story.date}\n\n${story.text}`));
    } else {
      const entry = state.entries[pageCount - 1 - journalPage];
      const box = el('textarea');
      box.maxLength = MAX_TEXT;
      box.value = entry.text;
      box.placeholder = '在這一頁留下文字……';
      box.setAttribute('aria-label', '航海日誌內容');
      const status = el('p','vb-hint','');
      status.setAttribute('role','status');
      box.addEventListener('input', () => {
        entry.text = box.value;
        status.textContent = persist() ? '' : '文字尚未儲存，請先複製備份。';
      });
      r.append(box, status);
    }
    const turn = tools(r);
    function turnPage(offset) {
      playItemSound('paper-turn');
      journalPage += offset;
      render();
    }
    turn.append(button('上一頁', () => turnPage(-1), journalPage === 0));
    turn.append(button('下一頁', () => turnPage(1), journalPage === pageCount - 1));
  }
  function packSheet(sheet, empty) {
    if (!state.bottles.includes(empty) || empty.text || !sheet.text.trim() || !state.sheets.includes(sheet)) return;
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
      const r=row(`取出的紙張 ${index+1}`);
      const box=el('textarea');box.maxLength=MAX_TEXT;box.value=sheet.text;
      box.placeholder='寫下想讓大海帶走的話......';
      box.setAttribute('aria-label','紙張文字');
      r.append(box);
      const status = el('p','vb-hint','');
      status.setAttribute('role','status');
      r.append(status);
      box.addEventListener('input', () => {
        sheet.text = box.value;
        status.textContent = persist() ? '' : '文字尚未儲存，請先複製備份。';
      });
    }
  }
  let selectedBottleId = null;
  function renderBottles() {
    if(!state.bottles.length){hint('背包裡還沒有瓶子。以後出航時，可能會撿到漂流瓶或空瓶。');return;}
    for (const filled of [true, false]) {
      const items = state.bottles.filter(b => Boolean(b.text) === filled);
      if (!items.length) continue;
      const group = row(filled ? '有紙條' : '空瓶');
      const grid = el('div','');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-top:8px';
      group.append(grid);
      for (const bottle of items) {
        const label = '瓶子 ' + (state.bottles.indexOf(bottle) + 1);
        const tile = button('', () => { selectedBottleId = bottle.id; render(); });
        tile.style.cssText = 'min-width:0;padding:5px 0';
        tile.setAttribute('aria-label', label + (filled ? '，有紙條' : '，空瓶'));
        tile.title = tile.getAttribute('aria-label');
        tile.setAttribute('aria-pressed', String(selectedBottleId === bottle.id));
        if (selectedBottleId === bottle.id) tile.style.borderColor = '#ffda98';
        const icon = document.createElement('img');
        icon.alt = '';
        icon.width = 30;
        icon.height = 34;
        const shape = filled ? bagIconShapes.bottles : bagIconShapes.bottles.replace(/<path fill="#ffefcf"[^>]*\/>/, '');
        icon.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + shape + '</svg>');
        tile.append(icon);
        grid.append(tile);
      }
    }
    for (const [i, bottle] of state.bottles.entries()) {
      if (selectedBottleId !== bottle.id) continue;
      const r = row(`瓶子 ${i+1}`, bottle.text ? '已裝入紙條' : '空瓶');
      if (!bottle.text) {
        tools(r).append(button('選擇紙張', () => {
          const choices = tools(r);
          const sheets = state.sheets.filter(sheet => sheet.text.trim());
          if (!sheets.length) choices.append(el('p','vb-hint','先在航海日誌裡寫好一張紙條。'));
          for (const sheet of sheets) {
            const choice = button(sheet.text.slice(0,36), () => packSheet(sheet, bottle));
            const icon = document.createElement('img');
            icon.alt = '';
            icon.width = icon.height = 18;
            icon.style.cssText = 'vertical-align:middle;margin-inline-end:6px';
            icon.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + bagIconShapes.sheets + '</svg>');
            choice.prepend(icon);
            choices.append(choice);
          }
          r.querySelector('button').disabled = true;
        }));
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
    letters: '<rect x="2" y="5" width="20" height="14" rx="2" fill="#f9f1df"/><path d="M3 6l9 7 9-7" fill="none" stroke="#9a8970" stroke-width="1.5"/>',
    journal: '<path fill="#263653" d="M4 4 17 2l4 2v16L7 23l-3-2z"/><path fill="#f0e5d2" d="m7 19 13-2v2L7 22z"/><path fill="#355c97" stroke="#94aecb" stroke-width=".7" d="m4 4 13-2 3 2v13L7 20l-3-2z"/><path fill="#263653" d="m4 4 3 1v15l-3-2z"/>',
    sheets: '<path fill="#f9f1df" stroke="#9a8970" d="M5 2h11l4 4v15L5 22z"/><path fill="#d5c5a8" d="M16 2v5l4-1z"/>',
    bottles: '<g transform="rotate(38 12 12)"><path fill="#c9eef2" fill-opacity=".65" stroke="#c9eef2" d="M10 4h4v4l2.5 2v10q-4.5 2-9 0V10L10 8z"/><path fill="#ffefcf" d="M10 11h3v8h-3z"/><path fill="#cba47b" stroke="#856647" stroke-width=".7" d="M9.7 1.5h4.6v3.2H9.7z"/></g>'
  };
  function renderSections() {
    const tabs=el('div','vb-tabs');tabs.setAttribute('role','tablist');
    const sections = view === 'journal' ? [['journal','日誌'],['sheets','紙張']] :
      [['bottles','瓶子'],['letters','信件']];
    tabs.style.gridTemplateColumns = 'repeat(' + sections.length + ',minmax(0,1fr))';
    for (const [id,name] of sections) {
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
    if(tab==='journal')renderJournal();
    else if(tab==='sheets')renderSheets();
    else if(tab==='letters')renderLetters();
    else renderBottles();
  }
  function render() {
    content.replaceChildren();
    title.textContent=view==='journal'?'航海日誌':view==='bag'?'防水背包':'一封有點潮濕的信';
    if(view==='letter')renderFirstLetter();
    else renderSections();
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
  function open(which='bag', sound='bag-zipper', requestedTab='bottles') {
    if (!access.isSailing()) return;
    if(which==='bag' && !state.bag)return;
    if (unpacking) return;
    playItemSound(sound);
    const showPanel = () => {
      view=which;tab=requestedTab;
      if(access.isSailing())access.pauseControls?.();
      render();panel.hidden=false;placeBesideBoat();
      window.courtCounts?.touch(which);
    };
    if (which === 'bag' && !state.deckUnpacked &&
        window.VBDriftBottles?.unpackDeckPapers) {
      close();
      access.pauseControls?.();
      unpacking = true;
      window.VBDriftBottles.unpackDeckPapers(completed => {
        unpacking = false;
        if (!completed) return;
        const next = {...state, deckUnpacked:true};
        if (persistState(next)) Object.assign(state,next);
        else popText('背包未能儲存，請再試一次。');
        showPanel();
      });
      return;
    }
    showPanel();
  }
  panel.querySelector('[data-close]').addEventListener('click',close);
  exitButton.addEventListener('click',close);
  // 船艙打開後，鍵盤不會同時控制帆船或觸發其他球場操作。
  window.addEventListener('keydown',e=>{
    if(panel.hidden)return;
    if(access.isSailing() && /^(arrow(up|down|left|right)|[wasd])$/i.test(e.key) &&
        !['TEXTAREA','INPUT','SELECT'].includes(document.activeElement?.tagName)) { close(); return; }
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D',' ','Enter'].includes(e.key)){
      if(!['TEXTAREA','INPUT','BUTTON','SUMMARY'].includes(document.activeElement?.tagName))e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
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

  resetPreviewDeck() {
    if (!VB_IS_DEV) return;
    state.deckUnpacked = false;
    persist();
    close();
    window.VBDriftBottles?.syncDeckPapers();
  },


  hide: close,

  openBackpack: () => open('bag'),

  openJournal: () => {
    if (state.deckUnpacked && state.log) open('journal', 'paper-turn', 'journal');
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
    if (!access.isSailing() || !state.deckUnpacked || !state.letter) return false;

    if (!state.letterOpened) {
      state.letterOpened = true;
      persist();
    }

    open('letter', 'envelope-slide', 'letters');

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
