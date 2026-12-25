// Shared by the island and the developer sidebar. Preview mail never calls Supabase.
(() => {
  'use strict';
  const config = { url:'https://vqpamwewkyukqzhputbt.supabase.co', publishableKey:'sb_publishable_vKJrBaByLL0RVS7zgCdJYQ_uZ89G_28', firstDay:'2026-12-25' };
  const element = (tag, text='') => Object.assign(document.createElement(tag), {textContent:text});
  const key = 'vb-gull-simulation-v1';
  const readMock = () => JSON.parse(vbStore.getItem(key) || '[]');
  function saveMock(rows) { vbStore.setItem(key, JSON.stringify(rows)); return rows; }
  let clientPromise;
  async function client(admin=false) {
    if (!config.url || !config.publishableKey) throw Error('Mr. Reply 的雲端收信匣尚未設定。');
    if (!clientPromise) clientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm')
      .then(({createClient})=>createClient(config.url,config.publishableKey,{auth:{
        storageKey:admin?'vb-gull-creator-auth':'vb-gull-player-auth',detectSessionInUrl:false
      }})).catch(err=>{clientPromise=null;throw err;});
    return clientPromise;
  }
  async function rpc(api,name,args) {
    const {data,error}=await api.rpc(name,args);
    if(error) throw Error(error.message);
    return data;
  }
  function button(parent,label,action,report) {
    const b=element('button',label); b.type='button'; parent.append(b);
    b.onclick=async()=>{b.disabled=true;try{await action();}catch(err){report(err.message);}finally{b.disabled=false;}};
    return b;
  }
  async function authenticate(parent,admin,ready,report) {
    const api=await client(admin);
    if ((await api.auth.getSession()).data.session) return ready(api);
    parent.replaceChildren(element('p',admin?'以創作者信箱登入':'登入後，進度和心情會自動存到雲端。換裝置用同一個信箱，就能接著玩。'));
    const input=element('input'); input.type='email';input.placeholder='電子信箱';input.autocomplete='email'; parent.append(input);
    button(parent,'寄送驗證碼',async()=>{
      const email=input.value.trim();
      const {error}=await api.auth.signInWithOtp({email,options:{shouldCreateUser:!admin}});
      if(error) throw error;
      parent.replaceChildren(element('p','請輸入信箱收到的驗證碼。'));
      const code=element('input');code.placeholder='驗證碼';code.autocomplete='one-time-code';parent.append(code);
      button(parent,'登入',async()=>{
        const result=await api.auth.verifyOtp({email,token:code.value.trim(),type:'email'});
        if(result.error) throw result.error;
        if(!admin)window.VBCloud?.signedIn(result.data.user.id);
        await ready(api);
      },report);
    },report);
  }

  if(document.getElementById('gullTools')) {
    const root=document.getElementById('gullToolsBody'), mode=document.getElementById('gullMode');
    const game=()=>document.getElementById('preview').contentWindow;
    const msg=element('p');msg.setAttribute('role','status');
    const report=t=>{msg.textContent=t;};
    const list=element('div'), actions=element('div');
    let api=null,version=0,showArchived=false;
    async function manage(op='list',id=null,val='') {
      if(mode.value==='mock') return game().VBGull.dev.manage(op,id,val);
      return rpc(api,'gull_manage',{op,letter:id,val});
    }
    async function refresh() {
      const v=version,rows=await manage();
      if(v!==version)return;
      list.replaceChildren();
      list.append(element('p',mode.value==='mock'?'Mr. Reply：'+game().VBGull.status(): '信件依寄送時間排列'));
      button(list,showArchived?'查看收信匣':'查看封存',()=>{showArchived=!showArchived;return refresh();},report);
      const visible=rows.filter(r=>!r.deleted && !!r.archived===showArchived);
      if(!visible.length)list.append(element('p','目前沒有信件。'));
      for(const row of visible) {
        const card=element('details'), title=element('summary',(row.is_read?'已讀':'未讀')+' · '+new Date(row.sent_at).toLocaleString()+(row.favorite?' ★':''));
        card.append(title,element('p',row.body),element('p',row.progress+' · '+({waiting:'等待創作者處理',returning:'正在返航',arrived:'攜帶回信抵達',done:row.claimed?'回信已領取':'空手抵達'})[row.phase]));
        list.append(card);
        const change=async(op,val)=>{await manage(op,row.id,val);await refresh();};
        for(const [label,op,val] of [[row.is_read?'標為未讀':'標為已讀','read',String(!row.is_read)],[row.favorite?'取消收藏':'收藏','favorite',String(!row.favorite)],[row.archived?'移回收信匣':'封存','archive',String(!row.archived)]])
          button(card,label,()=>change(op,val),report);
        const sel=element('select');for(const t of ['尚未處理','處理中','已處理'])sel.append(new Option(t,t));sel.value=row.progress;card.append(sel);
        button(card,'儲存處理狀態',()=>change('progress',sel.value),report);
        if(row.phase==='waiting'){
          button(card,'空手返航',()=>change('return',''),report);
          const reply=element('textarea');reply.maxLength=4000;reply.placeholder='寫給玩家的回信';card.append(reply);
          button(card,'攜帶回信返航',()=>{if(!reply.value.trim())throw Error('請先寫回信。');return change('return',reply.value.trim());},report);
        }
        if(row.phase==='done')button(card,'刪除信件',()=>{if(confirm('刪除這封信的內容？'))return change('delete','');},report);
      }
    }
    async function setup(){
      version++;api=null;root.replaceChildren(actions,list,msg);actions.replaceChildren();list.replaceChildren();report('');
      if(mode.value==='mock'){
        for(const [name,cmd] of [['召喚 Mr. Reply／測試降落','summon'],['召喚 Mr. Reply 到船尾','boat'],['測試紙條交付','paper'],['測試領取回信','interact'],['模擬下一次傳送失敗','fail'],['重新載入測試球場','reload']])
          button(actions,name,async()=>{if(cmd==='reload'){document.getElementById('preview').contentWindow.location.reload();return;}
            if(cmd==='summon'||cmd==='boat')document.getElementById('visitDay').value='31';
            await game().VBGull.dev.test(cmd);await refresh();},report);
      } else {
        const v=version;
        await authenticate(actions,true,async c=>{
          if(v!==version)return;api=c;actions.replaceChildren();
          button(actions,'登出',async()=>{await api.auth.signOut();await setup();},report);
          button(actions,'更新收信匣',refresh,report);await refresh();
        },report);return;
      }
      button(actions,'更新收信匣',refresh,report);
      if(game().VBGull)await refresh();
    }
    window.addEventListener('message',event=>{
      if(event.origin!==location.origin || event.source!==game() || event.data?.type!=='VB_GULL_PREVIEW')return;
      if(mode.value==='mock' && document.getElementById('gullTools').open && !list.querySelector('details[open]'))refresh().catch(e=>report(e.message));
    });
    mode.onchange=()=>setup().catch(e=>report(e.message));
    document.getElementById('preview').addEventListener('load',()=>{if(mode.value==='mock')setup().catch(e=>report(e.message));});
    setup().catch(e=>report(e.message));return;
  }

  const cabin=window.VBBoatCabin, shore=window.VBDriftBottles;
  if(!cabin || !shore)return;
  const mock=VB_IS_DEV;
  const settingsKey='vb-gull-mail-v1';
  let local=JSON.parse(vbStore.getItem(settingsKey)||'{}');
  function remember(patch) {
    const next={...local,...patch};vbStore.setItem(settingsKey,JSON.stringify(next));local=next;
  }
  const statusNames={absent:'尚未抵達島嶼',idle:'停留於島上',pickup:'正在接收紙條',out:'送信途中',waiting:'等待創作者處理',
    in:'正在返航',reply:'攜帶回信抵達',empty:'空手抵達'};
  let state='absent', elapsed=0, clock=0, failNext=false, rows=[],api=null,busy=false,returnId=null, forced=false;
  let lastSync=0, syncBusy=false, synced=mock, nextVisit=12;
  const active=()=>rows.find(r=>r.phase!=='done');

  function eligible(){
    const date=new Date();
    const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    return !!shore.gullPerch() && (mock ? forced || VB_DEV_STATE.visitDay>=31 : day>=config.firstDay);
  }
  function mockPlayer(op,paper,content,id){
    const items=readMock(),r=items.find(x=>x.id===id);
    if(op==='send'){
      if(failNext){failNext=false;throw Error('海風中斷了傳送，紙條仍在日誌裡，可以再試一次。');}
      if(!items.some(x=>x.paper_id===paper)){
        if(items.some(x=>x.phase!=='done'))throw Error('Mr. Reply 正在送信。');
        items.unshift({id:crypto.randomUUID(),paper_id:paper,body:content,sent_at:new Date().toISOString(),phase:'waiting',reply:'',progress:'尚未處理',claimed:false});
      }
    }
    if(op==='land' && r?.phase==='returning')r.phase=r.reply?'arrived':'done';
    if(op==='claim' && r?.phase==='arrived'){r.phase='done';r.claimed=true;}
    if(op!=='list')saveMock(items);
    return items.map(r=>({...r,carrying:!!r.reply}));
  }
  async function player(op='list',paper='',content='',id=null){
    return mock ? mockPlayer(op,paper,content,id) : rpc(api,'gull_player',{op,paper,content,letter:id});
  }
  function mockManage(op,id,val){
    const items=readMock(),r=items.find(x=>x.id===id);
    if(op==='list')return items;
    if(!r)throw Error('找不到信件。');
    if(op==='return'){
      if(r.phase!=='waiting')throw Error('已安排返航。');
      r.phase='returning';r.reply=val;
    } else if(op==='delete'){
      if(r.phase!=='done')throw Error('請先完成返航。');
      r.deleted=true;r.body='';
    } else if(op==='progress')r.progress=val;
    else {const field={read:'is_read',favorite:'favorite',archive:'archived'}[op];if(!field)throw Error('未知操作');r[field]=val==='true';}
    saveMock(items);void sync();return items;
  }

  // The beak socket can carry a story prop on a separate actor, without touching mail state.
  function makeBird(){
    const root=new T3.Group(), head=new T3.Group(), beak=new T3.Group(),wings=[],eyes=[];
    const ivory=0xf6f3e5,gray=0x89959e,ink=0x353b41,yellow=0xdca74c;
    function oval(parent,color,x,y,z,a,b,c){
      const mesh=new T3.Mesh(new T3.SphereGeometry(1,12,8),L(color));
      mesh.position.set(x,y,z);mesh.scale.set(a,b,c);parent.add(mesh);return mesh;
    }
    oval(root,ivory,0,.27,0,.28,.31,.59);
    oval(root,gray,0,.37,-.10,.265,.21,.47);
    oval(root,ivory,0,.26,-.53,.22,.065,.31);
    oval(root,ink,0,.27,-.65,.208,.065,.115);
    root.add(head);head.position.set(0,.57,.34);oval(head,ivory,0,0,0,.235,.235,.25);
    for(const sign of [-1,1]){
      eyes.push(oval(head,ink,sign*.202,.043,.09,.024,.031,.026));
      oval(root,yellow,sign*.12,.008,.04,.027,.13,.024);
      oval(root,yellow,sign*.12,-.105,.09,.065,.025,.105);
      const wing=new T3.Group();root.add(wing);wing.position.set(sign*.18,.39,-.02);
      const feather=oval(wing,gray,sign*.36,0,-.15,.49,.065,.20);feather.rotation.y=sign*.38;
      const tip=oval(wing,ink,sign*.75,0,-.33,.28,.04,.115);tip.rotation.y=sign*.50;
      wings.push(wing);
    }
    const jaw=new T3.Group();head.add(jaw);jaw.position.set(0,-.040,.19);
    oval(head,yellow,0,-.014,.29,.061,.033,.15);
    oval(head,ink,0,-.014,.398,.045,.027,.048);
    oval(head,0xb26149,0,-.017,.435,.030,.022,.033);
    oval(jaw,0xd09842,0,-.009,.115,.053,.023,.142);
    oval(jaw,ink,0,-.009,.211,.035,.017,.045);
    head.add(beak);beak.position.set(0,-.061,.423);
    return {root,head,beak,pose(t,flight,fold,dip,opening=0){
      jaw.rotation.x=opening;
      head.rotation.y=flight?0:.32*Math.sin(t*.74)*Math.sin(t*.23);
      const preen=flight || dip ? 0 : Math.max(0,1-Math.abs(t%38-32)/1.1);
      head.rotation.y+=preen*.95;
      head.rotation.x=dip+preen*.38;
      eyes.forEach(e=>e.scale.y=.031*(1-.92*Math.max(0,1-Math.abs(t%9.3-8)/.20)));
      wings.forEach((w,i)=>{const side=i?1:-1;w.rotation.y=side*1.05*fold;w.rotation.z=side*(flight?.44*Math.sin(t*8):-.18*fold);});
    }};
  }
  const bird=makeBird(),root=bird.root;sc.add(root);root.visible=false;
  const paperMat=L(0xf9e8ba),scroll=new T3.Mesh(new T3.CylinderGeometry(.045,.045,.31,10),paperMat);
  scroll.rotation.z=Math.PI/2;bird.beak.add(scroll);scroll.visible=false;
  // Bend an actual sheet into a spiral during handoff.
  const sheet=new T3.Mesh(new T3.PlaneGeometry(.34,.28,1,16),paperMat.clone());
  sheet.material.side=T3.DoubleSide;sheet.frustumCulled=false;root.add(sheet);sheet.visible=false;
  const coords=sheet.geometry.attributes.position, flat=coords.array.slice();
  function roll(p){
    for(let i=0;i<coords.count;i++){
      const u=(flat[3*i+1]+.14)/.28, angle=u*6.6*p, radius=.28/Math.max(.001,6.6*p);
      coords.setXYZ(i,flat[3*i],p>0?radius*(1-Math.cos(angle)):0,p>0?radius*Math.sin(angle):u*.28);
    }
    coords.needsUpdate=true;
  }
  function setState(next){
    if(state===next)return;
    if(onBoat && (next==='out'||next==='visiting-out')){
      departure=boatPoint.clone();onBoat=false;
    }
    if(next==='in' && returnId)onBoat=false;
    if(next==='in'||next==='absent')departure=null;
    state=next;elapsed=0;
    if(mock && window.parent!==window)window.parent.postMessage({type:'VB_GULL_PREVIEW'},location.origin);
    const i=hitList.indexOf(root);if(i>=0)hitList.splice(i,1);
    if(['idle','reply','empty'].includes(next))hitList.push(root);
    if(!['idle','reply','empty'].includes(next))panel.hidden=true;
  }
  function reconcile(){
    const r=active();
    if(!eligible() || !synced)return;
    if(r?.phase==='returning'){
      if(['pickup','out'].includes(state) || (state==='in' && returnId===r.id))return;
      returnId=r.id;
      if(local.landing===r.id){setState('in');elapsed=5;return;}
      remember({landing:r.id});setState('in');elapsed=0;
    }else if(r?.phase==='arrived'){setState('reply');}
    else if(r?.phase==='waiting'){if(!['pickup','out'].includes(state))setState('waiting');}
    else if(['waiting','reply'].includes(state) || (state==='absent' && rows[0]?.phase==='done'))setState('empty');
  }
  async function sync(){
    if(syncBusy||busy||(!mock&&!api))return;
    syncBusy=true;
    try{
      rows=await player();synced=true;
      // A previously claimed reply can restore the local collection on a new device.
      for(const r of rows)if(r.claimed && r.reply)cabin.keepCourierReply('gull-'+r.id,r.reply);
      reconcile();
    }
    catch{ /* Keep the last confirmed state. */ }
    finally{syncBusy=false;}
  }

  const panel=element('section');
  panel.id='vbGullPanel';panel.hidden=true;panel.setAttribute('aria-labelledby','vbGullTitle');
  const header=element('header'),title=element('strong','Mr. Reply');
  header.className='vb-boat-head';title.id='vbGullTitle';header.append(title);
  const content=element('div'),note=element('p');
  content.className='gull-actions';note.setAttribute('role','status');
  const report=t=>{note.textContent=t;};
  const close=button(header,'×',()=>{panel.hidden=true;},report);
  close.dataset.close='';close.setAttribute('aria-label','關閉 Mr. Reply 面板');
  panel.append(header,content,note);document.body.append(panel);
  // 固定停棲姿態的包圍範圍，眨眼、轉頭時面板不會晃動。
  const perchCorners = Array.from({length:8}, (_, i) => new T3.Vector3(
    i & 1 ? .55 : -.55, i & 2 ? .82 : -.13, i & 4 ? .83 : -.85
  ));
  function placePanel() {
    if (panel.hidden) return;
    root.updateWorldMatrix(true,false);
    cabin.placeBesideObject(panel,perchCorners,root.matrixWorld);
  }
  const renderItems = window.worldItemsRenderStep;
  window.worldItemsRenderStep = (...args) => {
    renderItems?.(...args);
    placePanel();
  };
  function open(){panel.hidden=false;content.replaceChildren();report('');placePanel();}
  function promptBird(){
    if(busy)return;window.courtCounts?.touch('gull');open();
    if(state==='reply'){
      const r=active();if(!r)return;
      button(content,'取下紙卷',()=>{
        content.replaceChildren(element('p',r.reply));
        button(content,'收藏回信',async()=>{
          if(busy||syncBusy)return;busy=true;
          try{
            if(!cabin.keepCourierReply('gull-'+r.id,r.reply))throw Error('背包未能儲存，Mr. Reply 會保留回信。');
            rows=await player('claim','','',r.id);reconcile();panel.hidden=true;
          }finally{busy=false;}
        },report);
      },report);
    }else button(content,'交付紙條',choosePaper,report);
    if (!mock && window.VBCloud) button(content,'遊戲存檔',()=>window.VBCloud.open(),report);
  }
  root.userData.act=promptBird;
  const hit=new T3.Mesh(new T3.SphereGeometry(.58,10,8),new T3.MeshBasicMaterial({visible:false}));
  hit.position.y=.3;hit.userData.act=promptBird;root.add(hit);
  async function choosePaper(){
    if(!mock&&!api)return authenticate(content,false,async c=>{api=c;await sync();window.VBCloud?.offer();if(!synced)throw Error('無法連線，請稍後重試。');if(!active())return choosePaper();panel.hidden=true;},report);
    await sync();
    if(active()){panel.hidden=true;return;}
    content.replaceChildren(element('p','找一張紙，寫上你的願望或想法，交給Mr. Reply，或許他能帶回令你滿意的回覆'));
    const sheets=cabin.courierSheets().filter(s=>!rows.some(r=>r.paper_id===s.id));
    if(sheets.length) window.courtCounts?.mark('delivery',1);
    for(const s of sheets)button(content,s.text.slice(0,36),()=>{
      content.replaceChildren(element('p',s.text),element('p','確認後，這一張紙條會傳送給遊戲創作者。'));
      button(content,'確認交付',()=>send(s),report);button(content,'重選',choosePaper,report);
    },report);
  }
  async function send(s){
    if(busy || syncBusy)throw Error('正在確認 Mr. Reply 狀態，請稍候。');
    if(!['idle','empty'].includes(state)||!cabin.courierSheets().some(p=>p.id===s.id && p.text===s.text))throw Error('紙張已變更，請重新選取。');
    busy=true;
    try{
      // Persist the exact outgoing copy before the request, including on an ambiguous timeout.
      const copies={...local.copies,[s.id]:s.text};remember({copies});
      rows=await player('send',s.id,s.text);
      const ack=active();if(!ack || ack.paper_id!==s.id || ack.phase!=='waiting'){reconcile();throw Error('請重新確認信件狀態。');}
      window.courtCounts?.touch('delivery');
      setState('pickup');
    }finally{busy=false;}
  }
  const clamp=v=>Math.max(0,Math.min(1,v));
  async function landed(){
    if(busy||syncBusy||clock<landRetryAt)return;const id=returnId;
    if(!id){setState('idle');return;}
    busy=true;
    try{rows=await player('land','','',id);returnId=null;setState(active()?.phase==='arrived'?'reply':'empty');}
    catch{landRetryAt=clock+4;}
    finally{busy=false;}
  }
  let sessionChecked=false, landRetryAt=0;
  function flightPath(actor,perch,distance,departing){
    actor.position.set(perch.x-135*distance,perch.y+.12+24*distance+Math.sin(distance*Math.PI)*3,perch.z+12*distance);
    actor.rotation.y=Math.PI/2-(departing?Math.PI*clamp(distance*25):0);
  }
  const boatPoint=new T3.Vector3(), boatOrientation=new T3.Quaternion();
  let onBoat=false,departure=null,wasSailing=false;
  function availableBoat(){
    const b=window.VBBoatAccess?.getObject();
    return b?.unlocked && !b.pending && !b.arrival && !b.stored && b.root.visible ? b : null;
  }
  function step(dt){
    clock+=dt;elapsed+=dt;
    const rock=shore.gullPerch();
    if(!eligible()){
      root.visible=false;panel.hidden=true;
      const index=hitList.indexOf(root);if(index>=0)hitList.splice(index,1);
      return;
    }
    if(['idle','reply','empty'].includes(state) && !hitList.includes(root))hitList.push(root);
    if(!mock && !sessionChecked && config.url){
      sessionChecked=true;client().then(async c=>{if((await c.auth.getSession()).data.session){api=c;await sync();}else synced=true;}).catch(()=>{sessionChecked=false;});
    }
    if(clock-lastSync>(active() || !synced || mock ? 4 : 60)){lastSync=clock;void sync();}
    if(state==='absent' && elapsed>nextVisit && (mock||synced||!config.url)){returnId=null;onBoat=!!availableBoat() && Math.random()<.28;setState('in');}
    const sailing=window.VBBoatAccess.isSailing(),boat=onBoat && availableBoat();
    if(boat){
      boat.art.updateWorldMatrix(true,false);
      // Aft cabin roof, clear of the backpack, letter and journal.
      boat.art.localToWorld(boatPoint.set(0,.9115,1.24));
      if(sailing && !wasSailing && state==='idle' && !busy && panel.hidden && Math.random()<.40)
        setState('visiting-out');
    }else if(onBoat){
      if(state==='pickup')setState('out');
      else setState('visiting-out');
    }
    wasSailing=sailing;
    const perch=onBoat?boatPoint:(departure||rock);
    const flying=['in','out','visiting-out'].includes(state), perched=['idle','reply','empty','pickup'].includes(state);
    root.visible=perched||flying;
    if(!root.visible)return;
    let distance=0;
    if(state==='in')distance=(1-clamp(elapsed/4.5))**2;
    if(state==='out'||state==='visiting-out')distance=clamp(elapsed/5.5)**1.5;
    flightPath(root,perch,distance,['out','visiting-out'].includes(state));
    if(boat && onBoat && distance===0){
      boat.art.getWorldQuaternion(boatOrientation);
      root.quaternion.copy(boatOrientation);
      root.rotateY(Math.PI);
    }
    const pickup=state==='pickup',progress=clamp((elapsed-.3)/1.1);
    sheet.visible=pickup && elapsed<1.65;
    if(sheet.visible){roll(progress);sheet.position.set(0,.14+.18*progress,1.1-.46*progress);}
    scroll.visible=state==='reply'||state==='out'||(pickup&&elapsed>=1.65)||(state==='in'&&active()?.carrying);
    // Open before contact, then close around the roll while it stays on the upper bill.
    const grip=.16, peak=.56;
    let opening=scroll.visible?grip:0;
    if(pickup){
      const ease=v=>(1-Math.cos(Math.PI*clamp(v)))/2;
      opening=peak*ease((elapsed-.85)/.55)-(peak-grip)*ease((elapsed-1.46)/.38);
    }else if(!flying && !scroll.visible){
      opening=.29*Math.sin(Math.PI*clamp((elapsed%14-2.5)/.85))**2;
    }
    bird.pose(clock,flying,1-clamp(distance*15),pickup?.63*Math.sin(Math.PI*clamp((elapsed-.7)/1.8)):0,opening);
    if(pickup && elapsed>2.6)setState('out');
    else if(state==='out' && elapsed>5.5)setState('waiting');
    else if(state==='in' && elapsed>=4.5)void landed();
    else if(state==='visiting-out' && elapsed>5.5){nextVisit=35+Math.random()*40;setState('absent');}
    else if(['idle','empty'].includes(state) && elapsed>95 && !(onBoat && sailing) && panel.hidden && !busy && !active()){
      // Short non-mail visits. Departures carrying mail never use this timer.
      setState('visiting-out');
    }
  }
  async function test(cmd){
    if(cmd==='fail'){failNext=true;return;}
    if(cmd==='interact'){if(!['idle','empty','reply'].includes(state))throw Error('Mr. Reply 尚未停穩。');promptBird();return;}
    if(cmd==='paper'){
      if(!['idle','empty','reply'].includes(state))throw Error('請先召喚 Mr. Reply，等牠停在岩石上。');
      if(state!=='reply' && !cabin.courierSheets().some(s=>!readMock().some(r=>r.paper_id===s.id)))cabin.createGullTestSheet();
      promptBird();return;
    }
    if(cmd==='summon'||cmd==='boat'){
      if(VB_DEV_STATE.visitDay!==31)window.setWorldPreviewDay(31);forced=true;remember({summoned:true});
      tgtP.set(-38,.7,11.75);ct.d=8;ct.ph=1.16;ct.th=.5;
      await sync();
      if(!active()){
        if(cmd==='boat'){
          const arriving=window.VBBoatAccess.getObject()?.arrival;
          if(arriving){arriving.t=arriving.d;window.worldItemsStep(0);}
        }
        const b=availableBoat();
        if(cmd==='boat' && !b)throw Error('請先將小帆船放回海上。');
        onBoat=cmd==='boat';returnId=null;departure=null;setState('in');elapsed=0;
        if(onBoat)tgtP.set(b.x,1,b.z);
      }
    }
  }
  if(!mock)window.VBCloud?.init(client,authenticate,c=>{api=c;sessionChecked=true;void sync();});
  if(mock && local.summoned)forced=true;
  window.courtCounts?.watch('gull', () => window.VBGull.hitTarget());
  window.VBGull={step,hitTarget:()=>root.visible && ['idle','empty','reply'].includes(state)?hit:null,status:()=>statusNames[state]||state,
    // Story authors own the actor, prop and collection callback; never mutate courier mail.
    createStoryBird(){const actor=makeBird();return {...actor,
      flight(perch,progress,departing=false){
        const p=clamp(progress),d=departing?p**1.5:(1-p)**2;
        flightPath(actor.root,perch,d,departing);actor.pose(p*5,d>.001,1-clamp(d*15),0);
      },
      carry(prop){actor.beak.clear();actor.beak.add(prop);},
      async collect(save){const prop=actor.beak.children[0];if(prop && await save(prop))actor.beak.remove(prop);}
    };},
    ...(mock?{dev:{test,manage:mockManage}}:{})};
  if(mock){rows=readMock();if(active()?.phase==='waiting')setState('waiting');}
})();
