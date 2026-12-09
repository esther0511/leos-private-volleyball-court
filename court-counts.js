// One page visit is one opportunity per object. Only fixed names and counter flags leave the page.
(() => {
  if (VB_IS_DEV || window.top !== window || location.hostname !== 'esther0511.github.io' ||
      !/^\/leos-private-volleyball-court\/(index\.html)?$/.test(location.pathname)) return;
  const exclusionKey = 'leos-private-volleyball-court:exclude-stats';
  const excludeThisVisit = new URLSearchParams(location.search).get('stats') === 'off';
  function excluded() {
    try { return excludeThisVisit || localStorage.getItem(exclusionKey) === '1'; }
    catch { return true; }
  }
  if (excludeThisVisit) {
    try { localStorage.setItem(exclusionKey, '1'); } catch {}
  }
  if (excluded()) return;

  const url = 'https://vqpamwewkyukqzhputbt.supabase.co/rest/v1/rpc/count_court_interaction_v2';
  const key = 'sb_publishable_vKJrBaByLL0RVS7zgCdJYQ_uZ89G_28';
  const flags = new Map(), pending = new Map(), watchers = [];
  const allowed = new Set('ball net tree court bottle cart chair machine picnic champagne glass cat basket sailboat bag letter journal reef sea gull delivery'.split(' '));
  const point = new THREE.Vector3();
  function enqueue(item, bits, clicks) {
    if (!allowed.has(item)) return;
    const old = flags.get(item) || 0;
    const delta = bits & ~old;
    if (!delta && !clicks) return;
    flags.set(item, old | delta);
    const batch = pending.get(item) || {flags:0, clicks:0};
    batch.flags |= delta;
    batch.clicks += clicks;
    pending.set(item,batch);
  }
  function mark(item, bits) {
    enqueue(item,bits,0);
  }
  function touch(item) {
    enqueue(item, (flags.get(item) & 2) ? 7 : 3, 1);
  }
  function visible(node, position) {
    if (!node) return false;
    for (let p=node; p; p=p.parent) if (!p.visible) return false;
    if (position) point.copy(position).applyMatrix4(node.matrixWorld);
    else node.getWorldPosition(point);
    point.project(cam);
    if (Math.abs(point.x)>=1 || Math.abs(point.y)>=1 || Math.abs(point.z)>=1) return false;
    const rect=cv.getBoundingClientRect();
    return document.elementFromPoint(rect.left+(point.x+1)*rect.width/2,rect.top+(1-point.y)*rect.height/2)===cv;
  }
  const batches = new Map();
  function flush() {
    // Another tab can opt this browser out while this one has unsent counts.
    if (excluded()) {
      pending.clear();
      batches.clear();
      return;
    }
    for (const [item,counts] of pending) {
      if (batches.has(item)) continue;
      batches.set(item,{receipt:crypto.randomUUID(),item,...counts});
      pending.delete(item);
    }
    for (const [item,batch] of batches) send(item,batch);
  }
  const inFlight = new Set();
  async function send(item,batch) {
    if (inFlight.has(item)) return;
    inFlight.add(item);
    try {
      const result = await fetch(url,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
        body:JSON.stringify(batch),credentials:'omit',referrerPolicy:'no-referrer',keepalive:true});
      if (result.ok) batches.delete(item);
    } catch {} finally { inFlight.delete(item); }
    if (!batches.has(item) && pending.has(item)) flush();
  }
  window.courtCounts = {touch, mark, visible, watch(item, getNode) {watchers.push([item,getNode]);}};
  setInterval(() => {
    if (document.hidden) return;
    for (const [item,getNode] of watchers) {
      if (!(flags.get(item)&1) && visible(getNode())) mark(item,1);
    }
  },1000);
  setInterval(flush,8000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) flush();});
  window.addEventListener('pagehide',flush);
  for(const [id,get] of [['ball',()=>ball],['tree',()=>trees.find(t=>visible(t.g.children[1]))?.g.children[1]],['net',()=>net],['court',()=>court]]) window.courtCounts.watch(id,get);
})();
