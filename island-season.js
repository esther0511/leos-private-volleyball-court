// Calendar uses the island's local date; the sky follows the game's own clock.
(() => {
  'use strict';
  const snowRates = {snow:.23, heavy:.65, blizzard:1};
  const snowCeilings = {snow:.23, heavy:.69, blizzard:1};
  const accumulationSeconds = {snow:240, heavy:180, blizzard:120};
  const version = {value:0};
  let mode='clear', manual=false, weatherSlot='', nightCheck=18;
  let auroraActive = false;
  let snow=0, clouds=0, mist=0, gust=0, auroraLight=0;
  const mix=(a,b,dt,speed)=>a+(b-a)*(1-Math.exp(-dt*speed));
  const wrap=(n,span)=>((n%span)+span)%span;
  const winterSky=new T3.Color(), grayDay=new T3.Color(0xdee0f2), grayNight=new T3.Color(0x20293e);
  const group=new T3.Group();
  sc.add(group);

  // Only explicitly selected surfaces receive snow. Use the world-space
  // upward normal so trunks, undersides and moving props retain their color.
  const treated=new Set();
  function coat(object, peak = 0) {
    const sheltered=object===lid?.parent;
    object.traverse(child=>{
      if (!child.isMesh || child.name==='basket-lid-snow') return;
      const underLid=sheltered && child.parent===lid;
      for (const material of [].concat(child.material)) {
        if (treated.has(material) || (material.opacity===0 && !object.userData.snowSurface) ||
            !(material.isMeshLambertMaterial || material.isMeshBasicMaterial)) continue;
        treated.add(material);
        material.onBeforeCompile=shader=>{
          shader.uniforms.islandCover=sheltered?insideSnow:version;
          shader.uniforms.peakBias={value:peak};
          shader.vertexShader='varying vec3 snowPos; varying float snowUp;\n'+shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            snowPos=(modelMatrix*vec4(position,1.)).xyz;
            snowUp=inverseTransformDirection(normalMatrix*normal,viewMatrix).y;
            ${underLid?'if(normal.y>-.5) snowUp=0.;':''}`);
          if(sheltered) {
            shader.fragmentShader='varying vec3 snowPos; varying float snowUp; uniform float islandCover;\n'+shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
              float dust=.5+.25*sin(snowPos.x*39.+snowPos.y*27.)+.25*cos(snowPos.z*43.-snowPos.x*18.);
              float layer=smoothstep(.17+.32*dust,.74+.26*dust,islandCover);
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.92,.98),layer*.56*clamp(snowUp,0.,1.));`);
            return;
          }
          shader.fragmentShader='varying vec3 snowPos; varying float snowUp; uniform float islandCover,peakBias;\n'+shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
            vec2 p=snowPos.xz;
            float drift=.48+.26*sin(p.x*.14+sin(p.y*.12))+.20*cos(p.y*.21+p.x*.07);
            float slope=clamp(snowUp,0.,1.);
            float limit=drift+(1.-slope)*.48-peakBias*max(0.,snowPos.y);
            float islandSnowMask=smoothstep(limit-.024,limit+.024,islandCover)*smoothstep(.025,.06,islandCover)*smoothstep(.10,.35,slope);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.81,.91),islandSnowMask);`);
        };
        material.customProgramCacheKey=()=> underLid?'basket-under-lid':sheltered?'basket-inside':'island-snow-v1';
        material.needsUpdate=true;
      }
    });
  }
  // Cool skylight on exposed faces supplements the existing warm court lights.
  const moonFill = {value:0};
  const twilight = {value:0};
  // Both the raised banks and the flat snow receive the same sky fill.
  const snowFillGLSL=`
    vec3 snowFill(float up) {
      return vec3(.04,.12,.23)*twilight
        +vec3(.46,.45,.32)*winterMoon*(.35+.65*max(up,0.));
    }
  `;
  function snowMaterial(color, vertexColors=false) {
    const mat=new T3.MeshLambertMaterial({color,vertexColors});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.winterMoon=moonFill;
      shader.uniforms.twilight=twilight;
      shader.vertexShader='varying float winterSkyFacing;\n'+shader.vertexShader.replace('#include <defaultnormal_vertex>',
        '#include <defaultnormal_vertex>\n winterSkyFacing=inverseTransformDirection(normalize(transformedNormal),viewMatrix).y;');
      shader.fragmentShader='uniform float winterMoon,twilight; varying float winterSkyFacing;\n'+snowFillGLSL+shader.fragmentShader.replace('#include <tonemapping_fragment>',
        'gl_FragColor.rgb += diffuseColor.rgb*snowFill(winterSkyFacing);\n#include <tonemapping_fragment>');
    };
    return mat;
  }
  const ice=snowMaterial(0xf1f2fc);
  const bankIce=snowMaterial(0xe8eafa,true);
  const driftIce=snowMaterial(bankIce.color);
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
  const crownSegments = 72, crownRows = 7;
  const cap = new T3.SphereGeometry(1, crownSegments, crownRows, 0, 2*Math.PI, 0, Math.PI/2);
  const crowns = trees.map(({g}) => snowMesh(g.children[1], cap));
  const crownPoint = new T3.Vector3();
  function pointOnCap(column, depth, cover) {
    const a = column*2*Math.PI/crownSegments;
    const angle = depth*Math.sqrt(cover)*(1.48 + .145*Math.cos(3*a) + .065*Math.sin(5*a));
    const r = 1.215 + cover*(.12-.065*depth**4);
    return crownPoint.set(-r*Math.cos(a)*Math.sin(angle), r*Math.cos(angle), r*Math.sin(a)*Math.sin(angle));
  }
  function shapeCap(geometry, cover, hem) {
    const pos = geometry.attributes.position;
    for (let j=0;j<=crownRows;j++) for (let i=0;i<=crownSegments;i++) {
      const col=i%crownSegments;
      const p=pointOnCap(col,j/crownRows*(hem ? hem[col] : 1),cover);
      pos.setXYZ(j*(crownSegments+1)+i,p.x,p.y,p.z);
    }
    pos.needsUpdate=true;
    if (geometry.userData.roundHem) {
      // Roll the exposed hem inward until it meets the faceted foliage.
      for (let i=0;i<=crownSegments;i++) {
        const col=i%crownSegments, depth=hem[col];
        for (let row=1;row<=5;row++) {
          const angle=Math.PI*.5*row/5;
          const p=pointOnCap(col,depth+.055*Math.sin(angle),cover);
          p.multiplyScalar(1-.14*(1-Math.cos(angle)));
          pos.setXYZ((crownRows+row)*(crownSegments+1)+i,p.x,p.y,p.z);
        }
      }
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  function shapeCrowns(cover) {
    shapeCap(cap,cover);
    for (const [crown,state] of shedCaps) shapeCap(crown.geometry,cover,state.hem);
    crowns.forEach(mesh => {mesh.visible = cover > 0 && (!shedCaps.has(mesh) || shedCaps.get(mesh).hem.some(h=>h>0));});
  }

  const shedCaps = new Map();
  const fallingTreeSnow = [];
  function resetShedCap(crown) {
    crown.geometry.dispose();
    crown.geometry = cap;
    shedCaps.delete(crown);
  }
  const fallingSnowMaterial=ice.clone();
  fallingSnowMaterial.onBeforeCompile=ice.onBeforeCompile;
  fallingSnowMaterial.morphTargets=true;
  fallingSnowMaterial.morphNormals=true;
  function makeSnowSlab(faces, surface, halfThickness=.012, flat=false) {
    const vertices = [], indices = [], lookup = new Map(), edges = new Map();
    function vertex(id) {
      if (lookup.has(id)) return lookup.get(id);
      const n = vertices.length / 3;
      const x=surface.getX(id), y=surface.getY(id), z=surface.getZ(id);
      const innerRadius=1-2*halfThickness;
      if(flat) vertices.push(x,y,z,x,y-2*halfThickness,z);
      else vertices.push(x,y,z,x*innerRadius,y*innerRadius,z*innerRadius);
      lookup.set(id,n);
      return n;
    }
    for (let i=0;i<faces.length;i+=3) {
      const [a,b,c]=faces.slice(i,i+3).map(vertex);
      indices.push(a,b,c,c+1,b+1,a+1);
      for (const [u,v] of [[a,b],[b,c],[c,a]]) {
        const key=Math.min(u,v)+','+Math.max(u,v);
        if (edges.has(key)) edges.delete(key); else edges.set(key,[u,v]);
      }
    }
    // Roll the side wall through a semicircle between the two faces.
    const outward = new Map();
    const top = id => new T3.Vector3().fromArray(vertices,3*id);
    for (const [u,v] of edges.values()) {
      const a=top(u), b=top(v);
      const side=b.clone().sub(a).cross(flat ? new T3.Vector3(0,1,0) : a.clone().add(b)).normalize();
      for (const id of [u,v]) {
        if (!outward.has(id)) outward.set(id,new T3.Vector3());
        outward.get(id).add(side);
      }
    }
    const rings=new Map();
    for (const [id,side] of outward) {
      const a=top(id), ring=[id];
      side.normalize();
      for(let step=1;step<6;step++) {
        const angle=Math.PI*step/6;
        const inset=halfThickness*(1-Math.cos(angle));
        const p=flat ? a.clone().setY(a.y-inset) : a.clone().multiplyScalar(1-inset);
        p.addScaledVector(side,halfThickness*(flat ? 1 : a.length())*Math.sin(angle));
        ring.push(vertices.length/3);
        vertices.push(p.x,p.y,p.z);
      }
      ring.push(id+1);
      rings.set(id,ring);
    }
    for (const [u,v] of edges.values()) {
      const a=rings.get(u), b=rings.get(v);
      for(let j=0;j<a.length-1;j++) indices.push(b[j],a[j],a[j+1],b[j],a[j+1],b[j+1]);
    }
    const geo=new T3.BufferGeometry();
    geo.setAttribute('position',new T3.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  function releaseSnow(crown,faces,points,settledPoints) {
    const geometry=makeSnowSlab(faces,new T3.Float32BufferAttribute(points,3));
    const middle=geometry.boundingSphere.center.clone();
    geometry.translate(-middle.x,-middle.y,-middle.z);
    const curled=makeSnowSlab(faces,new T3.Float32BufferAttribute(settledPoints,3),.023);
    curled.translate(-middle.x,-middle.y,-middle.z);
    geometry.morphAttributes.position=[curled.attributes.position];
    geometry.morphAttributes.normal=[curled.attributes.normal];
    geometry.computeBoundingSphere();
    const slab=new T3.Mesh(geometry,fallingSnowMaterial);
    slab.raycast=()=>{};
    slab.position.copy(middle);
    const pivot=new T3.Group();
    crown.parent.add(pivot);
    pivot.add(slab);
    const axis=new T3.Vector3(middle.z,0,-middle.x);
    if(axis.lengthSq()<.0025) axis.set(1,0,0);
    axis.normalize();
    const travel=Math.max(.24,1.55-Math.atan2(Math.hypot(middle.x,middle.z),middle.y));
    fallingTreeSnow.push({crown,pivot,slab,axis,travel,angle:0,speed:.35,velocity:new T3.Vector3()});
  }

  function shedLastCap(crown,state) {
    const faces=[],points=[],settled=[];
    const mean=state.hem.reduce((sum,h)=>sum+h,0)/crownSegments;
    function add(column,depth,outline) {
      const p=pointOnCap(column,depth*outline,previousSnow);
      points.push(p.x,p.y,p.z);
      const q=pointOnCap(column,depth*mean,previousSnow);
      settled.push(q.x,q.y,q.z);
    }
    add(0,0,0);
    for(let row=1;row<=crownRows;row++) {
      for(let col=0;col<crownSegments;col++) {
        add(col,row/crownRows,state.hem[col]);
        const a=1+(row-1)*crownSegments+col;
        const b=1+(row-1)*crownSegments+(col+1)%crownSegments;
        if(row===1) faces.push(0,a,b);
        else faces.push(a-crownSegments,a,b-crownSegments,b-crownSegments,a,b);
      }
    }
    state.hem.fill(0);
    state.refill=0;
    crown.visible=false;
    releaseSnow(crown,faces,points,settled);
  }
  function shakeTree(tree) {
    const crown = crowns[trees.indexOf(tree)];
    if (!crown?.visible || fallingTreeSnow.some(piece=>piece.crown===crown)) return;
    const view = crown.worldToLocal(cam.getWorldPosition(new T3.Vector3()));
    const facing = Math.round(Math.atan2(view.z,-view.x)*crownSegments/(2*Math.PI));
    const state=shedCaps.get(crown) || {hem:new Float32Array(crownSegments).fill(1),refill:0};
    const halfWidth=14, rows=4;
    const fullest=Math.max(...state.hem);
    if(fullest<=.58 && shedCaps.has(crown)) {
      shedLastCap(crown,state);
      return;
    }
    // Prefer the nearest substantial patch in front of the player.
    const offsets=Array.from({length:crownSegments},(_,i)=>
      i%2 ? (i+1)/2 : -i/2).filter(offset=>state.hem[wrap(facing+offset,crownSegments)]>=fullest-.045);
    for (const offset of offsets) {
      const center=facing+offset;
      const column=k=>wrap(center+k,crownSegments);
      const points=[], settledPoints=[], faces=[], grid=[];
      const lipDepth=state.hem[column(0)];
      for (let k=-halfWidth;k<=halfWidth;k++) {
        const col=column(k), outer=state.hem[col];
        // A shared elliptical cut gives the released piece fuller, rounded shoulders.
        const u=k/halfWidth;
        // Zero slope and curvature at both joins, even after overlapping shakes.
        const depth=.53*(1-u*u)**3;
        const inner=outer*(1-depth);
        const row=[];
        for (let j=0;j<=rows;j++) {
          if (Math.abs(k)===halfWidth && j>0) {row.push(row[0]);continue;}
          const p=pointOnCap(col,inner+(outer-inner)*j/rows,previousSnow);
          row.push(points.length/3);
          points.push(p.x,p.y,p.z);
          // Sample an oval at equal angular intervals, including the two rounded ends.
          const angle=(u+1)*Math.PI/2;
          const along=-Math.cos(angle), across=(2*j/rows-1)*Math.sin(angle);
          const curled=pointOnCap(center+.79*halfWidth*along,
            lipDepth*(.76+.035*along+.25*across),previousSnow);
          settledPoints.push(curled.x,curled.y,curled.z);
        }
        grid.push(row);
        state.hem[col]=inner;
      }
      for(let i=0;i<grid.length-1;i++) for(let j=0;j<rows;j++) {
        const a=grid[i][j], b=grid[i][j+1], c=grid[i+1][j], d=grid[i+1][j+1];
        if(a!==b) faces.push(a,b,c);
        if(c!==d) faces.push(c,b,d);
      }
      if (crown.geometry===cap) {
        crown.geometry=new T3.SphereGeometry(1,crownSegments,crownRows+5,0,2*Math.PI,0,Math.PI/2);
        crown.geometry.userData.roundHem=true;
      }
      shapeCap(crown.geometry,previousSnow,state.hem);
      state.refill=0;
      shedCaps.set(crown,state);
      releaseSnow(crown,faces,points,settledPoints);
      return;
    }
  }
  const treeSnowBanks=[];
  const settleSeconds=10;
  // Draw the wind drifts and fallen snow on the same grid. Keep a halo
  // around each tile so smoothing and normals agree at shared edges.
  const tiles=new Map(), cells=48, gridStep=1/8, span=cells*gridStep;
  const pad=5, stride=cells+1+2*pad;
  function markArea(x,z,r,rz=r) {
    for(let j=Math.floor((z-rz)/span);j<=Math.floor((z+rz)/span);j++) {
      for(let i=Math.floor((x-r)/span);i<=Math.floor((x+r)/span);i++) {
        const key=i+','+j;
        let tile=tiles.get(key);
        if(!tile) {
          tile={x:i*span,z:j*span,base:new Float32Array(stride*stride),cover:-1};
          tiles.set(key,tile);
        }
        tile.dirty=true;
      }
    }
  }
  const temp=new Float32Array(stride*stride),values=new Float32Array(stride*stride);
  function blur(data) {
    for(let k=1;k<data.length-1;k++) temp[k]=(data[k-1]+2*data[k]+data[k+1])*.25;
    for(let k=stride;k<data.length-stride;k++) data[k]=(temp[k-stride]+2*temp[k]+temp[k+stride])*.25;
  }
  // Sample the original irregular drift triangles only when cover changes.
  function rebuildBase(tile) {
    const {base}=tile;
    base.fill(0);
    for(const patch of patches) {
      const {visible,x,z,dx,dz,points,indices}=patch;
      if(!visible || Math.abs(tile.x+span/2-x)>span/2+dx ||
          Math.abs(tile.z+span/2-z)>span/2+dz) continue;
      for(let f=0;f<indices.length;f+=3) {
        const a=points[indices[f]],b=points[indices[f+1]],c=points[indices[f+2]];
        const ax=(a.x-tile.x)/gridStep+pad, az=(a.z-tile.z)/gridStep+pad;
        const bx=(b.x-a.x)/gridStep,bz=(b.z-a.z)/gridStep,cx=(c.x-a.x)/gridStep,cz=(c.z-a.z)/gridStep;
        const det=bx*cz-bz*cx;
        if(Math.abs(det)<1e-9) continue;
        const left=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx)));
        const right=Math.min(stride-1,ax+Math.max(0,bx,cx));
        const bottom=Math.min(stride-1,az+Math.max(0,bz,cz));
        for(let j=Math.max(0,Math.ceil(az+Math.min(0,bz,cz)));j<=bottom;j++) {
          for(let i=left;i<=right;i++) {
            const u=((i-ax)*cz-(j-az)*cx)/det,v=((j-az)*bx-(i-ax)*bz)/det;
            if(u<-.00001 || v<-.00001 || u+v>1.00001) continue;
            const k=j*stride+i;
            base[k]=Math.max(base[k],a.y+(b.y-a.y)*u+(c.y-a.y)*v+.018);
          }
        }
      }
    }
    // Feather steep edges into the surrounding snow before deposits are added.
    blur(base);blur(base);
    tile.cover=previousSnow;
  }
  function addTreeBank(x,z,mass,age=0) {
    if(!trees.some(({g})=>Math.hypot(g.position.x-x,g.position.z-z)<5)) return;
    let nearest=null, distance=Infinity;
    for(const bank of treeSnowBanks) {
      const d=Math.hypot(x-bank.x,z-bank.z);
      if(d<distance) {distance=d; nearest=bank;}
    }
    if(nearest && (distance<.32 || treeSnowBanks.length>=96)) {
      const total=nearest.mass+mass;
      nearest.age=(nearest.age*nearest.mass+age*mass)/total;
      nearest.mass=Math.min(2.5,total);
      markArea(nearest.x,nearest.z,5);
    } else {
      treeSnowBanks.push({x,z,mass,age});
      markArea(x,z,5);
    }
  }
  const indices=new Uint16Array(cells*cells*6);
  function rebuildTile(tile) {
    if(tile.cover!==previousSnow) rebuildBase(tile);
    values.set(tile.base);
    for(const {x,z,mass,age} of treeSnowBanks) {
      const spread=T3.MathUtils.smoothstep(age,0,settleSeconds);
      const radius=Math.sqrt(mass);
      const width=(.10+radius*1.28)*(1+spread*.95), depth=width*.84;
      const cx=(x-tile.x)/gridStep+pad,cz=(z-tile.z)/gridStep+pad;
      const peak=radius*(.31-.22*spread)+.018;
      for(let j=Math.max(0,Math.ceil(cz-depth/gridStep));j<=Math.min(stride-1,cz+depth/gridStep);j++) {
        for(let i=Math.max(0,Math.ceil(cx-width/gridStep));i<=Math.min(stride-1,cx+width/gridStep);i++) {
          const d=((i-cx)*gridStep/width)**2+((j-cz)*gridStep/depth)**2;
          if(d>=1) continue;
          const k=j*stride+i;
          const h=peak*(1-d)**2;
          // New powder follows the slope. As it compacts, fill the hollows
          // rather than drawing a second rim on the existing white surface.
          values[k]+=h*(1-spread*.85*T3.MathUtils.smoothstep(values[k],0,.17));
        }
      }
    }
    blur(values);
    // Skip bare cells so a small snow patch does not draw an entire tile.
    let count=0;
    for(let j=0;j<cells;j++) for(let i=0;i<cells;i++) {
      const k=(j+pad)*stride+i+pad;
      if(Math.max(values[k],values[k+1],values[k+stride],values[k+stride+1])<=.018) continue;
      const a=j*(cells+1)+i,b=a+cells+1;
      indices[count++]=a;indices[count++]=b;indices[count++]=a+1;
      indices[count++]=b;indices[count++]=b+1;indices[count++]=a+1;
    }
    if(!count) {
      if(tile.mesh) tile.mesh.visible=false;
      return;
    }
    if(!tile.mesh) {
      const geo=new T3.PlaneGeometry(span,span,cells,cells);
      geo.rotateX(-Math.PI/2);
      tile.mesh=snowMesh(group,geo,driftIce);
      tile.mesh.position.set(tile.x+span/2,0,tile.z+span/2);
    }
    const geo=tile.mesh.geometry;
    geo.index.array.set(indices.subarray(0,count));
    geo.index.needsUpdate=true;
    geo.setDrawRange(0,count);
    const {position,normal}=geo.attributes;
    for(let j=0;j<=cells;j++) for(let i=0;i<=cells;i++) {
      const k=(j+pad)*stride+i+pad, v=j*(cells+1)+i;
      const h=values[k],dx=values[k-1]-values[k+1],dz=values[k-stride]-values[k+stride];
      // Match the flat snow normal at contact without moving the surface
      // used by footprints, falling clumps and ball bounces.
      const taper=T3.MathUtils.smoothstep(h,.018,.16);
      const len=Math.sqrt((dx*dx+dz*dz)*taper*taper+4*gridStep*gridStep);
      position.setY(v,h-.018);
      normal.setXYZ(v,dx*taper/len,2*gridStep/len,dz*taper/len);
    }
    position.needsUpdate=normal.needsUpdate=true;
    tile.mesh.geometry.computeBoundingSphere();
    tile.mesh.visible=true;
    tile.surface ||= new Float32Array(stride*stride);
    tile.surface.set(values);
  }
  function snowHeight(x,z) {
    const tile=tiles.get(Math.floor(x/span)+','+Math.floor(z/span));
    if(!tile?.mesh?.visible) return thinSnow(x,z);
    const u=(x-tile.x)/gridStep,v=(z-tile.z)/gridStep;
    const i=Math.floor(u),j=Math.floor(v),k=(j+pad)*stride+i+pad;
    const h=tile.surface;
    const row=n=>h[n]+(h[n+1]-h[n])*(u-i);
    return Math.max(thinSnow(x,z),row(k)*(1-v+j)+row(k+stride)*(v-j)-.018);
  }
  let fieldTimer=0;
  function settleTreeBanks(dt,lostCover) {
    fieldTimer-=dt;
    for(let i=treeSnowBanks.length-1;i>=0;i--) {
      const bank=treeSnowBanks[i];
      if(bank.age<settleSeconds || lostCover>0) markArea(bank.x,bank.z,1+2.6*Math.sqrt(bank.mass));
      bank.age=Math.min(settleSeconds,bank.age+dt);
      bank.mass=Math.max(0,bank.mass-lostCover*2);
      if(bank.mass===0 || version.value<=0) treeSnowBanks.splice(i,1);
    }
    if(!tiles.size || (fieldTimer>0 && version.value>0)) return;
    for(const [key,tile] of tiles) {
      if(!tile.dirty) continue;
      rebuildTile(tile);
      tile.dirty=false;
      if(!tile.mesh?.visible) {
        if(tile.mesh) {group.remove(tile.mesh);tile.mesh.geometry.dispose();}
        tiles.delete(key);
      }
    }
    fieldTimer=1/15;
  }
  function stepTreeSnow(dt) {
    for (let i=fallingTreeSnow.length-1;i>=0;i--) {
      const p=fallingTreeSnow[i];
      if (p.pivot) {
        p.speed+=2.5*dt;
        p.angle=Math.min(p.travel,p.angle+p.speed*dt);
        p.pivot.quaternion.setFromAxisAngle(p.axis,p.angle);
        if (p.slab.morphTargetInfluences) {
          p.slab.morphTargetInfluences[0]=T3.MathUtils.smoothstep(p.angle,0,.17);
        }
        if (p.angle>=p.travel) {
          const radial=p.slab.position.clone().applyQuaternion(p.pivot.quaternion);
          p.velocity.crossVectors(p.axis,radial).transformDirection(p.crown.matrixWorld)
            .multiplyScalar(radial.length()*p.speed);
          group.attach(p.slab);
          p.pivot.parent.remove(p.pivot);
          p.pivot=null;
        }
      } else {
        p.velocity.y-=5*dt;
        p.slab.position.addScaledVector(p.velocity,dt);
        if (p.slab.position.y<= (p.slab.morphTargetInfluences ? Math.max(.022,snowHeight(p.slab.position.x,p.slab.position.z))+.05 : .05)) {
          if (p.slab.morphTargetInfluences && version.value>0) {
            const radius=p.slab.geometry.boundingSphere.radius;
            addTreeBank(p.slab.position.x,p.slab.position.z,Math.max(.035,radius*radius*.43));
          }
          group.remove(p.slab);
          p.slab.geometry.dispose();
          fallingTreeSnow.splice(i,1);
        }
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
    const original=hill.material.color.clone(), granite=new T3.Color(0xa5b0cf);
    snowForms.push(amount => {
      mesh.visible=amount>0;
      mesh.scale.setScalar(2.32*Math.sqrt(T3.MathUtils.smoothstep(amount,0,.75)));
      hill.material.color.copy(original).lerp(granite,T3.MathUtils.smoothstep(amount,0,.32));
    });
  });

  // Broad windward shoulders slope into a thin, irregular tongue.
  function drift(x,z,rx,rz,height,angle,start,sides,seed) {
    const vertices=[new T3.Vector3(-.23,1,.09)], faces=[];
    for(const [ring,y] of [[.28,.97],[.52,.85],[.72,.64],[.86,.40],[.95,.16],[1,0]]) {
      for(let i=0;i<sides;i++){
        const a=i*2*Math.PI/sides;
        const outline=1+.13*Math.sin(3*a+seed)+.09*Math.cos(2*a-seed)+.055*Math.sin(5*a+.7*seed);
        vertices.push(new T3.Vector3(Math.cos(a)*ring*outline-.23*(1-ring),y*(1+.11*Math.sin(a+seed)),
          Math.sin(a)*ring*outline+.09*(1-ring)));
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
    const patch={x,z,indices:faces,points:vertices.map(()=>new T3.Vector3())};
    const rotation=new T3.Matrix4().makeRotationY(angle);
    const scale=new T3.Vector3(rx,height,rz);
    let dx=0,dz=0;
    for(const v of vertices) {
      v.multiply(scale).applyMatrix4(rotation);
      dx=Math.max(dx,Math.abs(v.x));
      dz=Math.max(dz,Math.abs(v.z));
    }
    patches.push(patch);
    snowForms.push(amount=>{
      const size=Math.sqrt(Math.max(0,(amount-start)/(1-start)));
      patch.visible=size>0;
      if(!patch.visible) return;
      patch.dx=dx*size+pad*gridStep;
      patch.dz=dz*size+pad*gridStep;
      patch.points.forEach((p,i)=>p.set(x,.034,z).addScaledVector(vertices[i],size));
      markArea(x,z,patch.dx,patch.dz);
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

  // Bake a fixed, world-space field once. R = snow onset, G = relief,
  // B = distance from the water. The same field follows the beach on both banks.
  const sea=sc.children.find(o=>o.userData.seaSurface);
  const shoreline={value:0}, snowmanSpot=new T3.Vector2(31,44);
  const radius=ground.geometry.parameters.radius, mapSize=512, spacing=2*radius/mapSize;
  function buildField() {
    const pixels=new Uint8Array(mapSize*mapSize*4);
    const random=new Float32Array(128*128);
    let seed=24713;
    for(let i=0;i<random.length;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      random[i]=seed/4294967296-.5;
    }
    const sample=(x,z)=>random[(x&127)+((z&127)<<7)];
    function noise(x,z) {
      const i=Math.floor(x),j=Math.floor(z);
      let u=x-i,v=z-j;
      u*=u*(3-2*u);v*=v*(3-2*v);
      return (1-v)*(sample(i,j)*(1-u)+sample(i+1,j)*u)+v*(sample(i,j+1)*(1-u)+sample(i+1,j+1)*u);
    }
    // The ocean is a strip of paired shore vertices. Sample those exact edges
    // instead of duplicating the inlet shape or treating the coast as a line.
    const edge=sea?.geometry.attributes.position;
    // Close to the water use the nearest point on either shore, including
    // the curved end of the inlet, so the width stays even through bends.
    function clearance(x,z,k) {
      if(!edge || x>edge.getX(0)+6)return 6;
      let best=36;
      for(let a=Math.max(0,k-16);a+3<edge.count && edge.getX(a)>=x-6;a+=2) {
        for(let side=0;side<2;side++) {
          const n=a+side, px=edge.getX(n),pz=edge.getZ(n);
          const dx=edge.getX(n+2)-px,dz=edge.getZ(n+2)-pz;
          const t=T3.MathUtils.clamp(((x-px)*dx+(z-pz)*dz)/(dx*dx+dz*dz),0,1);
          best=Math.min(best,(x-px-t*dx)**2+(z-pz-t*dz)**2);
        }
      }
      return Math.sqrt(best);
    }
    let k=0;
    for(let i=mapSize-1;i>=0;i--) {
      const x=(i+.5)*spacing-radius;
      let lo=0,hi=0;
      if(edge) {
        while(k+4<edge.count && edge.getX(k+2)>x)k+=2;
        const dx=edge.getX(k)-edge.getX(k+2);
        const t=T3.MathUtils.clamp((edge.getX(k)-x)/dx,0,1);
        lo=T3.MathUtils.lerp(edge.getZ(k),edge.getZ(k+2),t);
        hi=T3.MathUtils.lerp(edge.getZ(k+1),edge.getZ(k+3),t);
      }
      for(let j=0;j<mapSize;j++) {
        const z=(j+.5)*spacing-radius, idx=(j*mapSize+i)*4;
        const u=x+.32*z+noise(x*.074,z*.069)*6;
        const v=z-.32*x+noise(z*.065,x*.081)*5;
        const broad=noise(u*.048,v*.078), mid=noise(u*.14,v*.23);
        const fine=noise(u*.46,v*.61);
        // The first dusting settles in pockets. Even light snowfall eventually
        // joins them, leaving heavier snow to build depth rather than paint gaps.
        let onset=.125+.20*broad+.12*mid+.058*fine+.018*noise(x*1.2,z*1.2);
        // A sheltered patch beneath the snowman.
        const r2=(x-snowmanSpot.x)**2+(z-snowmanSpot.y)**2;
        onset=Math.min(onset,.035+.021*r2+.05*fine);
        pixels[idx]=255*T3.MathUtils.clamp(onset,.04,.90);
        pixels[idx+1]=255*T3.MathUtils.clamp(.52-.52*broad-.35*mid+.15*fine,0,1);
        const outside=Math.max(lo-z,z-hi);
        const inWater=edge && x<=edge.getX(0) && outside<=0;
        const distance=inWater?0:outside>14?6:clearance(x,z,k);
        pixels[idx+2]=255*T3.MathUtils.smoothstep(distance,1.4,4.3+mid+fine*.6);
        pixels[idx+3]=255*(.5+sample(i,j));
      }
    }
    const texture=new T3.DataTexture(pixels,mapSize,mapSize,T3.RGBAFormat);
    texture.magFilter=texture.minFilter=T3.LinearFilter;
    texture.needsUpdate=true;
    return texture;
  }
  const snowField=buildField();
  const daylightTint=new T3.Color(), skyTint=new T3.Color(), lightDirection=new T3.Vector3();
  // Project silhouettes onto the same world coordinates as the snow. This
  // avoids per-object shadow draws, on the uneven ground.
  const shadeCanvas=document.createElement('canvas');
  shadeCanvas.width=shadeCanvas.height=1024;
  const shadePen=shadeCanvas.getContext('2d');
  const winterShade=new T3.CanvasTexture(shadeCanvas);
  winterShade.flipY=false;
  winterShade.generateMipmaps=false;
  winterShade.minFilter=T3.LinearFilter;
  let lastSunX=Infinity,lastSunZ=Infinity,lastSnow=-1;
  function castWinterShadows(amount) {
    if(amount<=0)return;
    const light=sunL.position, stretch=1/Math.max(12,light.y);
    const sx=-light.x*stretch,sz=-light.z*stretch;
    const strength=Math.min(.17,amount);
    if(Math.abs(sx-lastSunX)+Math.abs(sz-lastSunZ)<.035 && lastSnow===strength)return;
    lastSunX=sx;lastSunZ=sz;lastSnow=strength;
    const px=shadeCanvas.width/240;
    shadePen.setTransform(px,0,0,px,px*120,px*120);
    shadePen.clearRect(-120,-120,240,240);
    shadePen.fillStyle='#000';
    shadePen.globalAlpha=T3.MathUtils.smoothstep(amount,0,.12);
    function oval(x,z,rx,rz) {
      shadePen.beginPath();shadePen.ellipse(x,z,rx,rz,0,0,Math.PI*2);shadePen.fill();
    }
    for(const {g} of trees) {
      const {x,z}=g.position;
      oval(x+sx*2.5,z+sz*2.5,1.26,1.26);
      shadePen.beginPath();shadePen.moveTo(x,z);shadePen.lineTo(x+sx*2.5,z+sz*2.5);
      shadePen.lineWidth=.34;shadePen.stroke();
      oval(x,z,.46,.40);
    }
    const size=T3.MathUtils.smoothstep(amount,.035,.17);
    for(const [y,r] of [[.88,1.04],[2.15,.73],[2.93,.38]]) {
      oval(snowmanSpot.x+sx*y*size,snowmanSpot.y+sz*y*size,r*size,r*size);
    }
    winterShade.needsUpdate=true;
  }
  function shadeSnowBanks(shader) {
    shader.uniforms.winterShade={value:winterShade};
    shader.vertexShader='varying vec2 bankUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n bankUV=(modelMatrix*vec4(position,1.)).xz/240.+.5;');
    shader.fragmentShader='varying vec2 bankUV; uniform sampler2D winterShade;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb*=1.-vec3(.20,.15,.065)*texture2D(winterShade,bankUV).a;');
  }

  const lightBank=bankIce.onBeforeCompile;
  bankIce.onBeforeCompile=shader=>{
    lightBank(shader);
    shadeSnowBanks(shader);
  };
  driftIce.onBeforeCompile=bankIce.onBeforeCompile;
  driftIce.customProgramCacheKey=bankIce.customProgramCacheKey=()=> 'winter-banks-v3';
  function blanket(material) {
    const sand=material.isMeshBasicMaterial;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{winterCover:version,winterMoon:moonFill,twilight,bankTint:{value:bankIce.color},winterShade:{value:winterShade},daylightTint:{value:daylightTint},skyTint:{value:skyTint},lightDirection:{value:lightDirection},
        sand:{value:sand?1:0},snowmanSpot:{value:snowmanSpot},snowField:{value:snowField},islandSize:{value:radius*2},shoreline});
      shader.vertexShader='varying vec3 snowNormal; varying vec2 snowXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n snowXZ=(modelMatrix*vec4(position,1.)).xz; snowNormal=inverseTransformDirection(normalMatrix*normal,viewMatrix);');
      shader.fragmentShader='varying vec2 snowXZ; uniform float winterCover,winterMoon,twilight,shoreline,islandSize,sand; uniform sampler2D snowField,winterShade; uniform vec3 bankTint,daylightTint,skyTint,lightDirection; varying vec3 snowNormal; uniform vec2 snowmanSpot;\n'+snowFillGLSL+
        shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          vec3 field=texture2D(snowField,snowXZ/islandSize+.5).rgb;
          float dry=mix(1.,field.b,shoreline);
          float fine=texture2D(snowField,fract(snowXZ/113.)).a-.5;
          float depth=winterCover-field.r+fine*.009;
          float cover=smoothstep(-.025,.035,depth)*smoothstep(0.,.055,winterCover)*dry;
          vec3 base=mix(diffuseColor.rgb,vec3(.40,.50,.54),smoothstep(0.,.85,winterCover)*(1.-.72*sand));
          // Noise drives where snow settles, not the colour of settled powder.
          float canopyShade=texture2D(winterShade,snowXZ/240.+.5).a;
          vec3 frost=bankTint*(1.-vec3(.20,.15,.065)*canopyShade);
          vec3 up=sand>.5 ? vec3(0.,1.,0.) : normalize(snowNormal);
          frost*=skyTint+daylightTint*max(0.,dot(up,lightDirection))+snowFill(up.y);
          float shadow=1.-.25*(1.-smoothstep(.50,1.39,length(snowXZ-snowmanSpot)))*smoothstep(.04,.15,winterCover);
          diffuseColor.rgb=base;`)
        .replace('#include <tonemapping_fragment>',
          'gl_FragColor.rgb=mix(gl_FragColor.rgb,frost*shadow,cover);\n#include <tonemapping_fragment>');
    };
    material.customProgramCacheKey=()=> 'island-blanket-v2';
    material.needsUpdate=true;
  }
  blanket(ground.material);
  // Broad wind drifts outside the detailed court grid. Keep only the filled
  // cells in one mesh, and grow them by moving the snow line through it.
  const reliefStep=spacing*2, reliefSize=mapSize/2;
  const heights=new Float32Array(reliefSize*reliefSize);
  const diagonal=new Uint8Array(heights.length);
  const relief=new T3.BufferGeometry();
  const reliefPoints=new Float32Array(heights.length*3), reliefFaces=[];
  const profile=snowField.image.data;
  for(let j=0;j<reliefSize;j++) for(let i=0;i<reliefSize;i++) {
    const x=(2*i+.5)*spacing-radius,z=(2*j+.5)*spacing-radius;
    const n=j*reliefSize+i, t=8*(j*mapSize+i), r=Math.hypot(x,z);
    let height=0;
    if(r>24 && r<147 && profile[t+2]===255) {
      const a=(profile[t]*4+profile[t-8]+profile[t+8]+profile[t-8*mapSize]+profile[t+8*mapSize])/2040;
      const fade=T3.MathUtils.smoothstep(r,24,37)*(1-T3.MathUtils.smoothstep(r,137,147));
      const bank=T3.MathUtils.smoothstep(.176-a,0,.15);
      // Taper the relief over several samples before it reaches the wet edge.
      let shore=0;
      for(let dz=-6;dz<=6;dz+=3)for(let dx=-6;dx<=6;dx+=3)
        shore+=profile[t+4*(dz*mapSize+dx)+2];
      const slope=T3.MathUtils.smoothstep(shore/(25*255),.76,1);
      height=fade*slope*(.06+bank*(.53+.48*profile[t+1]/255));
    }
    heights[n]=height;
    reliefPoints[n*3]=x;reliefPoints[n*3+1]=height;reliefPoints[n*3+2]=z;
    if(i && j && Math.max(height,heights[n-1],heights[n-reliefSize],heights[n-reliefSize-1])>.06) {
      const corner=n-reliefSize-1;
      // Split each quad along its gentler diagonal, including for footprints.
      diagonal[corner]=Math.abs(heights[corner]-height)>Math.abs(heights[n-1]-heights[n-reliefSize]);
      if(diagonal[corner])reliefFaces.push(corner,n-1,n-reliefSize,n-reliefSize,n-1,n);
      else reliefFaces.push(corner,n-1,n,corner,n,n-reliefSize);
    }
  }
  relief.setIndex(reliefFaces);
  reliefFaces.length=0;
  relief.setAttribute('position',new T3.BufferAttribute(reliefPoints,3));
  // Rounded drifts use shared vertices, like the snow beneath the trees.
  relief.computeVertexNormals();
  const ridges=snowMesh(group,relief,ground.material);
  ridges.name='island-drifts';
  snowForms.push(amount=>{
    ridges.visible=amount>.03;
    ridges.scale.y=T3.MathUtils.smoothstep(amount,.03,.68);
    ridges.position.y=-.065;
  });
  function ridgeHeight(x,z) {
    if(!ridges.visible)return 0;
    const u=(x+radius)/reliefStep-.25,v=(z+radius)/reliefStep-.25;
    const i=Math.floor(u),j=Math.floor(v),n=j*reliefSize+i;
    if(i<0 || j<0 || i>=reliefSize-1 || j>=reliefSize-1)return 0;
    const a=u-i,b=v-j;
    const A=heights[n], B=heights[n+1], C=heights[n+reliefSize], D=heights[n+reliefSize+1];
    let h;
    if(diagonal[n])h=a+b<1 ? A*(1-a-b)+B*a+C*b : D*(a+b-1)+B*(1-b)+C*(1-a);
    else h=A*(1-Math.max(a,b))+D*Math.min(a,b)+(a>b ? B*(a-b) : C*(b-a));
    return Math.max(0,h*ridges.scale.y+ridges.position.y);
  }
  function thinSnow(x,z) {
    if(previousSnow<=0 || Math.abs(x)<12 && Math.abs(z)<7.5 || x*x+z*z>radius*radius)return 0;
    const i=Math.min(mapSize-1,Math.floor((x+radius)/spacing)),j=Math.min(mapSize-1,Math.floor((z+radius)/spacing));
    const index=(i+j*mapSize)*4, data=snowField.image.data;
    const layer=previousSnow>data[index]/255 && (!shoreline.value || data[index+2]>128) ? .004 : 0;
    return Math.max(layer,ridgeHeight(x,z));
  }
  // Two rounded snowballs and a soft bent cap, facing the path from the court.
  function makeSnowman() {
    const figure=new T3.Group();
    figure.name='island-snowman';
    figure.position.set(snowmanSpot.x,0,snowmanSpot.y);
    figure.rotation.y=Math.atan2(-85,-42);
    group.add(figure);
    const red=snowMaterial(0xd33d42), green=snowMaterial(0x439559);
    const snowWhite=snowMaterial(0xf7fbff), wood=snowMaterial(0x593e37);
    const coal=snowMaterial(0x382b29),carrot=snowMaterial(0xff942e);
    function mesh(parent,geometry,material,x=0,y=0,z=0) {
      const m=new T3.Mesh(geometry,material);
      m.position.set(x,y,z);m.raycast=()=>{};parent.add(m);return m;
    }
    const sphere=new T3.SphereGeometry(1,24,16);
    function oval(parent,mat,x,y,z,rx,ry=rx,rz=rx) {
      const m=mesh(parent,sphere,mat,x,y,z);
      m.scale.set(rx,ry,rz);return m;
    }

    oval(figure,snowWhite,0,.88,0,1.03,1.015,.98);
    const head=new T3.Group();
    head.position.set(-.04,2.11,.015);head.rotation.z=.08;figure.add(head);
    oval(head,snowWhite,0,0,0,.665,.66,.66);
    for(const side of [-1,1]) {
      oval(head,coal,.237*side,.112,.612,.058,.057,.045);
      oval(head,ice,.237*side-.013,.13,.652,.012);
      const arm=new T3.CatmullRomCurve3([[.73,1.35,0],[1.04,1.51,.03],[1.26,1.85,.06],[1.33,2.13,.06]]
        .map(([x,y,z])=>new T3.Vector3(x*side,y+(side*.1)*(x-.73)*2,z)));
      mesh(figure,new T3.TubeGeometry(arm,10,.024,7,false),wood);
      const wrist=arm.getPoint(1);
      for(const angle of [-.68,0,.69]){
        const end=wrist.clone().add(new T3.Vector3(Math.sin(angle)*.17,Math.cos(angle)*.19,.025));
        mesh(figure,new T3.TubeGeometry(new T3.LineCurve3(wrist,end),1,.017,6,false),wood);
      }
    }
    const nose=mesh(head,new T3.CylinderGeometry(.021,.101,.31,12),carrot,-.037,-.038,.782);
    nose.quaternion.setFromUnitVectors(new T3.Vector3(0,1,0),new T3.Vector3(-.22,-.20,1).normalize());
    // Each ring is [height, x offset, radius, depth]. Stripe colours share a draw call.
    function knit(parent,rings,striped=false) {
      const geometry=new T3.BufferGeometry(),points=[],colors=[],segments=48;
      const vertex=(r,i,c)=>{
        const [y,x,rx,rz]=rings[r],a=i*2*Math.PI/segments;
        points.push(x+rx*Math.sin(a),y,rz*Math.cos(a));colors.push(c.r,c.g,c.b);
      };
      for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){
        const c=(striped && (i+1)%4===0?green:red).color;
        vertex(j,i,c);vertex(j,i+1,c);vertex(j+1,i,c);
        vertex(j,i+1,c);vertex(j+1,i+1,c);vertex(j+1,i,c);
      }
      geometry.setAttribute('position',new T3.Float32BufferAttribute(points,3));
      geometry.setAttribute('color',new T3.Float32BufferAttribute(colors,3));
      geometry.computeVertexNormals();
      return mesh(parent,geometry,snowMaterial(0xffffff,true));
    }
    knit(head,[[.50,0,.525,.52],[.64,-.024,.5,.47],[.82,-.107,.434,.38],
      [.98,-.23,.32,.292],[1.09,-.374,.197,.18],[1.125,-.535,.052,.052]]);
    oval(head,green,0,.535,0,.584,.132,.57);
    oval(head,green,-.568,1.127,0,.166);
    const collar=knit(figure,[[1.34,0,.76,.78],[1.39,0,.881,.886],[1.49,0,.894,.873],
      [1.71,0,.751,.753],[1.805,0,.68,.677],[1.825,0,.51,.52]],true);
    collar.rotation.z=.058;collar.position.x=.075;
    const tail=new T3.Group();tail.position.set(-.39,1.45,.802);
    tail.rotation.z=-.19;tail.rotation.x=-.185;figure.add(tail);
    oval(tail,red,0,-.219,0,.231,.384,.103);
    for(const y of [-.172,-.395]){
      const band=oval(tail,green,0,y,.025,.222,.049,.09);
      band.rotation.z=-.22;
    }
    snowForms.push(amount=>{
      const size=T3.MathUtils.smoothstep(amount,.035,.17);
      figure.visible=size>0;
      figure.scale.setScalar(size);
      figure.position.y=ridgeHeight(snowmanSpot.x,snowmanSpot.y);
    });
  }
  makeSnowman();
  // A thin, scalloped layer in mat coordinates, independent of camera and court position.
  const prop=id=>sc.children.find(o=>o.userData.worldItem===id);
  const matRoot=prop('picnic');
  const picnicProps=['glass','champagne','basket'].map(prop);
  let lastPicnic=-1, updateMat, matHeight;
  if(matRoot) {
    const rug=matRoot.children.find(o=>o.userData.snowSurface);
    const {width,height}=rug.children[0].geometry.parameters;
    const geo=new T3.PlaneGeometry(width,height,90,66);
    geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position;
    const colors=new T3.BufferAttribute(new Float32Array(pos.count*3),3);
    geo.setAttribute('color',colors);
    const layer=snowMesh(matRoot,geo,bankIce);
    layer.position.y=rug.children[0].position.y;
    matHeight=(x,z)=>{
      if(Math.abs(x)>width/2 || Math.abs(z)>height/2)return null;
      const {widthSegments:n,heightSegments:m}=geo.parameters;
      const index=Math.round((z/height+.5)*m)*(n+1)+Math.round((x/width+.5)*n);
      return layer.position.y+(layer.visible?Math.max(0,pos.getY(index)):0);
    };
    const samples=[];
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i),z=pos.getZ(i);
      const edge=Math.min(width/2-Math.abs(x),height/2-Math.abs(z));
      const time=.43+.14*Math.sin(2.1*x+.7*z)+.12*Math.cos(3.4*z-x)
        +.08*Math.sin(4*x+2.7*z)+.045*Math.cos(7*z-6*x)+.022*Math.sin(13*x+9*z)
        -.19*Math.exp(-((edge-.34)**2)/.14);
      samples.push({time,rim:T3.MathUtils.smoothstep(edge,0,.38+.14*Math.sin(3*x+4*z)),
        mask:[Math.hypot(x-.95,z-.75)-.18,Math.hypot(x-1.7,z-.35)-.19,
          Math.max(Math.abs(x+.95)-.60,Math.abs(z+.45)-.39)]});
    }
    updateMat=amount=>{
      layer.visible=amount>0;
      if(!layer.visible) return;
      for(let i=0;i<pos.count;i++) {
        const {time,rim,mask}=samples[i];
        let deposit=rim*T3.MathUtils.smoothstep(amount,time-.05,time+.22);
        for(let n=0;n<3;n++) if(picnicProps[n]?.visible)
          deposit*=T3.MathUtils.smoothstep(mask[n],-.04,.13);
        const h=deposit*(.036+.079*amount-.044*time);
        pos.setY(i,h-.012);
        const shade=.89+.11*T3.MathUtils.smoothstep(h,.009,.06);
        colors.setXYZ(i,shade,shade,Math.min(1,shade+.025));
      }
      colors.needsUpdate=pos.needsUpdate=true;
      geo.computeVertexNormals();
    };
  }
  // A closed basket shelters the food. Only the outer lid collects the
  // existing snowfall, and once tipped it has to accumulate from scratch.
  const basket=prop('basket'), lid=basket?.getObjectByName('basket-lid');
  const insideSnow={value:0};
  let lidLoad=null, stepBasket;
  if(lid) {
    const panel=lid.children[0], {width,height,depth}=panel.geometry.parameters;
    const sheet=snowMesh(lid,new T3.PlaneGeometry(width,depth,30,20),driftIce);
    sheet.name='basket-lid-snow';
    sheet.geometry.rotateX(-Math.PI/2);
    const pos=sheet.geometry.attributes.position;
    let lastLoad=-1;
    function shapeLid(load) {
      sheet.visible=load>.008;
      load=Math.round(load*240)/240;
      if(!sheet.visible || lastLoad===load)return;
      lastLoad=load;
      for(let i=0;i<pos.count;i++) {
        const x=pos.getX(i),z=pos.getZ(i);
        const rim=Math.min(width/2-Math.abs(x),depth/2-Math.abs(z));
        const edge=T3.MathUtils.smoothstep(rim,0,.085);
        const wave=.077+.010*Math.sin(12*x+7*z)+.006*Math.cos(16*z-5*x);
        const patch=T3.MathUtils.smoothstep(load,.007,.085+.033*Math.sin(x*14+z*9)+.034*Math.cos(z*17));
        pos.setY(i,height/2-.003+edge*patch*(.005+wave*Math.sqrt(load)));
      }
      pos.needsUpdate=true;
      sheet.geometry.computeVertexNormals();
      sheet.geometry.computeBoundingSphere();
    }

    // Fracture the lid cover into three broad pieces with the same rolled
    // edges as the snow on the trees. Offsets are relative to the moving sheet.
    const sections=[
      [-.35,  .00, .26,.38, -.49],
      [ .25,  .20, .32,.17,  .20],
      [ .25, -.21, .31,.16,  .52]
    ];
    const pieces=[], local=new T3.Vector3();
    function lidSlab(rx,rz,half,phase) {
      const points=[0,half*1.24,0],faces=[],n=20;
      const rounded=t=>Math.sign(t)*Math.pow(Math.abs(t),.68);
      for(let ring=0;ring<3;ring++) {
        for(let i=0;i<n;i++) {
          const a=i*2*Math.PI/n;
          const r=(ring+1)/3*(1+.06*Math.sin(3*a+phase)+.04*Math.cos(5*a-phase));
          points.push(rx*r*rounded(Math.cos(a)),half*(1.24-.24*r*r+.11*r*Math.sin(4*a+phase)),
                      rz*r*rounded(Math.sin(a)));
          const j=1+ring*n+i, next=1+ring*n+(i+1)%n;
          if(!ring) faces.push(0,next,j);
          else faces.push(j-n,next-n,j,j,next-n,next);
        }
      }
      return makeSnowSlab(faces,new T3.Float32BufferAttribute(points,3),half,true);
    }
    function release(load) {
      lid.updateWorldMatrix(true,false);
      const yaw=lid.parent.getWorldQuaternion(new T3.Quaternion());
      const span=Math.min(1,Math.sqrt(load/.1)), half=.039*Math.sqrt(load);
      sections.forEach(([x,z,rx,rz,side],i)=>{
        const mesh=snowMesh(group,lidSlab(rx*span,rz*span,half,i*2),ice);
        mesh.name='basket-snow-slab';
        mesh.visible=true;
        const p=mesh.position.set(x,height/2+half,z+sheet.position.z).applyMatrix4(lid.matrixWorld);
        const v=new T3.Vector3(side,-.32,-1.32-z*1.7).applyQuaternion(yaw);
        const flight=(v.y+Math.sqrt(v.y*v.y+19.62*Math.max(0,p.y-floorAt(p)-half)))/9.81;
        pieces.push({mesh,v,yaw,half,side,angle:lid.rotation.x,flight,time:0,age:0});
      });
      lidLoad=0;
      sheet.visible=false;
    }
    function floorAt(p) {
      if(matRoot?.visible) {
        local.copy(p);
        matRoot.worldToLocal(local);
        const h=matHeight?.(local.x,local.z);
        if(h!=null)return matRoot.position.y+h;
      }
      return snowHeight(p.x,p.z);
    }
    function fall(dt) {
      for(let i=pieces.length-1;i>=0;i--) {
        const piece=pieces[i],{mesh,v,yaw,half,side,angle,flight}=piece;
        const p=mesh.position;
        if(!piece.age) {
          piece.time+=dt;
          p.addScaledVector(v,dt);
          p.y-=4.905*dt*dt;
          v.y-=9.81*dt;
          const floor=floorAt(p);
          const t=Math.min(1,piece.time/Math.max(.01,flight*.94));
          mesh.quaternion.copy(yaw);
          mesh.rotateY(side*t*.58);
          mesh.rotateX(angle+(-Math.PI-angle)*t);
          if(p.y<=floor+half) {
            piece.floor=floor;
            piece.age=.001;
          }
        }
        if(piece.age) {
          piece.age+=dt;
          const settled=T3.MathUtils.smoothstep(piece.age,0,1.65);
          if(settled>=1) {
            group.remove(mesh);
            mesh.geometry.dispose();
            pieces.splice(i,1);
            continue;
          }
          const spread=1+.32*settled;
          mesh.scale.set(spread,1-settled,spread);
          p.y=piece.floor+half*(1-2*settled);
        }
      }
    }
    stepBasket=(dt,ceiling)=>{
      if(!basket.visible) {
        if(lidLoad!==null)lidLoad=Math.max(0,lidLoad-dt*.004);
        insideSnow.value=Math.max(0,insideSnow.value-dt*.005);
        sheet.visible=false;
        if(pieces.length)fall(dt);
        return;
      }
      const angle=-lid.rotation.x;
      const rate=ceiling?Math.min(1,snow/snowRates[mode]):0;
      const open=angle>1.35;
      if(lidLoad!==null) {
        if(!ceiling)lidLoad=Math.max(0,lidLoad-dt*.004);
        else if(angle<.12 && lidLoad<ceiling)
          lidLoad=Math.min(ceiling,lidLoad+dt*rate*ceiling/accumulationSeconds[mode]);
      }
      // Count actual exposure, including while the island is already at its
      // snow ceiling. A short look inside should leave the food untouched.
      if(open && ceiling)insideSnow.value=Math.min(1,insideSnow.value+dt*rate*snowRates[mode]/180);
      else insideSnow.value=Math.max(0,insideSnow.value-dt*.005);
      const load=lidLoad??version.value;
      shapeLid(load);
      sheet.position.z=panel.position.z-.135*T3.MathUtils.smoothstep(angle,.55,1.45);
      if(angle>=1.45 && (load>0 || lidLoad===null)) {
        if(sheet.visible && !pieces.length)release(load);
        else {lidLoad=0;sheet.visible=false;}
      }
      if(pieces.length)fall(dt);
    };
  }
  let previousSnow = -1;
  function updateSnowForms() {
    const cover=Math.round(version.value*120)/120;
    if(cover===0 && shedCaps.size) {
      for(const crown of shedCaps.keys()) resetShedCap(crown);
    }
    const mask=picnicProps.reduce((m,o,i)=>o?.visible ? m|(1<<i) : m,0);
    if(mask!==lastPicnic || cover!==previousSnow) updateMat?.(cover);
    lastPicnic=mask;
    if(cover===previousSnow) return;
    for(const tile of tiles.values()) tile.dirty=true;
    previousSnow=cover;
    shapeCrowns(cover);
    snowForms.forEach(update=>update(cover));

  }
  sc.traverse(o=>{
    if(!o.userData.snowSurface)return;
    if(o.isMesh && o.parent===sc)blanket(o.material);
    else if(!['chair','machine','picnic'].includes(o.parent?.userData.worldItem))coat(o);
  });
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
            // A continuous indigo-to-violet stretch occupies about 30% of each curtain.
            float along = x + .018*sin(t*.45 + layer);
            float band = smoothstep(.49,.55,along) * (1. - smoothstep(.79,.85,along));
            vec3 accent = mix(vec3(.32,.39,.95), vec3(.76,.38,.94), smoothstep(.55,.79,along));
            color = mix(color, accent, .93*band);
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
    const h=snowHeight(p.x,p.z);
    if(bday.active || !h)return;
    for(let j=0;j<dustData.length;j+=3){
      dustData.set([p.x,h+.08,p.z],j);velocity.set([rnd(-1,1),rnd(.45,1.25),rnd(-1,1)],j);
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
      auroraActive=true;
      return;
    }
    meteorAge=0;
    streak.position.set(rnd(-9,-5),rnd(4,8),-29).applyMatrix4(cam.matrixWorld);
    streak.quaternion.copy(cam.quaternion);
    meteorVelocity.set(19,-8,0).applyQuaternion(cam.quaternion);
  }
  function preview(kind,w){
    if(!VB_IS_DEV)return false;
    auroraActive=false;
    if(kind==='auto'){manual=false;weatherSlot='';dateCheck=0;return true;}
    manual=true;
    if(['meteor','aurora','aurora-wrap'].includes(kind)){
      Tm=22;tgt=null;
      setMode(kind==='meteor'?'clear':'snow',w);triggerSky(kind);return true;
    }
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
      if (!manual && (forecast.key !== weatherSlot || (holiday && !snowRates[mode])) && w.remaining <= 0 && w.rainbowTime <= 0) {
        auroraActive = false;
        weatherSlot = forecast.key;
        setMode(choose(holiday, forecast.roll), w);
        const hour = Tm % 24;
        if ((hour < 7 || hour >= 19) && forecast.fogRoll < .10) fogTime = 35;
      }
      dateCheck=1;
    }
    const hour=Tm%24,night=hour<5||hour>=19;
    nightCheck-=dt;fogTime=Math.max(0,fogTime-dt);
    if(nightCheck<=0){
      nightCheck=rnd(25,50);
      if(!manual){
        if(night && snowRates[mode] && !auroraActive && Math.random()<.035)triggerSky('aurora');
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
    const coverBeforeStep=version.value;
    const ceiling=snowCeilings[mode]||0;
    if(version.value<ceiling) version.value=Math.min(ceiling,version.value+dt * ceiling / accumulationSeconds[mode] * Math.min(1, snow / snowRates[mode]));
    else if(!ceiling) version.value=Math.max(0,version.value-dt*.004);
    updateSnowForms();
    stepBasket?.(dt,ceiling);
    if(ceiling && previousSnow>0) {
      for(const [crown,state] of shedCaps) {
        state.refill+=dt* snow/(snowRates[mode]*accumulationSeconds[mode]);
        if(state.refill<.025) continue;
        for(let i=0;i<crownSegments;i++) state.hem[i]=Math.min(1,state.hem[i]+state.refill);
        state.refill=0;
        crown.visible=true;
        if(state.hem.every(h=>h>=1)) resetShedCap(crown);
        else shapeCap(crown.geometry,previousSnow,state.hem);
      }
    }
    stepTreeSnow(dt);
    settleTreeBanks(dt,Math.max(0,coverBeforeStep-version.value));
    shoreline.value=sea?.visible?1:0;
    if(sea)sea.material.opacity=seaOpacity+(1-seaOpacity)*Math.min(1,version.value*8);
    const daylight=T3.MathUtils.smoothstep(hour,4.5,7)*(1-T3.MathUtils.smoothstep(hour,17,19.5));
    moonFill.value=1-daylight;
    twilight.value=daylight*(1-T3.MathUtils.smoothstep(sunL.position.y,5,25));
    castWinterShadows(previousSnow);
    winterSky.copy(grayNight).lerp(grayDay,daylight);
    sc.background.lerp(winterSky,clouds*.78);
    sc.background.lerp(winterSky,.58*daylight*T3.MathUtils.smoothstep(version.value,0,.25));sc.fog.color.copy(sc.background);
    sc.fog.near=70-53*mist;sc.fog.far=230-163*mist;sunL.intensity*=1-.57*clouds;
    // Light the snow consistently on unlit sand, triangular drifts and the
    // island disk. Its single centre vertex would spread the net lights for miles.
    skyTint.copy(amb.color).multiplyScalar(amb.intensity);
    daylightTint.copy(sunL.color).multiplyScalar(sunL.intensity);
    lightDirection.copy(sunL.position).normalize();
    const direction=.65+.6*Math.sin(clk*.053);
    windX+=dt*(.8+gust*7)*Math.cos(direction);windZ+=dt*(.8+gust*7)*Math.sin(direction);
    fall+=dt*(1.4+snow*1.2);dots.update(fall,windX,windZ);crystals.update(fall,windX,windZ);
    auroraLight=mix(auroraLight,auroraActive && night && snow>.05 ? .76 : 0,dt,.27);
    aurora.visible=auroraLight>.005;
    skyTime.value=clk;skyAlpha.value=auroraLight;
    for(const mesh of tracks)if(mesh.visible){
      mesh.userData.life-=dt;mesh.material.opacity=Math.min(1,mesh.userData.life/3,version.value*2)*.6;
      const h=snowHeight(mesh.position.x,mesh.position.z);
      mesh.position.y=h+.008;
      mesh.visible=mesh.userData.life>0 && version.value>.02 && h>0;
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
      basketSnow:{lidLoad,inside:insideSnow.value},
      shedTreeSnow:Array.from(shedCaps,([crown,state])=>[crowns.indexOf(crown),Array.from(state.hem),state.refill]),
      treeSnowBanks:treeSnowBanks.map(({x,z,mass,age})=>[x,z,mass,age]),
      auroraActive, auroraLight, fogTime, cover:version.value};
  }

  function restore(state) {
    if (!state || !['clear','cloud','snow','heavy','blizzard','mist','light','medium','storm'].includes(state.mode)) return;
    const numeric = ['nightCheck','snow','clouds','mist','gust','auroraLight','fogTime','cover'];
    if (!numeric.every(key => Number.isFinite(state[key]))) return;
    weatherSlot = typeof state.weatherSlot === 'string' ? state.weatherSlot : '';
    ({mode,nightCheck,snow,clouds,mist,gust,auroraLight,fogTime} = state);
    auroraActive = typeof state.auroraActive === 'boolean' ? state.auroraActive : Number.isFinite(state.auroraTime) && state.auroraTime>0;
    version.value = Math.max(0, Math.min(1, state.cover));
    const stored=state.basketSnow;
    lidLoad=Number.isFinite(stored?.lidLoad)?T3.MathUtils.clamp(stored.lidLoad,0,version.value):null;
    insideSnow.value=Number.isFinite(stored?.inside)?T3.MathUtils.clamp(stored.inside,0,1):0;
    if(version.value>0 && Array.isArray(state.shedTreeSnow)) {
      for(const entry of state.shedTreeSnow.slice(0,crowns.length)) {
        if(!Array.isArray(entry)) continue;
        const [id,hem,refill]=entry, crown=crowns[id];
        if(!Number.isInteger(id) || !crown || shedCaps.has(crown) || !Array.isArray(hem)
          || hem.length!==crownSegments || !hem.every(h=>Number.isFinite(h) && h>=0 && h<=1)) continue;
        crown.geometry=new T3.SphereGeometry(1,crownSegments,crownRows+5,0,2*Math.PI,0,Math.PI/2);
        crown.geometry.userData.roundHem=true;
        shedCaps.set(crown,{hem:new Float32Array(hem),refill:Number.isFinite(refill)?Math.max(0,Math.min(.025,refill)):0});
      }
    }
    if(version.value>0 && Array.isArray(state.treeSnowBanks)) {
      for(const entry of state.treeSnowBanks.slice(0,96)) {
        if(Array.isArray(entry) && [3,4].includes(entry.length) && entry.every(Number.isFinite) && entry[2]>0)
          addTreeBank(entry[0],entry[1],Math.min(2.5,entry[2]),Math.max(0,Math.min(settleSeconds,entry[3]??0)));
      }
    }
    manual = VB_IS_DEV && state.manual === true;
  }
  window.islandSeason={snapshot,restore,step,preview,bounce,paw,shakeTree,get overcast(){return clouds;},
    interactiveRain(){mode='clear';},
    pause(){group.visible=false;stopWind();sc.fog.near=70;sc.fog.far=230;}
  };
})();
