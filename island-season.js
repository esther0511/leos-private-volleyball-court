// Calendar uses the island's local date; the sky follows the game's own clock.
(() => {
  'use strict';
  const snowRates = {snow:.23, heavy:.65, blizzard:1};
  const snowCeilings = {snow:.23, heavy:.69, blizzard:1};
  const accumulationSeconds = {snow:240, heavy:180, blizzard:120};
  const version = {value:0};
  let mode='clear', manual=false, weatherSlot='', nightCheck=18;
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
            float drift=.48+.26*sin(p.x*.14+sin(p.y*.12))+.20*cos(p.y*.21+p.x*.07);
            float slope=clamp(snowUp,0.,1.);
            float limit=drift+(1.-slope)*.48-peakBias*max(0.,snowPos.y);
            float islandSnowMask=smoothstep(limit-.024,limit+.024,islandCover)*smoothstep(.025,.06,islandCover)*smoothstep(.10,.35,slope);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.81,.91),islandSnowMask);`);
        };
        material.customProgramCacheKey=()=> 'island-snow-v1';
        material.needsUpdate=true;
      }
    });
  }
  // Cool skylight on exposed faces supplements the existing warm court lights.
  const moonFill = {value:0};
  function snowMaterial(color, vertexColors=false) {
    const mat=new T3.MeshLambertMaterial({color,vertexColors});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.winterMoon=moonFill;
      shader.vertexShader='varying float winterSkyFacing;\n'+shader.vertexShader.replace('#include <defaultnormal_vertex>',
        '#include <defaultnormal_vertex>\n winterSkyFacing=inverseTransformDirection(normalize(transformedNormal),viewMatrix).y;');
      shader.fragmentShader='uniform float winterMoon; varying float winterSkyFacing;\n'+shader.fragmentShader.replace('#include <tonemapping_fragment>',
        'gl_FragColor.rgb += diffuseColor.rgb*vec3(.46,.45,.32)*winterMoon*(.35+.65*max(winterSkyFacing,0.));\n#include <tonemapping_fragment>');
    };
    return mat;
  }
  const ice=snowMaterial(0xcfe2f3);
  const bankIce=snowMaterial(0xc6daed,true);
  const peakIce=bankIce.clone();
  peakIce.onBeforeCompile=bankIce.onBeforeCompile;
  peakIce.polygonOffset=true;
  peakIce.polygonOffsetFactor=-2;
  peakIce.polygonOffsetUnits=-2;
  const snowForms = [];
  const patches = [];
  function snowMesh(parent, geometry, material = ice) {
    const mesh = new T3.Mesh(geometry, material);
    mesh.raycast = () => {};
    mesh.visible = false;
    parent.add(mesh);
    return mesh;
  }

  // A shared cap follows the sphere at every depth, including the scalloped hem.
  const cap = new T3.SphereGeometry(1, 24, 7, 0, 2*Math.PI, 0, Math.PI/2);
  const crowns = trees.map(({g}) => snowMesh(g.children[1], cap));
  function shapeCrowns(cover) {
    const pos = cap.attributes.position;
    for (let j=0; j<=7; j++) for (let i=0; i<=24; i++) {
      const a = i*Math.PI/12;
      const angle = j/7 * Math.sqrt(cover) * (1.48 + .145*Math.cos(3*a) + .065*Math.sin(5*a));
      const radius = 1.215 + cover*(.12-.065*(j/7)**4);
      pos.setXYZ(j*25+i, -radius*Math.cos(a)*Math.sin(angle),
        radius*Math.cos(angle), radius*Math.sin(a)*Math.sin(angle));
    }
    pos.needsUpdate = true;
    cap.computeVertexNormals();
    cap.computeBoundingSphere();
    crowns.forEach(mesh => {mesh.visible = cover > 0;});
  }

  // Shed clumps from the visible hem, then let them slide off the crown.
  const fallingTreeSnow = [];
  let clumpGeometry;
  function shakeTree(tree) {
    const crown = crowns[trees.indexOf(tree)];
    if (!crown?.visible) return;
    const rim = cap.attributes.position;
    const center = crown.getWorldPosition(new T3.Vector3());
    const count = 3 + Math.round(7 * Math.sqrt(previousSnow));
    clumpGeometry ||= new T3.IcosahedronGeometry(1, 1);
    for (let i=0; i<count && fallingTreeSnow.length<60; i++) {
      const vertex = 7*25 + Math.floor(rnd(0,24));
      const mesh = new T3.Mesh(clumpGeometry, ice);
      mesh.raycast = () => {};
      mesh.position.fromBufferAttribute(rim, vertex);
      crown.localToWorld(mesh.position);
      const direction = Math.atan2(mesh.position.z-center.z, mesh.position.x-center.x);
      const speed = rnd(.8,1.5);
      const size = rnd(.045,.085) * (.8 + .5*Math.sqrt(previousSnow));
      mesh.scale.set(size*1.3,size*.8,size);
      group.add(mesh);
      fallingTreeSnow.push({mesh, center, vx:Math.cos(direction)*speed,
        vz:Math.sin(direction)*speed, vy:rnd(.25,.65), radius:mesh.position.distanceTo(center)});
    }
  }
  function stepTreeSnow(dt) {
    for (let i=fallingTreeSnow.length-1; i>=0; i--) {
      const clump = fallingTreeSnow[i], p = clump.mesh.position;
      clump.vy -= 4.6*dt;
      p.x += clump.vx*dt;
      p.z += clump.vz*dt;
      p.y += clump.vy*dt;
      const surface = clump.radius**2 - (p.x-clump.center.x)**2 - (p.z-clump.center.z)**2;
      if (surface>0) p.y = Math.max(p.y, clump.center.y + Math.sqrt(surface));
      clump.mesh.rotation.z += clump.vx*dt;
      if (p.y <= .06) {
        group.remove(clump.mesh);
        fallingTreeSnow.splice(i,1);
      }
    }
  }

  // The seven edges match each mountain's cone; the snowline alternates in height.
  horizonHills.forEach((hill, index) => {
    const {height, radius, radialSegments:n} = hill.geometry.parameters;
    const vertices = [], colors = [];
    function edge(i) {
      const a = (i%n)*Math.PI*2/n;
      const depth = .35 + .048*Math.cos(3*a+index);
      return [Math.sin(a)*radius*depth*1.015, -depth*height, Math.cos(a)*radius*depth*1.015];
    }
    // Fold the snowline twice per face while keeping each point on the cone.
    function facePoint(i,t,depth) {
      const a=edge(i),b=edge(i+1);
      return [(a[0]/-a[1]*(1-t)+b[0]/-b[1]*t)*depth*height,
        -depth*height,(a[2]/-a[1]*(1-t)+b[2]/-b[1]*t)*depth*height];
    }
    for(let i=0;i<n;i++){
      const tip=[0,.018,0];
      const depths=[-edge(i)[1]/height,.375,.275+.012*Math.sin(index+i),-edge(i+1)[1]/height];
      const stops=[0,.42,.72,1];
      for(let k=0;k<3;k++){
        const outline=[];
        for(let j=0;j<=4;j++){
          const t=j/4, smooth=t*t*(3-2*t);
          outline.push(facePoint(i,stops[k]+(stops[k+1]-stops[k])*t,
            depths[k]+(depths[k+1]-depths[k])*smooth));
        }
        for(let j=0;j<4;j++){
          vertices.push(...tip,...outline[j],...outline[j+1]);
          colors.push(1,1,1,.95,.96,1,.95,.96,1);
        }
      }
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position',new T3.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color',new T3.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mesh = snowMesh(hill,geo,peakIce);
    mesh.position.y = height/2;
    snowForms.push(amount => {mesh.visible = amount>0; mesh.scale.setScalar(Math.sqrt(amount));});
  });

  // Broad windward shoulders slope into a thin, irregular tongue.
  function drift(x,z,rx,rz,height,angle,start,sides,seed) {
    const vertices=[], colors=[], faces=[];
    function vertex(x,y,z,shade) {
      vertices.push(x,y,z); colors.push(shade,shade,Math.min(1,shade+.025));
    }
    vertex(-.23,1,.09,1);
    for(const [ring,y,shade] of [[.28,.97,1],[.52,.85,.99],[.72,.64,.97],[.86,.40,.94],[.95,.16,.87],[1,0,.81]]) {
      for(let i=0;i<sides;i++){
        const a=i*2*Math.PI/sides;
        const outline=1+.13*Math.sin(3*a+seed)+.09*Math.cos(2*a-seed)+.055*Math.sin(5*a+.7*seed);
        vertex(Math.cos(a)*ring*outline-.23*(1-ring),y*(1+.11*Math.sin(a+seed)),
          Math.sin(a)*ring*outline+.09*(1-ring),shade);
      }
    }
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      faces.push(0,1+j,1+i);
      for(let layer=0;layer<5;layer++){
        const a=1+i+layer*sides,b=1+j+layer*sides;
        faces.push(a,b,b+sides,a,b+sides,a+sides);
      }
    }
    const geo=new T3.BufferGeometry();
    geo.setAttribute('position',new T3.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color',new T3.Float32BufferAttribute(colors,3));
    geo.setIndex(faces);geo.computeVertexNormals();
    const mesh=snowMesh(group,geo,bankIce);
    mesh.position.set(x,.034,z);
    mesh.rotation.y=angle;
    patches.push({mesh,x,z,reach:1.4*Math.max(rx,rz)});
    snowForms.push(amount=>{
      const size=Math.sqrt(Math.max(0,(amount-start)/(1-start)));
      mesh.visible=size>0;
      mesh.scale.set(rx*size,height*size,rz*size);
    });
  }
  // Each bank has its own footprint. Open grass separates clusters.
  const banks=[
    [-16,-10,6.3,2.9,.61,.42,0],[-19,-8,3.8,2.1,.35,-.35,.25],
    [13,-12,7,3.1,.72,-.25,.03],[17,-10,4,2.4,.42,.38,.22],
    [-17,6,5.8,3.0,.54,-.55,.04],[17,7,5.2,2.5,.48,-.64,.09],
    [-4,-17,8,3.4,.75,-.17,.16],[5,16,7.5,3.1,.6,.25,.14],
    [1,-26,13,5,.88,-.16,.30],[-13,24,11,4,.74,-.42,.37],
    [26,-5,3.8,11,.68,.19,.32],[27,14,6.3,4,.79,.28,.29]
  ];
  banks.forEach((b,i)=>drift(...b,24,i*1.9));
  for(const side of [-1,1]){
    for(const end of [-1,1]) drift(side*11.7,end*7.25,.94,.56,.20,end*.46,.14,14,side+end);
    drift(.15*side,side*5.15,.65,.38,.19,side*.55,.08,14,side);
  }
  function topSlab(host) {
    const {width:w,height:h,depth:d} = host.geometry.parameters;
    const shape = new T3.Shape();
    const x=w/2,z=d/2,r=Math.min(.12,z*.55,x*.55);
    shape.moveTo(-x+r,-z); shape.lineTo(x-r,-z); shape.quadraticCurveTo(x,-z,x,-z+r);
    shape.lineTo(x,z-r); shape.quadraticCurveTo(x,z,x-r,z); shape.lineTo(-x+r,z);
    shape.quadraticCurveTo(-x,z,-x,z-r); shape.lineTo(-x,-z+r); shape.quadraticCurveTo(-x,-z,-x+r,-z);
    const geo = new T3.ExtrudeGeometry(shape,{depth:.14,bevelEnabled:true,bevelSegments:4,steps:1,bevelSize:.025,bevelThickness:.035,curveSegments:5});
    geo.rotateX(-Math.PI/2);
    const mesh = snowMesh(host,geo);
    mesh.position.y=h/2+.001;
    snowForms.push(amount => {mesh.visible=amount>0; const size=Math.sqrt(amount);
      mesh.scale.set(size,size,size);});
  }
  topSlab(bx);
  sc.traverse(obj => {if(obj.userData.winterTop) topSlab(obj);});

  ground.material.onBeforeCompile=shader=>{
    shader.uniforms.winterCover=version;
    shader.fragmentShader='uniform float winterCover;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.50,.54),smoothstep(0.,.85,winterCover));');
  };
  ground.material.needsUpdate=true;
  let previousSnow = -1;
  function updateSnowForms() {
    const cover=Math.round(version.value*120)/120;
    if(cover===previousSnow)return;
    previousSnow=cover;
    shapeCrowns(cover);
    snowForms.forEach(update=>update(cover));

  }
  let sea=null;
  sc.traverse(o=>{if(o.userData.snowSurface && !['chair','machine'].includes(o.parent?.userData.worldItem))coat(o);if(o.userData.seaSurface)sea=o;});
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

  // Two folds on a distant northern arc. Their bearings stay fixed when the camera pans.
  const skyTime = {value:0}, skyAlpha = {value:0};
  const aurora = new T3.Group();
  {
    const strip = new T3.PlaneGeometry(1, 1, 144, 8);
    for (let panel = 0; panel < 6; panel++) {
      const sector = Math.floor(panel / 2), layer = panel % 2;
      const curtain = new T3.Mesh(strip, new T3.ShaderMaterial({
        uniforms:{time:skyTime, alpha:skyAlpha, sector:{value:sector}, layer:{value:layer}},
        transparent:true, depthWrite:false, side:T3.DoubleSide, blending:T3.AdditiveBlending,
        vertexShader:`varying vec2 v;
          uniform float time, layer, sector;
          void main() {
            v = uv;
            float x = uv.x, t = time * .055 + sector * 1.7;
            float fold = sin(x * 11.0 + t + layer * 1.9);
            float bearing = (x - .5) * (2.85 - .6 * layer) + .19 * fold - .18 * layer;
            float foot = .14 + .088 * sin(x * 7.6 - t * .55 + layer)
                         + .035 * fold + .085 * layer;
            float height = .27 + .095 * sin(x * 12.0 + layer + t * .38) + .06 * fold;
            bearing += sector * 2.094395102;
            float elevation = foot + height * uv.y;
            bearing += .09 * uv.y * fold;
            vec3 direction = vec3(sin(bearing)*cos(elevation), sin(elevation), -cos(bearing)*cos(elevation));
            gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + 340.0 * direction, 1.0);
          }`,
        fragmentShader:`varying vec2 v;
          uniform float time, alpha, layer, sector;
          void main() {
            float y = v.y, x = v.x, t = time * .055 + sector * 1.7;
            float ends = smoothstep(0., .18, x) * (1. - smoothstep(.78, 1., x));
            float lower = smoothstep(0., .095, y);
            float falloff = exp(-3.7 * y) * (1. - smoothstep(.55, 1., y));
            float phase = x * 98. + 2.4 * sin(16. * x + t) + .8 * y + layer;
            float fibers = .85 + .10 * sin(phase) + .05 * sin(1.63 * phase);
            float folds = .70 + .30 * sin(12. * x + layer * 1.9 + t);
            float hue = clamp(.10 + .60 * y + .24 * sin(x * 8. + t) + .15 * layer, 0., 1.);
            vec3 color = mix(vec3(.21,.96,.69), vec3(.55,.45,.94), hue);
            float angle = (x - .5) * (2.85 - .6 * layer) + sector * 2.094395102;
            float ice = smoothstep(.42, .95, cos(angle * 2. + .45*sin(t*.3))) * .48;
            float rose = smoothstep(.68, .98, sin(angle - .6 + .18*sin(t*.4)))
                       * smoothstep(.08, .52, y + .12*layer) * .63;
            color = mix(color, vec3(.49,.84,1.), ice);
            color = mix(color, vec3(.95,.63,.81), rose);
            float indigo = (1. - smoothstep(.43, .68, folds)) * smoothstep(.05, .28, y);
            float violet = smoothstep(.40, .88, hue) * smoothstep(.12, .42, y);
            color = mix(color, vec3(.28,.29,.82), .32 * indigo);
            color = mix(color, vec3(.66,.34,.91), .30 * violet * (1. - rose));
            gl_FragColor = vec4(color, alpha * ends * lower * falloff * fibers * folds * mix(.90,.40,layer));
          }`
      }));
      curtain.frustumCulled = false; // The shader places the strip on the sky.
      curtain.renderOrder = -3 + layer;
      aurora.add(curtain);
    }
    group.add(aurora);
  }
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
  const surfaceRay = new T3.Raycaster();
  surfaceRay.ray.direction.set(0,-1,0);
  function snowHeight(x,z){
    let y=0;
    const hits=[];
    surfaceRay.ray.origin.set(x,2,z);
    for(const {mesh,x:cx,z:cz,reach} of patches){
      if(!mesh.visible || Math.abs(x-cx)>reach || Math.abs(z-cz)>reach)continue;
      hits.length=0;
      T3.Mesh.prototype.raycast.call(mesh,surfaceRay,hits);
      for(const hit of hits)y=Math.max(y,hit.point.y);
    }
    return y;
  }
  function paw(x,z,dx,dz){
    if(!snowHeight(x,z) || Math.hypot(x-lastX,z-lastZ)<.26)return;
    const mesh=tracks[trackIndex++%tracks.length],side=trackIndex%2?.09:-.09;
    mesh.position.set(x+dz*side,snowHeight(x+dz*side,z-dx*side)+.008,z-dx*side);mesh.rotation.z=-Math.atan2(dx,-dz);
    mesh.userData.life=15;mesh.visible=true;lastX=x;lastZ=z;
  }
  const dustGeo=new T3.BufferGeometry(),dustData=new Float32Array(3*18);
  const dustAttr=new T3.BufferAttribute(dustData,3);dustGeo.setAttribute('position',dustAttr);
  const dust=new T3.Points(dustGeo,new T3.PointsMaterial({map:flakeTexture(false),size:.13,transparent:true,depthWrite:false}));
  dust.frustumCulled=false;dust.visible=false;group.add(dust);
  const velocity=new Float32Array(dustData.length);let dustLife=0;
  function bounce(p){
    if(bday.active || !snowHeight(p.x,p.z))return;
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
  // Use a stable daily forecast so reopening the island cannot reroll it.
  function forecastRoll(day, channel) {
    let bits = Math.imul(day, 0x9e3779b1) + Math.imul(channel, 0x85ebca6b);
    bits = Math.imul(bits ^ (bits >>> 16), 0x21f0aaad);
    bits = Math.imul(bits ^ (bits >>> 15), 0x735a2d97);
    return ((bits ^ (bits >>> 15)) >>> 0) / 4294967296;
  }
  function forecastAt(now) {
    const taipeiTime = now + 8 * 3600000;
    const day = Math.floor(taipeiTime / 86400000);
    const hour = (taipeiTime % 86400000) / 3600000;
    const count = forecastRoll(day, 1) < .5 ? 2 : 3;
    let slot = 0;
    for (let i = 1; i < count; i++) {
      const boundary = i * 24 / count + 2 * forecastRoll(day, i + 1) - 1;
      if (hour >= boundary) slot = i;
    }
    const date = new Date(taipeiTime);
    const month = date.getUTCMonth() + 1, n = date.getUTCDate();
    return {key:day + '/' + slot, roll:forecastRoll(day, 10 + slot),
      fogRoll:forecastRoll(day, 20 + slot), holiday:(month===12 && n>=23) || (month===1 && n===1)};
  }
  function choose(holiday,r){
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
    if(kind==='aurora' || kind==='aurora-wrap'){
      auroraTime=48;
      return;
    }
    meteorAge=0;
    streak.position.set(rnd(-9,-5),rnd(4,8),-29).applyMatrix4(cam.matrixWorld);
    streak.quaternion.copy(cam.quaternion);
    meteorVelocity.set(19,-8,0).applyQuaternion(cam.quaternion);
  }
  function preview(kind,w){
    if(!VB_IS_DEV)return false;
    if(kind==='auto'){auroraTime=0;manual=false;holidayPreview='';previousHoliday=false;weatherSlot='';dateCheck=0;return true;}
    manual=true;holidayPreview='';auroraTime=0;
    if(kind==='christmas'){version.value=Math.max(.35,version.value);holidayPreview=kind;setMode('snow',w);return true;}
    if(['meteor','aurora','aurora-wrap'].includes(kind)){
      Tm=22;tgt=null;
      setMode(kind==='meteor'?'clear':'snow',w);triggerSky(kind);return true;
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
      const forecast = forecastAt(Date.now());
      holiday = forecast.holiday;
      if (!manual && forecast.key !== weatherSlot && w.remaining <= 0 && w.rainbowTime <= 0) {
        weatherSlot = forecast.key;
        setMode(choose(holiday, forecast.roll), w);
        const hour = Tm % 24;
        if ((hour < 7 || hour >= 19) && forecast.fogRoll < .10) fogTime = 35;
      }
      dateCheck=1;
    }
    const festival=VB_IS_DEV && (manual ? !!holidayPreview : holiday);
    showTree(festival);showSnowman(festival);
    if(!manual){
      if(holiday&&!previousHoliday){
        if(VB_IS_DEV)version.value=Math.max(.3,version.value);
      }
      previousHoliday=holiday;
    }
    const hour=Tm%24,night=hour<5||hour>=19;
    nightCheck-=dt;fogTime=Math.max(0,fogTime-dt);
    if(nightCheck<=0){
      nightCheck=rnd(25,50);
      if(!manual){
        if(night && snowRates[mode] && Math.random()<.035)triggerSky('aurora');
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
    if(version.value<ceiling) version.value=Math.min(ceiling,version.value+dt * ceiling / accumulationSeconds[mode] * Math.min(1, snow / snowRates[mode]));
    else if(!ceiling) version.value=Math.max(0,version.value-dt*.004);
    updateSnowForms();
    stepTreeSnow(dt);
    if(sea)sea.material.opacity=seaOpacity+(1-seaOpacity)*Math.min(1,version.value*8);
    const daylight=T3.MathUtils.smoothstep(hour,4.5,7)*(1-T3.MathUtils.smoothstep(hour,17,19.5));
    moonFill.value=1-daylight;
    winterSky.copy(grayNight).lerp(grayDay,daylight);sc.background.lerp(winterSky,clouds*.78);sc.fog.color.copy(sc.background);
    sc.fog.near=70-53*mist;sc.fog.far=230-163*mist;sunL.intensity*=1-.57*clouds;
    const direction=.65+.6*Math.sin(clk*.053);
    windX+=dt*(.8+gust*7)*Math.cos(direction);windZ+=dt*(.8+gust*7)*Math.sin(direction);
    fall+=dt*(1.4+snow*1.2);dots.update(fall,windX,windZ);crystals.update(fall,windX,windZ);
    auroraTime=Math.max(0,auroraTime-dt);
    auroraLight=mix(auroraLight,night && snow>.05 ? .76*T3.MathUtils.smoothstep(auroraTime,0,7) : 0,dt,.27);
    aurora.visible=auroraLight>.005;
    skyTime.value=clk;skyAlpha.value=auroraLight;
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
  function snapshot() {
    return {mode, manual, weatherSlot, nightCheck, snow, clouds, mist, gust,
      auroraTime, auroraLight, holidayPreview, previousHoliday, fogTime, cover:version.value};
  }

  function restore(state) {
    if (!state || !['clear','cloud','snow','heavy','blizzard','mist','light','medium','storm'].includes(state.mode)) return;
    const numeric = ['nightCheck','snow','clouds','mist','gust','auroraTime','auroraLight','fogTime','cover'];
    if (!numeric.every(key => Number.isFinite(state[key]))) return;
    weatherSlot = typeof state.weatherSlot === 'string' ? state.weatherSlot : '';
    ({mode,nightCheck,snow,clouds,mist,gust,auroraTime,auroraLight,fogTime} = state);
    version.value = Math.max(0, Math.min(1, state.cover));
    manual = VB_IS_DEV && state.manual === true;
    holidayPreview = manual && state.holidayPreview === 'christmas' ? 'christmas' : '';
    previousHoliday = state.previousHoliday === true;
  }
  window.islandSeason={snapshot,restore,step,preview,bounce,paw,shakeTree,get overcast(){return clouds;},
    interactiveRain(){mode='clear';},
    pause(){group.visible=false;stopWind();sc.fog.near=70;sc.fog.far=230;}
  };
})();
