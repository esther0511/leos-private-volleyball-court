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
  dialog.setAttribute('aria-label','Mr. Reply 雲端存檔');
  const header=element('header','Mr. Reply ・ 雲端存檔');
  const body=element('section',''),note=element('p','');
  note.setAttribute('role','status');
  const close=element('button','關閉');
  close.onclick=()=>dialog.close();
  header.append(close);
  dialog.append(header,body,note);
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
    #card .foot{flex-wrap:wrap}
  `);
  document.head.append(style);
  const entry=element('button','Mr. Reply 雲端存檔');
  entry.className='btn';entry.type='button';
  document.querySelector('#dl').before(entry);
  const report=t=>{note.textContent=t;};
  function status(t) {
    HINT=t;
    document.querySelector('#hint').textContent=t;
  }
  function line(t,cls='') {const p=element('p',t);p.className=cls;body.append(p);}
  function action(text,fn,primary=false) {
    const b=element('button',text);
    if(primary)b.className='primary';
    body.append(b);
    b.onclick=async()=>{
      if(working)return;
      working=true;b.disabled=true;report('');
      try{await fn();}catch(e){report(e.message||'連線失敗，進度仍在本機。');}
      finally{working=false;b.disabled=false;}
    };
  }
  let client,login,connected,working=false,paused=false,running=false,timer,conflict=false;
  let lastCheck=0,baseline=null,staleTab=false;
  const offline='已保留本機進度，連線後會再試';
  const mismatch='兩邊進度不同，請開啟 Mr. Reply 雲端存檔選擇';
  async function request(api,uid,storage,expected) {
    const args={player:uid};
    if(storage){args.expected=expected;args.payload=validate(storage);}
    const {data,error}=await api.rpc('player_progress',args);
    if(error) throw Error('無法同步，請檢查網路與登入狀態。本機進度已保留。');
    return data;
  }
  function bind(uid,row,s) {
    const link={uid,revision:row.revision,updated:row.updated};
    vbStore.setItem(linkKey,JSON.stringify(link));
    baseline=s;conflict=false;lastCheck=Date.now();
    entry.textContent='Mr. Reply 雲端存檔';
    status('已同步至 Mr. Reply 雲端');
  }
  function remember(s) {
    const copy=JSON.stringify(envelope(s));
    vbStore.setItem(backupKey,copy);
    if(vbStore.getItem(backupKey)!==copy) throw Error('無法備份，未變更進度。');
  }
  function block() {
    conflict=true;status(mismatch);
    entry.textContent='Mr. Reply ・ 選擇進度';
  }
  function schedule(delay=1500) {
    clearTimeout(timer);
    timer=setTimeout(flush,delay);
  }
  async function flush() {
    if(paused||running||working||conflict||staleTab)return;
    running=true;
    try {
      const link=getLink();
      if(!link)return;
      const local=validate(snapshot());
      if(baseline && equal(local,baseline) && Date.now()-lastCheck<90000){status('已同步至 Mr. Reply 雲端');return;}
      if(!navigator.onLine){status(offline);return;}
      const api=await client();
      const session=(await api.auth.getSession()).data.session;
      if(session?.user.id!==link.uid){status('請用原信箱重新驗證，進度留在本機');return;}
      if(!baseline||equal(local,baseline)) {
        const remote=await request(api,link.uid);
        if(paused||staleTab)return;
        if(!remote)return block();
        const other=validate(remote.storage);
        if(equal(local,other)) {bind(link.uid,remote,local);return;}
        if(remote.revision!==link.revision || VB_SAVE_KEYS.some(k=>local[k]===null && other[k]!==null))return block();
        baseline=other;
      }
      // Never let a cleared or partially reset browser replace a richer save silently.
      if(VB_SAVE_KEYS.some(k=>local[k]===null && baseline[k]!==null) ||
          JSON.parse(local['vb-visit-dates']).length < JSON.parse(baseline['vb-visit-dates']).length) return block();
      if(paused||staleTab||getLink()?.revision!==link.revision)return;
      const row=await request(api,link.uid,local,link.revision);
      if(row.conflict)return block();
      if(!staleTab && getLink()?.uid===link.uid)bind(link.uid,row,local);
    } catch {status(offline);}
    finally{running=false;}
  }
  function backupButton() {
    if(vbStore.getItem(backupKey))action('下載上次切換前的備份',()=>{
      saveJsonFile(JSON.parse(vbStore.getItem(backupKey)),'排球場切換前備份.json');
    });
  }
  async function compare(api) {
    const {data,error}=await api.auth.getUser();
    if(error||!data.user?.email)throw Error('請重新驗證信箱。');
    const {id:uid,email}=data.user;
    const link=getLink();
    if(staleTab)throw Error('另一分頁已更新存檔，請重新整理。');
    const remote=await request(api,uid);
    if(!dialog.open)return;
    const local=validate(snapshot());
    if(remote) validate(remote.storage);
    body.replaceChildren();report('');
    line(email);
    const same=link?.uid===uid;
    const linked=same && remote && link.revision===remote.revision;
    const matches=remote && equal(local,remote.storage);
    if(link && !same) {
      line('這台裝置已綁定其他帳號。請先用原信箱登入，未變更任何存檔。');
    } else {
      line('這台裝置\n'+summary(local),'compare');
      if(remote)line('雲端　'+new Date(remote.updated).toLocaleString('zh-TW')+'\n'+summary(remote.storage),'compare');
      if(linked && matches) {
        bind(uid,remote,local);
        line('自動存檔已開啟。離線時會先保存在這台裝置。');
      } else {
        if(!link)line('開啟後會自動同步遊戲進度、心情板、日誌、背包與設定。只想收信也可以保留本機存檔。');
        if(remote && !matches) {
          line('兩份進度會分開保留，切換前會先備份。請選擇要繼續的進度。');
          action('取回雲端進度並開啟同步',async()=>{
            if(!confirm('將備份本機進度，再以雲端進度重新載入遊戲。確定繼續？'))return;
            const current=await request(api,uid);
            if(current?.revision!==remote.revision||staleTab) return compare(api);
            remember(validate(snapshot()));
            try {
              bind(uid,current,current.storage);
              restoreGameSave(current.storage);
            } catch(e) {
              if(link)vbStore.setItem(linkKey,JSON.stringify(link));else vbStore.removeItem(linkKey);
              baseline=null;throw e;
            }
          },true);
        }
        action(!remote?'備份本機並開啟自動存檔':matches?'開啟自動存檔':'使用本機進度更新雲端',async()=>{
          const now=validate(snapshot());
          if(staleTab||!equal(local,now))return compare(api);
          if(remote&&!matches&&!confirm('要用這台裝置的進度取代雲端紀錄嗎？會先在本機備份原本的雲端進度。'))return;
          remember(remote?.storage||now);
          const row=matches?remote:await request(api,uid,now,remote?.revision||null);
          if(row.conflict){block();return compare(api);}
          bind(uid,row,now);
          await compare(api);
        },!remote||matches);
        if(!link)action('暫時只用本機存檔',()=>dialog.close());
      }
    }
    if(!link||same)backupButton();
    if(same)action('停止這台裝置的自動同步',()=>{
      if(!confirm('本機和雲端紀錄都會保留。確定停止同步？'))return;
      vbStore.removeItem(linkKey);baseline=null;conflict=false;
      entry.textContent='Mr. Reply 雲端存檔';
      status('自動同步已停止，進度保存在本機');dialog.close();
    });
    action('登出 Mr. Reply',async()=>{
      if(!confirm('登出後停止同步，本機遊戲紀錄仍會保留在此瀏覽器。'))return;
      const {error}=await api.auth.signOut({scope:'local'});
      if(error)throw error;
      location.reload();
    });
  }
  async function open() {
    if(dialog.open)return;
    paused=true;dialog.showModal();body.replaceChildren();report('正在確認存檔…');
    try {
      while(running)await new Promise(resolve=>setTimeout(resolve,80));
      if(!dialog.open)return;
      report('');
      await login(body,false,async api=>{connected(api);await compare(api);},report);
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
      try{if(getLink()){status('正在確認雲端進度…');schedule(100);}}catch{}
    },
    offer(){if(!getLink())void open();}
  };
  addEventListener('vb-progress',()=>{
    if(!paused&&!conflict&&!staleTab) {
      try {if(getLink())status('本機已儲存，等待雲端同步');} catch {}
      schedule();
    }
  });
  addEventListener('online',()=>schedule(100));
  addEventListener('storage',e=>{
    if(e.key===linkKey||VB_SAVE_KEYS.includes(e.key)){
      staleTab=true;status('其他分頁已變更進度，請重新整理');
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();else schedule(250);});
  setInterval(()=>{if(!document.hidden)void flush();},20000);
})();
