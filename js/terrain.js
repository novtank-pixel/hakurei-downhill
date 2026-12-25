// 雪山の地面：近景の細かい格子＋中景の帯＋遠くの山並み
import * as THREE from 'three';
import * as C from './course.js';
import { U, std } from './common.js';
import { smooth } from './noise.js';

function build(rows, cols, posOf, wOf, lower) {
  const n = rows * cols, p = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = [0, 0, 0];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const o = r * cols + c; posOf(r, c, v); p[o * 3] = v[0]; p[o * 3 + 1] = v[1]; p[o * 3 + 2] = v[2]; wOf(r, c, uv, o * 2); }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = (r * cols + Math.min(c + 1, cols - 1)) * 3, b = (r * cols + Math.max(c - 1, 0)) * 3, d = (Math.min(r + 1, rows - 1) * cols + c) * 3, e = (Math.max(r - 1, 0) * cols + c) * 3, o = (r * cols + c) * 3;
    const ax = p[a] - p[b], ay = p[a + 1] - p[b + 1], az = p[a + 2] - p[b + 2], bx = p[d] - p[e], by = p[d + 1] - p[e + 1], bz = p[d + 2] - p[e + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1;
    nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
  }
  if (lower) for (let i = 0; i < n; i++) p[i * 3 + 1] -= lower(p[i * 3], p[i * 3 + 2]);
  return { p, nor, uv };
}
function indexed(rows, cols) {
  const ix = new Uint32Array((rows - 1) * (cols - 1) * 6); let k = 0;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; ix[k++] = a; ix[k++] = b; ix[k++] = d; ix[k++] = b; ix[k++] = e; ix[k++] = d; }
  return new THREE.BufferAttribute(ix, 1);
}
const geo = (p, n, uv, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('aUW', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeBoundingSphere(); return g; };

export function terrainMaterial() {
  return std({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1 }, {
    key: 'terrain',
    vHead: 'attribute vec2 aUW; varying vec2 vUW; varying vec3 vWN;', vEnd: 'vUW=aUW; vWN=normal;',
    fHead: /* glsl */`
varying vec2 vUW; varying vec3 vWN;
vec4 nz(vec2 p){ return texture2D(uNoise,p); }
vec2 gr(vec4 s){ return (s.rg-.5)*2.; }
float gSnow, gTrack, gWet, gDist, gIce; vec3 gN;
`,
    fMap: /* glsl */`
{
  vec3 P=vWP, N=normalize(vWN); if(N.y<0.) N=-N;
  float t=-P.z, au=abs(vUW.x), w=vUW.y; gDist=distance(P,cameraPosition);
  float off=smoothstep(w+1.,w+26.,au), farT=smoothstep(60.,300.,au);
  vec4 a=nz(P.xz/1500.), b=nz(P.zx/330.+.31), c=nz(P.xz/63.), d=nz(P.zx/12.7+.17), e=nz(P.xz/2.3), f=nz(P.zx/.52);
  // ひだのついた法線
  vec2 g=gr(a)*.42*farT+gr(b).yx*.40*farT+gr(c)*.26*off+gr(d).yx*mix(.05,.20,off)+gr(e)*mix(.05,.13,off)*(1.-smoothstep(40.,160.,gDist));
  // 岩：横からも模様を当てる
  vec3 tw=pow(abs(N),vec3(4.)); tw/=tw.x+tw.y+tw.z;
  float steep=1.-N.y;
  vec4 r1=nz(P.zy/47.)*tw.x+nz(P.xy/47.)*tw.z+nz(P.xz/47.)*tw.y, r2=nz(P.zy/9.)*tw.x+nz(P.xy/9.)*tw.z+nz(P.xz/9.)*tw.y, r3=nz(P.zy/1.7)*tw.x+nz(P.xy/1.7)*tw.z+nz(P.xz/1.7)*tw.y;
  vec3 Nm=normalize(N-vec3(g.x,0.,g.y));
  float mix1=(a.b-.5)*.30*farT+(b.a-.5)*.34+(c.a-.5)*.26+(d.b-.5)*.20;
  float rock=smoothstep(.30,.40,1.-Nm.y+mix1*.75-.05)*smoothstep(w+3.,w+12.,au);
  // 標高で雪→草
  float line=P.y+(b.b-.5)*190.+(c.b-.5)*150.+(d.a-.5)*60.+(Nm.z)*60.;
  float snow=smoothstep(${C.SNOWLINE - 60}.,${C.SNOWLINE + 60}.,line);
  snow*=1.-rock;
  vec3 snowC=mix(vec3(.80,.86,.93),vec3(.93,.945,.96),smoothstep(.35,.65,c.a*.6+d.a*.4));
  float strata=mix(.5,sin((P.y+18.*(r1.a-.5)*2.+P.x*.12)*.42)*.5+.5,smoothstep(1100.,250.,gDist)); strata=mix(strata,texture2D(uNoise,vec2(P.x/2600.,P.y/170.)+r1.b*.06).b,smoothstep(300.,1200.,gDist));
  vec3 rockC=mix(vec3(.105,.098,.10),vec3(.30,.27,.245),r2.a*.55+r3.b*.45)*mix(.72,1.25,strata*.6+r1.b*.4);
  rockC=mix(rockC,vec3(.33,.24,.16),smoothstep(.55,.75,r1.b)*.35);
  vec3 grassC=mix(vec3(.055,.095,.022),vec3(.17,.20,.055),smoothstep(.25,.75,d.b*.5+e.a*.5)); grassC=mix(grassC,vec3(.24,.21,.09),smoothstep(.5,.75,c.b)*.55); grassC*=.75+.5*f.a;
  vec3 dirtC=mix(vec3(.13,.085,.052),vec3(.27,.19,.125),e.a*.6+f.b*.4);
  vec3 col=mix(grassC,snowC,snow); col=mix(col,rockC,rock);
  // コース
  float edge=au+(d.b-.5)*1.6, on=(1.-smoothstep(w-.6,w+.9,edge))*step(-60.,t)*step(t,5140.); gTrack=on;
  vec4 rut=nz(vec2(vUW.x*.23+(c.a-.5)*.25,t*.0065)), rut2=nz(vec2(vUW.x*.61,t*.017+.4));
  float groove=smoothstep(.52,.72,rut.a)*.6+smoothstep(.55,.8,rut2.a)*.4;
  float bare=max(smoothstep(2215.,2065.,P.y+(c.b-.5)*160.+(rut.b-.5)*150.),smoothstep(3830.,3880.,t));
  vec3 tr=mix(snowC*vec3(.90,.935,.97),vec3(.60,.69,.80),groove*.55); tr=mix(tr,dirtC*1.15,max(bare,smoothstep(.62,.8,rut2.b)*smoothstep(2500.,2215.,P.y)*.8)); tr*=mix(1.,.80,groove*bare);
  gIce=(1.-bare)*on*smoothstep(.60,.70,c.b)*smoothstep(3600.,3300.,abs(P.y-3300.)*4.+2600.); tr=mix(tr,vec3(.42,.66,.82),gIce*.65);
  col=mix(col,tr,on); snow=mix(snow,1.-bare,on); rock*=1.-on;
  g=mix(g,vec2((rut.r-.5)*.62+(rut2.r-.5)*.38,0.)+gr(e)*.09+gr(d).yx*.06,on);
  // 細い山道：赤土と小石
  float trail=smoothstep(3845.,3890.,t)*step(t,5140.);
  if(trail>0.){
    vec4 s1=texture2D(uStone,P.xz/1.55), s2=texture2D(uStone,P.zx/.72+.37); float cen=1.-smoothstep(.2,w,abs(vUW.x+(c.a-.5)*1.4));
    vec3 so=mix(vec3(.17,.072,.030),vec3(.42,.20,.092),e.a*.5+d.a*.3+f.b*.2); so=mix(so,vec3(.50,.29,.16),cen*.55*smoothstep(.3,.7,rut.b)); so*=.72+.5*f.a;
    float pb=smoothstep(.74,.80,s1.b)*smoothstep(.40,.70,s1.a), pc=smoothstep(.68,.76,s2.b)*smoothstep(.42,.68,s2.a)*(1.-cen*.55); float near=smoothstep(60.,14.,gDist);
    float zone=(1.-smoothstep(w-.2,w+1.6,au+(d.a-.5)*2.4+(c.b-.5)*2.))*smoothstep(${C.TRAIL[1] + 40}.,${C.TRAIL[1]}.,t);
    float cover=max(on,zone); col=mix(col,so,cover*trail); rock*=1.-cover*trail;
    float st=max(pb*(1.-cen*.8),pc)*cover*trail*near; col=mix(col,mix(vec3(.24,.155,.10),vec3(.46,.35,.26),fract(s1.b*7.+s2.b*3.)),st);
    g=mix(g,gr(e)*.22+gr(d).yx*.16+(s1.rg-.5)*pb*1.5*near+(s2.rg-.5)*pc*1.3*near,cover*trail);
  }
  // 街：路地は中央がれんが・両脇が石、大通りは舗装
  float town=step(5140.,t)*step(t,6720.)*(1.-smoothstep(60.,118.,au));
  if(town>0.){
    rock*=1.-town; snow*=1.-town; gIce=0.; float av=step(${C.AVENUE}.,t), fd=smoothstep(46.,10.,gDist);
    vec4 s1=texture2D(uStone,vec2(vUW.x,t)/3.4);
    vec2 bp=vec2(t/.27,vUW.x/.085); bp.x+=.5*mod(floor(bp.y),2.); vec2 bf=abs(fract(bp)-.5); float mo=smoothstep(.40,.47,bf.y)*fd; mo=max(mo,smoothstep(.46,.485,bf.x)*fd); float bi=hash12(floor(bp));
    vec3 br=mix(vec3(.20,.085,.052),vec3(.36,.165,.10),mix(.5,bi,fd)); br=mix(br,vec3(.12,.10,.085),mo*.8)*(.75+.5*c.a);
    vec3 cob=mix(vec3(.15,.135,.12),vec3(.33,.30,.265),s1.b)*mix(.35,1.05,smoothstep(.12,.55,s1.a));
    float strip=smoothstep(.98,.90,au); vec3 lane=mix(cob,br,strip);
    vec3 yard=mix(grassC*1.1,mix(vec3(.19,.16,.12),vec3(.30,.26,.20),d.a),smoothstep(.45,.6,c.b));
    lane=mix(lane,yard,smoothstep(w+.55,w+.75,au));
    // 大通り
    vec3 asp=mix(vec3(.068,.066,.062),vec3(.125,.12,.112),f.a*.6+d.a*.4)*(.85+.3*b.a); float ln=smoothstep(.09,.06,abs(vUW.x))*step(.42,fract(t/7.)); ln=max(ln,smoothstep(.09,.06,abs(au-(w-.35))));
    for(int i=0;i<3;i++){ float z=t-(6120.+float(i)*160.); if(z>0.&&z<3.6) ln=max(ln,step(.5,fract(vUW.x/1.1))*step(au,w-.8)); }
    asp=mix(asp,vec3(.62),ln*(.6+.4*smoothstep(.3,.6,e.b)));
    vec2 sl=vec2(vUW.x,t)/.62; vec2 sf=abs(fract(sl)-.5); float sm=max(smoothstep(.46,.485,sf.x),smoothstep(.46,.485,sf.y))*fd; vec3 slab=mix(vec3(.27,.255,.235),vec3(.40,.38,.35),hash12(floor(sl))*fd+.5*(1.-fd))*(1.-sm*.45)*(.8+.4*d.a);
    float curb=smoothstep(w+1.9,w+1.95,au); vec3 big=mix(asp,slab,curb); big=mix(big,vec3(.45,.43,.40),smoothstep(.14,.10,abs(au-(w+2.05)))); big=mix(big,yard,smoothstep(w+10.5,w+12.,au));
    float ao=mix(smoothstep(-.05,1.7,w+.35-au)*.5+.5,1.,max(av,smoothstep(w+.5,w+.8,au))); col=mix(col,mix(lane,big,av)*ao,town);
    vec2 tg=mix(mix((s1.rg-.5)*1.25*fd,gr(e)*.10+vec2(0.,mo*.12),strip),gr(e)*.07+gr(f)*.05*fd,av); g=mix(g,tg,town*(1.-smoothstep(w+4.,w+14.,au)*.6)); on=1.-smoothstep(w,w+.5,au); bare=1.; gTrack=on;
  }
  // 青い目印の線（スキー競技と同じ）・スタート線・ゴール線
  float dye=on*(1.-bare)*smoothstep(.17,.08,abs(au-(w-.55)))*(.55+.45*e.a); col=mix(col,vec3(.03,.16,.55),dye*.85);
  float wl=on*bare*smoothstep(.12,.07,abs(au-(w-.55))); col=mix(col,vec3(.75),wl*.7*step(4965.,t)*step(t,5136.));
  if(t>${C.FINISH - 1.6}&&t<${C.FINISH + 1.6}&&au<w+1.9){ vec2 ck=floor(vec2(vUW.x,t)/.8); col=mix(vec3(.02),vec3(.85),mod(ck.x+ck.y,2.)); g*=.3; }
  if(t>-.35&&t<.35&&au<w) col=vec3(.65,.03,.03);
  gSnow=snow*(1.-max(dye,0.)); gWet=on*bare;
  vec3 rg=vec3(0.,(r2.r-.5)*1.5+(r3.r-.5)*1.1,(r2.g-.5)*1.5+(r3.g-.5)*1.1);
  gN=normalize(N-vec3(g.x,0.,g.y)-rg.yxz*rock*.9);
  if(rock>.01){ float cr=smoothstep(.0,.10,abs(r2.a-.5))*.55+smoothstep(.0,.13,abs(r1.b-.5))*.45; col*=mix(1.,(smoothstep(.15,.6,r3.a*.5+r2.a*.5)*.7+.45)*mix(.38,1.12,cr),rock); }
  diffuseColor.rgb=col;
}`,
    fRough: 'roughnessFactor=mix(mix(.96,.62,gSnow),.16,gIce*.8); roughnessFactor=mix(roughnessFactor,.72,gWet);',
    fNormal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);',
    fLight: /* glsl */`
{
  vec3 V=normalize(cameraPosition-vWP), L=uSun, H=normalize(V+L);
  float nl=dot(gN,L);
  // 雪の中を回り込む青い光
  reflectedLight.directDiffuse+=directLight.color*gSnow*vec3(.16,.30,.52)*.060*smoothstep(-.55,.25,nl)*(1.-smoothstep(.1,.7,nl)*.6);
  reflectedLight.directDiffuse+=directLight.color*gSnow*vec3(1.,.93,.82)*.05*pow(max(dot(-V,L),0.),3.);
  // 雪の結晶のきらめき
  float lod=log2(max(gDist,2.)*.45), l0=floor(lod);
  for(int i=0;i<2;i++){
    float sz=.0085*exp2(l0+float(i)); vec3 id=floor(vWP/sz), r=hash33(mod(id,vec3(4093.)));
    vec3 cn=normalize(r-.5+gN*.35); float k=pow(max(dot(cn,H),0.),420.)*(i==0?1.-(lod-l0):lod-l0);
    reflectedLight.directSpecular+=directLight.color*k*gSnow*9.*step(.35,r.z)*smoothstep(150.,40.,gDist)*(1.-gTrack*.5);
  }
}`,
  });
}

