// Calendar uses the island's local date; the sky follows the game's own clock.
(() => {
  'use strict';
  const snowRates = {snow:.23, heavy:.65, blizzard:1};
  const snowCeilings = {snow:.23, heavy:.69, blizzard:1};
  const version = {value:0};
  let mode='clear', manual=false, nextWeather=12, nightCheck=18;
  let snow=0, clouds=0, mist=0, gust=0, auroraTime=0, auroraLight=0;
  let holidayPreview='', previousHoliday=false;
  const mix=(a,b,dt,speed)=>a+(b-a)*(1-Math.exp(-dt*speed));
  const wrap=(n,span)=>((n%span)+span)%span;
  const winterSky=new T3.Color(), grayDay=new T3.Color(0xcdd4d7), grayNight=new T3.Color(0x20293e);
  const group=new T3.Group();
  sc.add(group);

  // Only explicitly selected surfaces receive snow. Use the world-space
  // upward normal so trunks, undersides and moving props retain their color.
  const treated=new Set();
  function coat(object, peak = 0) {
    object.traverse(child=>{
      if (!child.isMesh) return;
      for (const material of [].concat(child.material)) {
        if (treated.has(material) || (material.opacity===0 && !object.userData.snowSurface) ||
            !(material.isMeshLambertMaterial || material.isMeshBasicMaterial)) continue;
        treated.add(material);
        material.onBeforeCompile=shader=>{
          shader.uniforms.islandCover=version;
          shader.uniforms.peakBias={value:peak};
          shader.vertexShader='varying vec3 snowPos; varying float snowUp;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n snowPos=(modelMatrix*vec4(position,1.)).xyz; snowUp=inverseTransformDirection(normalMatrix*normal,viewMatrix).y;');
          shader.fragmentShader='varying vec3 snowPos; varying float snowUp; uniform float islandCover,peakBias;\n'+shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
            vec2 p=snowPos.xz;
            float drift=.48+.20*sin(p.x*.39+sin(p.y*.37))+.16*cos(p.y*.61+p.x*.17)+.10*sin(dot(p,vec2(.91,-.65)))+.045*cos(p.x*2.7+p.y*1.8);
            float slope=clamp(snowUp,0.,1.);
            float limit=drift+(1.-slope)*.48-peakBias*max(0.,snowPos.y);
            float islandSnowMask=smoothstep(limit-.012,limit+.012,islandCover)*smoothstep(.025,.06,islandCover)*smoothstep(.10,.35,slope);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.96,.985),islandSnowMask);`);
        };
        material.customProgramCacheKey=()=> 'island-snow-v1';
        material.needsUpdate=true;
      }
    });
  }
  coat(ground);court.children.slice(0,2).forEach(o=>coat(o));
  trees.forEach(tree=>coat(tree.g.children[1],.12));
  horizonHills.forEach(hill=>coat(hill,.65/(hill.position.y*2)));
  // A raised ridge keeps accumulated snow visible against the already white tape.
  const netRidge=new T3.Mesh(new T3.SphereGeometry(1,20,10),L(0xeaf4ff));
  netRidge.visible=false;
  tape.add(netRidge);
  netRidge.position.y=.045;
  let sea=null;
  sc.traverse(o=>{if(o.userData.snowSurface)coat(o);if(o.userData.seaSurface)sea=o;});
  const seaOpacity=sea?.material.opacity;

  function flakeTexture(crystal) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=64;
    const g=canvas.getContext('2d');
    g.translate(32,32);g.fillStyle='#fff';g.strokeStyle='#fff';g.lineCap='round';
    if(crystal){
      for(let i=0;i<6;i++){
        g.rotate(Math.PI/3);g.lineWidth=3;g.beginPath();g.moveTo(0,0);g.lineTo(0,-28);
        for(const y of [-9,-17]){g.moveTo(-6,y-6);g.lineTo(0,y);g.lineTo(6,y-6);}
        g.stroke();
      }
    }else{
      const halo=g.createRadialGradient(0,0,2,0,0,24);
      halo.addColorStop(0,'white');halo.addColorStop(.55,'rgba(255,255,255,.85)');halo.addColorStop(1,'rgba(255,255,255,0)');
      g.scale(.86,1);g.fillStyle=halo;g.fillRect(-30,-30,60,60);
    }
    return new T3.CanvasTexture(canvas);
  }
  const unit=matchMedia('(pointer:coarse)').matches?180:360;
  function flakes(n,crystal){
    const positions=new Float32Array(n*3),seeds=new Float32Array(n*3);
    for(let i=0;i<n;i++)seeds.set([rnd(-25,25),rnd(0,34),rnd(-25,25)],i*3);
    const geo=new T3.BufferGeometry(),attr=new T3.BufferAttribute(positions,3);
    geo.setAttribute('position',attr);
    const mat=new T3.PointsMaterial({map:flakeTexture(crystal),size:crystal?.19:.105,transparent:true,depthWrite:false,color:0xedf8ff});
    const points=new T3.Points(geo,mat);points.frustumCulled=false;group.add(points);
    return {update(fall,windX,windZ){
      const count=Math.round(unit*snow)*(crystal?1:2);
      points.visible=count>0;if(!count)return;
      geo.setDrawRange(0,count);mat.opacity=Math.min(1,snow*6);
      const floor=Math.max(.07,cam.position.y-23);
      for(let i=0;i<count;i++){
        const j=i*3,phase=seeds[j+1];
        positions[j]=cam.position.x-25+wrap(seeds[j]+windX+Math.sin(clk*.6+phase)*.45-cam.position.x,50);
        positions[j+1]=floor+wrap(phase-fall*(.8+.013*phase)-floor,34);
        positions[j+2]=cam.position.z-25+wrap(seeds[j+2]+windZ-cam.position.z,50);
      }
      attr.needsUpdate=true;
    }};
  }
  const dots=flakes(unit*2,false),crystals=flakes(unit,true);
  let fall=0,windX=0,windZ=0;

  const festive=new T3.Group(), snowman=new T3.Group();
  function ornament(geo,color,x,y,z,parent=festive){
    const m=new T3.Mesh(geo,L(color));m.position.set(x,y,z);parent.add(m);return m;
  }
  ornament(new T3.CylinderGeometry(.18,.25,.9,7),0x775136,0,.45,0);
  for(let i=0;i<3;i++)ornament(new T3.ConeGeometry(1.5-i*.32,2-i*.24,8),[0x365e50,0x437b63,0x599075][i],0,1.5+i*.78,0);
  const bauble=new T3.SphereGeometry(.105,8,6);
  for(let i=0;i<16;i++){const level=i%3,r=1.12-level*.27;ornament(bauble,i%2?0xffcc70:0xc96053,r*Math.cos(i*2.4),1.05+level*.8,r*Math.sin(i*2.4));}
  ornament(new T3.OctahedronGeometry(.26),0xffdc80,0,3.9,0);
  for(const [y,r] of [[.53,.61],[1.29,.45],[1.85,.34]])ornament(new T3.SphereGeometry(r,12,9),0xf1f6fa,0,y,0,snowman);
  for(const x of [-.1,.1])ornament(new T3.SphereGeometry(.035,7,5),0x303942,x,1.91,.31,snowman);
  ornament(new T3.ConeGeometry(.07,.25,7),0xef934f,0,1.82,.41,snowman).rotation.x=Math.PI/2;

  const showTree=registerWinterDecoration('christmasTree',festive);
  const showSnowman=registerWinterDecoration('snowman',snowman);
  coat(festive,.09);

  // A translucent curtain in the northern sky, lit independently of the sun.
  const ribbonGeo=new T3.PlaneGeometry(150,28,96,5);
  const ribbon=new T3.Mesh(ribbonGeo,new T3.ShaderMaterial({
    uniforms:{time:{value:0},alpha:{value:0}},transparent:true,depthWrite:false,side:T3.DoubleSide,
    vertexShader:`varying vec2 v;uniform float time;void main(){v=uv;vec3 p=position;
      p.y*=.94+.23*sin(v.x*13.+time*.11)+.16*sin(v.x*31.-time*.09)+.09*cos(v.x*49.);
      p.y+=5.*sin(uv.x*9.+time*.15)+2.*sin(uv.x*18.-time*.09);
      p.z+=12.*sin(uv.x*7.+time*.12);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec2 v;uniform float time,alpha;void main(){
      float fade=sin(v.x*3.14159)*sin(v.y*3.14159);
      vec3 c=mix(vec3(.21,.96,.69),vec3(.55,.45,.94),.5+.5*sin(v.x*8.+time*.1));
      gl_FragColor=vec4(c,alpha*fade*(.5+.22*sin(v.x*83.+time*.2)));}`
  }));
  ribbon.visible=false;
  group.add(ribbon);
  // Reuse bounded slots for paw prints and impact powder.
  const pawCanvas=document.createElement('canvas');pawCanvas.width=pawCanvas.height=32;
  const ink=pawCanvas.getContext('2d');ink.fillStyle='#72869a';
  for(const [x,y,r] of [[16,21,7],[6,13,3],[13,8,3],[20,8,3],[26,13,3]]){
    ink.beginPath();ink.arc(x,y,r,0,Math.PI*2);ink.fill();
  }
  const pawGeo=new T3.PlaneGeometry(.24,.25),pawMap=new T3.CanvasTexture(pawCanvas);
  const tracks=Array.from({length:32},()=>{
    const mesh=new T3.Mesh(pawGeo,new T3.MeshBasicMaterial({map:pawMap,transparent:true,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;mesh.visible=false;group.add(mesh);return mesh;
  });
  let trackIndex=0,lastX=Infinity,lastZ=Infinity;
  // Same ground drift as the shader, so bare patches produce no tracks or powder.
  function snowOnGround(x,z){
    const drift=.48+.20*Math.sin(x*.39+Math.sin(z*.37))+.16*Math.cos(z*.61+x*.17)
      +.10*Math.sin(x*.91-z*.65)+.045*Math.cos(x*2.7+z*1.8);
    return version.value>.06 && version.value>drift;
  }
  function paw(x,z,dx,dz){
    if(!snowOnGround(x,z) || Math.hypot(x-lastX,z-lastZ)<.26)return;
    const mesh=tracks[trackIndex++%tracks.length],side=trackIndex%2?.09:-.09;
    mesh.position.set(x+dz*side,.041,z-dx*side);mesh.rotation.z=-Math.atan2(dx,-dz);
    mesh.userData.life=15;mesh.visible=true;lastX=x;lastZ=z;
  }
  const dustGeo=new T3.BufferGeometry(),dustData=new Float32Array(3*18);
  const dustAttr=new T3.BufferAttribute(dustData,3);dustGeo.setAttribute('position',dustAttr);
  const dust=new T3.Points(dustGeo,new T3.PointsMaterial({map:flakeTexture(false),size:.13,transparent:true,depthWrite:false}));
  dust.frustumCulled=false;dust.visible=false;group.add(dust);
  const velocity=new Float32Array(dustData.length);let dustLife=0;
  function bounce(p){
    if(bday.active || !snowOnGround(p.x,p.z))return;
    for(let j=0;j<dustData.length;j+=3){
      dustData.set([p.x,.08,p.z],j);velocity.set([rnd(-1,1),rnd(.45,1.25),rnd(-1,1)],j);
    }
    dustLife=.48;dust.visible=true;dustAttr.needsUpdate=true;
  }

  let windAudio=null;
  function stopWind(){
    if(!windAudio)return;
    windAudio.source.stop();windAudio.source.disconnect();windAudio.filter.disconnect();windAudio.gain.disconnect();windAudio=null;
  }
  function updateWind(){
    if(gust<.015 || document.hidden || !itemOutput || impactAudioCtx.state!=='running' || !getSfxVolumeLevel()){stopWind();return;}
    if(!windAudio){
      const ctx=impactAudioCtx,buf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const data=buf.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=rnd(-1,1);
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      source.buffer=buf;source.loop=true;filter.type='lowpass';filter.Q.value=.45;gain.gain.value=0;
      source.connect(filter);filter.connect(gain);gain.connect(itemOutput);source.start();windAudio={source,filter,gain};
    }
    windAudio.filter.frequency.value=430+180*Math.sin(clk*.55);
    windAudio.gain.gain.setTargetAtTime(gust*.19*weatherSoundLevel,impactAudioCtx.currentTime,.3);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWind();});
  function choose(holiday){
    const r=Math.random();
    if(holiday)return r<.78?'snow':r<.98?'heavy':'blizzard';
    return r<.50?'clear':r<.73?'cloud':r<.85?'light':r<.92?'medium':r<.96?'snow':r<.98?'heavy':r<.995?'storm':'blizzard';
  }
  function setMode(kind,w){
    mode=kind;
    w.kind=['light','medium','storm'].includes(kind)?kind:'none';
    w.remaining=w.kind==='none'?0:rnd(25,45);
    if(w.kind==='storm')w.lightningIn=rnd(1.5,4);
    w.touched.clear();w.lastTapAt=-Infinity;
  }
  const streakGeometry=new T3.BufferGeometry().setFromPoints([
    new T3.Vector3(-3,1.25,0),new T3.Vector3()
  ]);
  streakGeometry.setAttribute('color',new T3.Float32BufferAttribute([.12,.24,.25,.86,.97,1],3));
  const streak=new T3.Line(streakGeometry,new T3.LineBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,fog:false
  }));
  streak.visible=false;group.add(streak);
  const meteorVelocity=new T3.Vector3();
  let meteorAge=1;
  function triggerSky(kind){
    if(kind==='aurora'){auroraTime=48;return;}
    meteorAge=0;
    streak.position.set(rnd(-9,-5),rnd(4,8),-29).applyMatrix4(cam.matrixWorld);
    streak.quaternion.copy(cam.quaternion);
    meteorVelocity.set(19,-8,0).applyQuaternion(cam.quaternion);
  }
  function preview(kind,w){
    if(!VB_IS_DEV)return false;
    if(kind==='auto'){auroraTime=0;manual=false;holidayPreview='';previousHoliday=false;nextWeather=0;return true;}
    manual=true;holidayPreview='';auroraTime=0;
    if(['aurora','meteor'].includes(kind)){Tm=22;tgt=null;}
    if(kind==='christmas'){version.value=Math.max(.35,version.value);holidayPreview=kind;setMode('snow',w);return true;}
    if(['meteor','aurora'].includes(kind)){
      setMode(kind==='aurora'?'snow':'clear',w);triggerSky(kind);return true;
    }
    auroraTime=0;
    if(kind==='blizzard')prepareItemAudio();
    if(['cloud','snow','heavy','blizzard','mist'].includes(kind)){setMode(kind,w);return true;}
    mode='clear';return false; // Original rain, clear and rainbow preview controls.
  }
  let dateCheck=0,holiday=false,fogTime=0;
  function step(dt,w){
    group.visible=true;dateCheck-=dt;
    if(dateCheck<=0){
      const d=new Date(),m=d.getMonth()+1,n=d.getDate();
      holiday=(m===12&&n>=23)||(m===1&&n===1);
      dateCheck=1;
    }
    const festival=VB_IS_DEV && (manual ? !!holidayPreview : holiday);
    showTree(festival);showSnowman(festival);
    if(!manual){
      if(holiday&&!previousHoliday){
        nextWeather=0;
        if(VB_IS_DEV)version.value=Math.max(.3,version.value);
      }
      previousHoliday=holiday;nextWeather-=dt;
      if(nextWeather<=0 && w.remaining<=0 && w.rainbowTime<=0){
        setMode(choose(holiday),w);nextWeather=rnd(65,130);
      }
    }
    const hour=Tm%24,night=hour<5||hour>=19;
    nightCheck-=dt;fogTime=Math.max(0,fogTime-dt);
    if(nightCheck<=0){
      nightCheck=rnd(25,50);
      if(!manual){
        if((night||hour<7)&&Math.random()<.10)fogTime=35;
        if(VB_IS_DEV && night && snowRates[mode] && Math.random()<.035)triggerSky('aurora');
        if(night && mode==='clear' && !fogTime && w.strength<.02 && Math.random()<.2)
          triggerSky('meteor');
      }
    }
    meteorAge+=dt;
    streak.visible=night && mode==='clear' && meteorAge<.83;
    if(streak.visible){
      streak.position.addScaledVector(meteorVelocity,dt);
      streak.material.opacity=Math.min(1,meteorAge*14,(.83-meteorAge)*6);
    }
    snow=mix(snow,snowRates[mode]||0,dt,.32);
    gust=mix(gust,mode==='blizzard'?1:0,dt,.32);
    clouds=mix(clouds,mode==='cloud'?1:snow*.58,dt,.29);
    mist=mix(mist,mode==='mist'||(!manual&&fogTime>0)?1:gust*.95,dt,.25);
    const ceiling=snowCeilings[mode]||0;
    if(version.value<ceiling) version.value=Math.min(ceiling,version.value+dt*snow*.036);
    else if(!ceiling) version.value=Math.max(0,version.value-dt*.004);
    const ridge=Math.max(0,version.value-.42);
    netRidge.visible=ridge>0;
    netRidge.scale.set(.19*ridge,.22*ridge,Math.min(4.92,ridge*12));
    if(sea)sea.material.opacity=seaOpacity+(1-seaOpacity)*Math.min(1,version.value*8);
    const daylight=T3.MathUtils.smoothstep(hour,4.5,7)*(1-T3.MathUtils.smoothstep(hour,17,19.5));
    winterSky.copy(grayNight).lerp(grayDay,daylight);sc.background.lerp(winterSky,clouds*.78);sc.fog.color.copy(sc.background);
    sc.fog.near=70-53*mist;sc.fog.far=230-163*mist;sunL.intensity*=1-.57*clouds;
    const direction=.65+.6*Math.sin(clk*.053);
    windX+=dt*(.8+gust*7)*Math.cos(direction);windZ+=dt*(.8+gust*7)*Math.sin(direction);
    fall+=dt*(1.4+snow*1.2);dots.update(fall,windX,windZ);crystals.update(fall,windX,windZ);
    auroraTime=Math.max(0,auroraTime-dt);
    auroraLight=mix(auroraLight,night&&auroraTime>0&&snow>.05?.76:0,dt,.45);
    ribbon.visible=auroraLight>.01;ribbon.position.set(cam.position.x,cam.position.y+28,cam.position.z-85);
    ribbon.material.uniforms.time.value=clk;ribbon.material.uniforms.alpha.value=auroraLight;
    for(const mesh of tracks)if(mesh.visible){
      mesh.userData.life-=dt;mesh.material.opacity=Math.min(1,mesh.userData.life/3,version.value*2)*.6;
      mesh.visible=mesh.userData.life>0 && version.value>.02;
    }
    if(dustLife>0){
      dustLife-=dt;dust.visible=dustLife>0;dust.material.opacity=Math.max(0,dustLife/.48)*.75;
      for(let j=0;j<dustData.length;j+=3){
        velocity[j+1]-=3*dt;
        for(let k=0;k<3;k++)dustData[j+k]+=velocity[j+k]*dt;
      }
      dustAttr.needsUpdate=true;
    }
    updateWind();
  }
  window.islandSeason={step,preview,bounce,paw,get overcast(){return clouds;},
    interactiveRain(){mode='clear';nextWeather=50;},
    pause(){group.visible=false;stopWind();sc.fog.near=70;sc.fog.far=230;}
  };
})();
