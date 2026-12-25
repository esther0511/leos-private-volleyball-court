// Mr. Reply shares the player session. No email, auth tokens or admin state in saves.
(() => {
  'use strict';
  if (VB_IS_DEV) return;
  const linkKey='vb-cloud-link-v1', backupKey='vb-cloud-before-v1';
  const getLink=()=>JSON.parse(vbStore.getItem(linkKey)||'null');
  const snapshot=()=>Object.fromEntries(VB_SAVE_KEYS.map(k=>[k,vbStore.getItem(k)]));
  const envelope=storage=>({format:'volleyball-game-save',version:2,scope:'production',exportedAt:new Date().toISOString(),storage});
  const validate=storage=>{
    if (!storage || !VB_SAVE_KEYS.every(k=>Object.hasOwn(storage,k))) throw Error('進度資料不完整，已停止同步。');
    checkGameSave(envelope(storage));
    if (!JSON.parse(storage['vb-visit-dates'])?.length) throw Error('沒有造訪紀錄，已保留原存檔。');
    return storage;
  };
  const equal=(a,b)=>VB_SAVE_KEYS.every(k=>a[k]===b[k]);
  const summary=s=>{
    const days=JSON.parse(s['vb-visit-dates']||'[]');
    const cabin=JSON.parse(s['vb-boat-cabin-v1']||'{}');
    return days.length+' 天・心情 '+JSON.parse(s['vb-notes']||'[]').length+' 則・收藏 '+(cabin.letters?.length||0)+' 封';
  };
  const element=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
  const dialog=element('dialog','');
  dialog.id='replyCloud';
  dialog.setAttribute('aria-label','遊戲存檔');
  const header=element('header','遊戲存檔');
  const body=element('section',''),note=element('p','');
  note.setAttribute('role','status');
  const close=element('button','關閉');
  close.onclick=()=>dialog.close();
  header.append(close);
  const entry=element('button','遊戲存檔');
  entry.className='btn';entry.type='button';
  entry.setAttribute('aria-haspopup','dialog');
  document.querySelector('#card .foot').append(entry);
  const footer=element('footer');
  dialog.append(header,body,note,footer);
  document.body.append(dialog);
  const style=element('style',`
    #replyCloud{box-sizing:border-box;width:min(380px,92vw);max-height:85dvh;overflow:auto;overscroll-behavior:contain;
      border:1px solid #ffffff70;border-radius:18px;color:#fff;background:#22365c;padding:20px;line-height:1.65;font-size:14px}
    #replyCloud::backdrop{background:#0a193970}
    #replyCloud header{display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:16px}
    #replyCloud section{display:grid;gap:10px;margin-top:15px;grid-template-columns:minmax(0,1fr)}
    #replyCloud p{margin:0;white-space:pre-line;overflow-wrap:anywhere}
    #replyCloud input,#replyCloud button{box-sizing:border-box;min-width:0;min-height:42px;padding:9px 12px;border:1px solid #ffffff60;border-radius:10px;font:inherit}
    #replyCloud input{font-size:16px;background:white;color:#182947;user-select:text}
    #replyCloud button{background:#355c97;color:white;cursor:pointer}
    #replyCloud button.primary{background:#ffde81;color:#1d2a50;font-weight:700}
    #replyCloud button:disabled{opacity:.6}
    #replyCloud header button{font-size:13px;min-height:34px}
    #replyCloud [role=status]:not(:empty){color:#ffde81;margin-top:12px}
    #replyCloud .compare{background:#162b4f;padding:10px 12px;border-radius:10px}
    #replyCloud footer button{margin-top:16px;width:100%;background:transparent}
    #replyCloud .email{color:#d4e1fa;font-size:13px}
    #replyCloud section>button:only-of-type{background:#ffde81;color:#1d2a50;font-weight:700}
  `);
  document.head.append(style);
  const report=t=>{note.textContent=t;};
  function status(t) {
    HINT=t;
    document.querySelector('#hint').textContent=t;
  }
  function line(t,cls='') {const p=element('p',t);p.className=cls;body.append(p);}
  function action(text,fn,primary=false,parent=body) {
    const b=element('button',text);
    if(primary)b.className='primary';
    parent.append(b);
    b.onclick=async()=>{
      if(working)return;
      working=true;b.disabled=true;report('');
      try{await fn();}catch(e){report(e.message||'連線失敗，進度仍在本機。');}
      finally{working=false;b.disabled=false;}
    };
  }
  let client,login,connected,working=false,paused=false,running=false,timer,conflict=false;
  let lastCheck=0,baseline=null,staleTab=false,reloading=false;
  const offline='已存在這台裝置，連上網路後會再試。';
  const mismatch='兩邊進度不同，請到「遊戲存檔」選一份繼續玩。';
  const days=s=>JSON.parse(s['vb-visit-dates']);
  const pristine=s=>days(s).length===1 &&
    !JSON.parse(s['vb-notes']||'[]').length &&
    !s['vb-boat-cabin-v1'] && !s['vb-cat-cape-year'] &&
    ['vb-items-seen','vb-items-touched','vb-item-layout'].every(k=>!Object.keys(JSON.parse(s[k]||'{}')).length);
  // A visit is recorded before login. Track gameplay separately so a new day
  // alone doesn't look like two independently edited saves.
  async function stamp(s) {
    const values=VB_SAVE_KEYS.filter(k=>k!=='vb-visit-dates').map(k=>s[k]);
    const bytes=new TextEncoder().encode(JSON.stringify(values));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
  }
  async function request(api,uid,storage,expected) {
    const args={player:uid};
    if(storage){args.expected=expected;args.payload=validate(storage);}
    const {data,error}=await api.rpc('player_progress',args);
    if(error) throw Error('暫時連不上雲端，進度還在這台裝置。');
    return data;
  }
  function stillHere(link) {
    const now=getLink();
    return !staleTab && now?.uid===link?.uid && now?.revision===link?.revision && now?.disabled===link?.disabled;
  }
  function bind(uid,row,s,hash) {
    const link={uid,revision:row.revision,updated:row.updated,stamp:hash,days:days(s)};
    const encoded=JSON.stringify(link);
    if(vbStore.getItem(linkKey)!==encoded)vbStore.setItem(linkKey,encoded);
    baseline=s;conflict=false;lastCheck=Date.now();
    entry.textContent='遊戲存檔';
    status('已同步至雲端');
  }
  function remember(s) {
    const copy=JSON.stringify(envelope(s));
    vbStore.setItem(backupKey,copy);
    if(vbStore.getItem(backupKey)!==copy) throw Error('無法備份，未變更進度。');
  }
  function block() {
    conflict=true;status(mismatch);
    entry.textContent='遊戲存檔・選擇進度';
  }
  function schedule(delay=1500) {
    clearTimeout(timer);
    timer=setTimeout(flush,delay);
  }
  function checkCurrent(link,s) {
    if(!stillHere(link)||!equal(s,snapshot()))throw Error('進度剛有變動，請再試一次。');
  }
  async function loadRemote(uid,link,local,remote,automatic) {
    const saved=remote.storage;
    const hash=await stamp(saved);
    checkCurrent(link,local);
    // Never reload over an unfinished note or letter.
    if([...document.querySelectorAll('textarea')].some(el=>el.getClientRects().length && el.value.trim())){
      status('請先寫完手上的文字，再開啟遊戲存檔。');
      throw Error('請先寫完手上的文字，再開啟遊戲存檔。');
    }
    const next={...saved};
    if(automatic)next['vb-visit-dates']=JSON.stringify([...new Set([...days(saved),...days(local)])].sort());
    validate(next);
    remember(local);
    reloading=true;
    try {
      bind(uid,remote,saved,hash);
      restoreGameSave(next);
    } catch(e) {
      reloading=false;baseline=null;
      if(link)vbStore.setItem(linkKey,JSON.stringify(link));else vbStore.removeItem(linkKey);
      throw e;
    }
  }
  // The same decision applies on login, on a fresh page and after reconnecting.
  async function syncProgress(api,uid,interactive=false) {
    const link=getLink();
    if(link?.uid!==uid || link.disabled || staleTab || reloading)return;
    const remote=await request(api,uid);
    if(!stillHere(link))throw Error('其他分頁已更新，請重新整理。');
    if((!interactive&&paused)||reloading)return;
    const local=validate(snapshot());
    const hash=await stamp(local);
    checkCurrent(link,local);
    if(!interactive&&paused)return;
    if(remote) {
      const other=validate(remote.storage);
      if(equal(local,other)) {bind(uid,remote,local,hash);return;}
      if(remote.revision!==link.revision) {
        const clean=link.stamp===hash && link.days?.every(d=>days(local).includes(d));
        if(clean || (!link.revision && pristine(local))) {
          await loadRemote(uid,link,local,remote,true);
          return;
        }
        block();return {local,remote,link};
      }
      if(VB_SAVE_KEYS.some(k=>local[k]===null && other[k]!==null) ||
          days(other).some(d=>!days(local).includes(d))) {
        block();return {local,remote,link};
      }
    } else {
      if(link.revision)throw Error('找不到之前的雲端存檔，已保留這台裝置的進度。');
      remember(local);
    }
    const row=await request(api,uid,local,remote?.revision??null);
    if(!stillHere(link))throw Error('其他分頁已更新，請重新整理。');
    if(row.conflict) {lastCheck=0;schedule(250);throw Error('另一台裝置剛存檔，請再試一次。');}
    bind(uid,row,local,hash);
    if(!equal(local,snapshot())){status('正在存檔…');schedule();}
  }
  async function flush() {
    if(paused||running||working||conflict||staleTab||reloading)return;
    running=true;
    try {
      const link=getLink();
      if(!link||link.disabled)return;
      if(baseline && equal(snapshot(),baseline) && Date.now()-lastCheck<90000){status('已同步至雲端');return;}
      if(!navigator.onLine){status(offline);return;}
      const api=await client();
      const session=(await api.auth.getSession()).data.session;
      if(session?.user.id!==link.uid){status('請用原信箱重新登入，進度還在這台裝置。');return;}
      if(!paused && stillHere(link))await syncProgress(api,link.uid);
    } catch(e) {status(navigator.onLine && e.message?.startsWith('請先寫完')?e.message:offline);}
    finally{running=false;}
  }
  function showLogout(api) {
    footer.replaceChildren();
    action('登出目前帳號',async()=>{
      if(!confirm('確定要在這個瀏覽器登出目前帳號嗎？遊戲進度會保留。'))return;
      const {error}=await api.auth.signOut({scope:'local'});
      if(error)throw Error('登出失敗，請確認網路連線後再試。');
      reloading=true;
      status('已登出，進度保留在這個瀏覽器。');
      location.reload();
    },false,footer);
  }
  async function compare(api) {
    const {data,error}=await api.auth.getUser();
    if(error||!data.user?.email)throw Error('請重新驗證信箱。');
    const {id:uid,email}=data.user;
    const link=getLink();
    if(staleTab)throw Error('另一分頁已更新存檔，請重新整理。');
    if(!dialog.open)return;
    body.replaceChildren();report('');
    line('目前帳號 ・ '+email,'email');
    if(link && link.uid!==uid) {
      line('這台裝置有其他帳號的進度。請登出後用原信箱登入。');
      return;
    }
    if(link?.disabled) {
      line('目前只存在這個瀏覽器。要恢復自動存檔，請登出後再用同一個信箱登入。');
      return;
    }
    if(!link)vbStore.setItem(linkKey,JSON.stringify({uid}));
    report('正在同步進度…');
    const choice=await syncProgress(api,uid,true);
    if(!dialog.open||reloading)return;
    if(staleTab)throw Error('另一分頁已更新存檔，請重新整理。');
    report('');
    if(!choice) {
      line('已開啟自動存檔。要換裝置的話，用同一個信箱登入就可以繼續玩。');
      line(summary(snapshot()),'compare');
      return;
    }
    const {local,remote,link:active}=choice;
    line('兩邊的進度不一樣。想用哪一份繼續玩？');
    const last=active.updated?'　上次同步 '+new Date(active.updated).toLocaleString('zh-TW'):'';
    line('這台裝置'+last+'\n'+summary(local),'compare');
    line('雲端　'+new Date(remote.updated).toLocaleString('zh-TW')+'\n'+summary(remote.storage),'compare');
    action('用雲端進度繼續玩',async()=>{
      if(!confirm('會先備份這台裝置的進度，再載入雲端進度。確定繼續？'))return;
      const current=await request(api,uid);
      if(current?.revision!==remote.revision)return compare(api);
      await loadRemote(uid,active,local,current,false);
    },true);
    action('用這台裝置的進度取代雲端',async()=>{
      if(!confirm('會先備份雲端進度，再換成這台裝置的進度。確定繼續？'))return;
      const hash=await stamp(local);
      checkCurrent(active,local);
      remember(remote.storage);
      const row=await request(api,uid,local,remote.revision);
      if(row.conflict)return compare(api);
      if(stillHere(active))bind(uid,row,local,hash);
      await compare(api);
    });
  }
  async function open() {
    if(dialog.open)return;
    footer.replaceChildren();
    paused=true;dialog.showModal();dialog.scrollTop=0;body.replaceChildren();report('正在確認存檔…');
    try {
      while(running)await new Promise(resolve=>setTimeout(resolve,80));
      if(!dialog.open)return;
      report('');
      await login(body,false,async api=>{
        if(!dialog.open)return;
        connected(api);
        try {await compare(api);}
        finally {if(dialog.open&&!reloading)showLogout(api);}
      },report);
    } catch(e) {
      report(e.message||offline);
      action('重新連線',()=>{dialog.close();return open();});
    }
  }
  dialog.addEventListener('close',()=>{paused=false;report('');schedule();});
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  entry.onclick=open;
  window.VBCloud={
    open,
    init(getClient,authenticate,onSession) {
      client=getClient;login=authenticate;connected=onSession;
      try{if(getLink()&&!getLink().disabled){status('正在確認雲端進度…');schedule(100);}}catch{}
    },
    signedIn(uid) {
      // A verified login can finish syncing even if the player closes the
      // panel immediately. Only a new login can resume a legacy opt-out.
      if(staleTab)return;
      const link=getLink();
      if(!link)vbStore.setItem(linkKey,JSON.stringify({uid}));
      else if(link.uid===uid && link.disabled)vbStore.setItem(linkKey,JSON.stringify({...link,disabled:false}));
      schedule();
    },
    offer(){const link=getLink();if(!link?.revision&&!link?.disabled)void open();}
  };
  addEventListener('vb-progress',()=>{
    if(!paused&&!conflict&&!staleTab) {
      try {if(getLink()&&!getLink().disabled)status('本機已儲存，等待雲端同步');} catch {}
      schedule();
    }
  });
  addEventListener('online',()=>schedule(100));
  addEventListener('storage',e=>{
    if(e.key===linkKey||VB_SAVE_KEYS.includes(e.key)){
      staleTab=true;status('其他分頁已變更進度，請重新整理');
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();else {lastCheck=0;schedule(250);}});
  setInterval(()=>{if(!document.hidden)void flush();},20000);
})();