export async function buildTerrain(scene, q, tick) {
  const mat = terrainMaterial(), grp = new THREE.Group(); scene.add(grp);
  // 近景
  const { grid } = C; C.buildGrid(q.rowStep);
  for (let r = 0; r < grid.rows; r += 400) { C.fillGrid(r, Math.min(grid.rows, r + 400)); await tick(r / grid.rows * 0.4); }
  const per = Math.round(100 / grid.dt), ix = new Map();
  const near = build(grid.rows, grid.cols, (r, c, v) => { const t = grid.t0 + r * grid.dt; v[0] = C.cx(t) + grid.us[c] / Math.cos(C.th(t)); v[1] = grid.H[r * grid.cols + c] - (C.inAlley(t) && Math.abs(grid.us[c]) < C.hw(t) + 0.6 && C.stairAt(t) ? 0.38 : 0); v[2] = -t; },
    (r, c, uv, o) => { uv[o] = grid.us[c]; uv[o + 1] = C.hw(grid.t0 + r * grid.dt); });
  await tick(0.55);
  for (let r = 0; r < grid.rows - 1; r += per) {
    const n = Math.min(per, grid.rows - 1 - r) + 1, a = r * grid.cols, b = (r + n) * grid.cols;
    if (!ix.has(n)) ix.set(n, indexed(n, grid.cols));
    const m = new THREE.Mesh(geo(near.p.slice(a * 3, b * 3), near.nor.slice(a * 3, b * 3), near.uv.slice(a * 2, b * 2), ix.get(n)), mat);
    m.receiveShadow = true; m.castShadow = true; grp.add(m);
  }
  // 中景
  const half = [116]; let s = 6; while (half[half.length - 1] < 2600) { half.push(half[half.length - 1] + s); s = Math.min(44, s * 1.13); }
  const T0 = -1450, DT = 14, rows = Math.round((8300 - T0) / DT) + 1;
  for (const sg of [-1, 1]) {
    const us = sg > 0 ? half : half.map((v) => -v).reverse(), cols = us.length;
    const inner = sg > 0 ? 0 : cols - 1;
    const g = build(rows, cols, (r, c, v) => { const t = T0 + r * DT, x = C.cx(t) + us[c] / Math.cos(C.th(t)); v[0] = x; v[1] = C.height(x, -t) - (c === inner ? 5 : 0); v[2] = -t; }, (r, c, uv, o) => { uv[o] = us[c]; uv[o + 1] = 10; });
    const step = 40;
    for (let r = 0; r < rows - 1; r += step) { const n = Math.min(step, rows - 1 - r) + 1, a = r * cols, b = (r + n) * cols; const m = new THREE.Mesh(geo(g.p.slice(a * 3, b * 3), g.nor.slice(a * 3, b * 3), g.uv.slice(a * 2, b * 2), indexed(n, cols)), mat); grp.add(m); }
    await tick(sg < 0 ? 0.65 : 0.75);
  }
  // 頂上の裏とゴールの先の中央部
  for (const [a, b] of [[-1450, -134], [6854, 8300]]) {
    const rr = Math.round((b - a) / 9) + 1, cc = 53;
    const g = build(rr, cc, (r, c, v) => { const t = a + r * 9, u = (c - 26) * 4.7, x = C.cx(t) + u / Math.cos(C.th(t)); v[0] = x; v[1] = C.height(x, -t) - 0.4; v[2] = -t; }, (r, c, uv, o) => { uv[o] = (c - 26) * 4.7; uv[o + 1] = C.hw(a + r * 9); });
    grp.add(new THREE.Mesh(geo(g.p, g.nor, g.uv, indexed(rr, cc)), mat));
  }
  // 遠景
  const S = q.farStep, half2 = 21000, n = Math.round((half2 * 2) / S) + 1;
  const g = build(n, n, (r, c, v) => { v[0] = -half2 + c * S; v[2] = -3300 + half2 - r * S; v[1] = C.height(v[0], v[2]); }, (r, c, uv, o) => { uv[o] = 9999; uv[o + 1] = 10; },
    (x, z) => { const t = -z, e = Math.min(2560 - Math.abs(x - C.cx(t)), t + 1410, 8260 - t); return e > 0 ? 30 + smooth(0, 300, e) * 350 : 0; });
  await tick(0.95);
  const k = 60;
  for (let r = 0; r < n - 1; r += k) for (let c = 0; c < n - 1; c += k) {
    const rn = Math.min(k, n - 1 - r) + 1, cn = Math.min(k, n - 1 - c) + 1, p = new Float32Array(rn * cn * 3), no = new Float32Array(rn * cn * 3), uv = new Float32Array(rn * cn * 2);
    for (let i = 0; i < rn; i++) for (let j = 0; j < cn; j++) { const s0 = (r + i) * n + c + j, d0 = i * cn + j; for (let m = 0; m < 3; m++) { p[d0 * 3 + m] = g.p[s0 * 3 + m]; no[d0 * 3 + m] = g.nor[s0 * 3 + m]; } uv[d0 * 2] = 9999; uv[d0 * 2 + 1] = 10; }
    grp.add(new THREE.Mesh(geo(p, no, uv, indexed(rn, cn)), mat));
  }
  return { mat, grp };
}
