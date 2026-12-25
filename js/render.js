// 画面づくり：雲海・空気遠近・流れるぶれ・光のにじみ・色調
import * as THREE from 'three';
import { U, GLSL_COMMON, GLSL_SKY, SUN } from './common.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

export function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...U, uDisk: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uDisk; ${GLSL_COMMON} ${GLSL_SKY}
    void main(){ vec3 d=normalize(vD); vec3 c=skyColor(d,uSun,uDisk>.5);
      if(d.y>.015){ vec2 p=d.xz/(d.y+.10); vec2 w=vec2(uTime*.0012,0.);
        float a=texture2D(uNoise,p*vec2(.055,.16)+w).a, b=texture2D(uNoise,p.yx*vec2(.31,.13)+w*2.).b;
        float ci=smoothstep(.50,.86,a*.68+b*.34)*smoothstep(.015,.16,d.y)*.62;
        c=mix(c,vec3(1.,.97,.93)*(.85+.55*pow(max(dot(d,uSun),0.),6.)),ci); }
      if(uDisk<.5) c=mix(vec3(dot(c,vec3(.25,.6,.15))),c,.56)*1.12;
      gl_FragColor=vec4(c,1.); }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}

const GLSL_POS = `uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec2 uNF;
float linZ(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
vec3 wpos(vec2 uv,float d){ vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }`;

export class Pipeline {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4();
    const S = (fs, u, defs = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, defines: defs });
    const v = (x) => ({ value: x });
    const pos = { tDepth: v(null), uInvVP: v(this.inv), uCam: v(new THREE.Vector3()), uNF: v(new THREE.Vector2()) };
    // 雲（半分の解像度で計算）
    this.mCloud = S(`varying vec2 vUv; ${GLSL_COMMON} ${GLSL_SKY} ${GLSL_POS}
    float topH(vec2 p,out float cov){
      cov=cloudCover(p); vec2 w=vec2(uTime*9.,uTime*4.);
      float a=texture2D(uNoise,(p+w)/2600.).a, b=texture2D(uNoise,(p.yx+w*1.4)/760.+.3).b, c=texture2D(uNoise,(p-w)/210.).a;
      float near=1.-smoothstep(120.,520.,abs(p.x-60.)), t=-p.y; near*=smoothstep(1200.,2000.,t)*(1.-smoothstep(3300.,3700.,t));
      cov*=1.-near*.62;
      return uCloud.x+(uCloud.y-uCloud.x)*cov*(.30+1.05*smoothstep(.2,.8,a*.62+b*.38))+ (c-.5)*70.*cov;
    }
    float dens(vec3 p,out float hh){
      float cov; float top=topH(p.xz,cov); hh=(top-p.y);
      float n=texture2D(uNoise,p.xz/150.+p.y*.0021+uTime*.003).b;
      float d=smoothstep(0.,95.,hh+(n-.5)*85.)*smoothstep(uCloud.x-40.,uCloud.x+70.,p.y+(n-.5)*70.)*cov;
      return d;
    }
    void main(){
      float dz=texture2D(tDepth,vUv).r; vec3 P=wpos(vUv,dz); vec3 rd=P-uCam; float dist=length(rd); rd/=dist; if(dz>=.99999) dist=1e6;
      float y0=uCloud.x-60., y1=uCloud.y+150., ta=(y0-uCam.y)/rd.y, tb=(y1-uCam.y)/rd.y; float a=min(ta,tb), b=max(ta,tb);
      if(abs(rd.y)<1e-4){ a=(uCam.y>y0&&uCam.y<y1)?0.:1e6; b=a>0.?a:26000.; }
      a=max(a,0.); b=min(min(b,dist),30000.);
      vec4 o=vec4(0.,0.,0.,1.);
      if(b>a){
        float len=b-a, j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float s=max(dot(rd,uSun),0.); vec3 sunC=vec3(1.,.88,.72)*(1.02+1.5*pow(s,10.)), amb=vec3(.58,.68,.86)*.78;
        float prev=a;
        for(int i=0;i<STEPS;i++){
          float f=(float(i)+j)/float(STEPS); float tt=a+len*(len>2500.?f*f:f); float dt=len>2500.?len*(2.*f+.001)/float(STEPS):len/float(STEPS);
          vec3 p=uCam+rd*tt; float hh; float d=dens(p,hh);
          if(d>.004){
            float cv; float hs=topH(p.xz+uSun.xz*170.,cv)-(p.y+uSun.y*170.), hs2=topH(p.xz+uSun.xz*60.,cv)-(p.y+uSun.y*60.);
            float li=exp(-max(hs,0.)*.0105-max(hs2,0.)*.011)*.88+.12; float up=exp(-max(hh,0.)*.006);
            vec3 c=sunC*li+amb*(.42+.58*up);
            float ex=d*.020; float T=exp(-ex*dt);
            float hz=1.-exp(-tt/21000.); c=mix(c,skyColor(normalize(vec3(rd.x,.03,rd.z)),uSun,false)*.96,hz);
            o.rgb+=o.a*(1.-T)*c; o.a*=T; if(o.a<.015) break;
          }
        }
      }
      gl_FragColor=o; }`, { ...U, ...pos }, { STEPS: q.cloudSteps });
    // 合成
    this.mComp = S(`varying vec2 vUv; uniform sampler2D tC,tCloud; uniform vec2 uPx; ${GLSL_COMMON} ${GLSL_SKY} ${GLSL_POS}
    void main(){
      vec4 c=texture2D(tC,vUv); float dz=texture2D(tDepth,vUv).r; vec3 P=wpos(vUv,dz); vec3 rd=P-uCam; float dist=length(rd); rd/=dist;
      if(dz<.99999){ float k=1./9000., H=1700., a=uCam.y-1500., dy=rd.y*dist; float od=exp(-a/H)*(abs(dy)>1.?(1.-exp(-dy/H))/(dy/H):1.)*dist*k*.62;
        vec3 ext=exp(-od*vec3(.62,.86,1.25)); vec3 ins=skyColor(normalize(vec3(rd.x,abs(rd.y)*.25+.05,rd.z)),uSun,false);
        c.rgb=c.rgb*ext+ins*(1.-ext)*.92; }
      float z=linZ(dz); vec4 s=vec4(0.); float ws=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=vUv+vec2(x,y)*uPx; float w=1./(1.+abs(linZ(texture2D(tDepth,q).r)-z)/(z*.02+.05)*8.); w*=(x==0&&y==0)?1.6:1.; s+=texture2D(tCloud,q)*w; ws+=w; }
      s/=ws; c.rgb=c.rgb*s.a+s.rgb;
      gl_FragColor=c; }`, { ...U, ...pos, tC: v(null), tCloud: v(null), uPx: v(new THREE.Vector2()) });
    // 流れるぶれ（選手はぶらさない）
    this.mBlur = S(`varying vec2 vUv; uniform sampler2D tC; uniform mat4 uPrev; uniform float uAmt; ${GLSL_POS}
    void main(){
      vec4 c=texture2D(tC,vUv); float d=texture2D(tDepth,vUv).r; vec3 P=wpos(vUv,d); vec4 q=uPrev*vec4(P,1.); vec2 pu=q.xy/q.w*.5+.5;
      vec2 vel=(vUv-pu)*uAmt; float l=length(vel); vel*=min(1.,.045/max(l,1e-5));
      float me=clamp(c.a,0.,1.); vel*=me; vec3 s=c.rgb; float w=1.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      if(l*me>.0008) for(int i=0;i<TAPS;i++){ float f=(float(i)+.5+j)/float(TAPS)-.5; vec4 x=texture2D(tC,vUv+vel*f); float k=clamp(x.a,0.,1.); s+=x.rgb*k; w+=k; }
      gl_FragColor=vec4(s/w,1.); }`, { ...pos, tC: v(null), uPrev: v(this.prevVP), uAmt: v(0.5) }, { TAPS: q.blurTaps });
    this.mDown = S(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst;
    vec3 f(vec2 o){ vec3 c=min(texture2D(tC,vUv+o*uPx).rgb,vec3(24.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,2.1,l)/(1.+l*.06); } return c; }
    void main(){ gl_FragColor=vec4(f(vec2(0.))*.25+(f(vec2(-1.,-1.))+f(vec2(1.,-1.))+f(vec2(-1.,1.))+f(vec2(1.,1.)))*.125+(f(vec2(2.,0.))+f(vec2(-2.,0.))+f(vec2(0.,2.))+f(vec2(0.,-2.)))*.0625,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()), uFirst: v(0) });
    this.mUp = S(`varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uPx; uniform float uK;
    void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture2D(tC,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.; gl_FragColor=vec4(s*uK+texture2D(tB,vUv).rgb,1.); }`, { tC: v(null), tB: v(null), uPx: v(new THREE.Vector2()), uK: v(0.85) });
    // 木もれ日・逆光の筋
    this.mRay = S(`varying vec2 vUv; uniform sampler2D tDepth,tCloud; uniform vec2 uS; uniform float uOn;
    void main(){ vec2 d=(uS-vUv)/20.*.9, p=vUv; float s=0.,w=1.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); p+=d*j;
      for(int i=0;i<20;i++){ vec2 q=clamp(p,.001,.999); s+=step(.99999,texture2D(tDepth,q).r)*texture2D(tCloud,q).a*w; w*=.93; p+=d; } vec2 a=(vUv-uS)*vec2(1.6,1.);
      gl_FragColor=vec4(vec3(s/11.)*uOn*exp(-dot(a,a)*2.2),1.); }`, { tDepth: v(null), tCloud: v(null), uS: v(new THREE.Vector2()), uOn: v(0) });
    this.mOut = S(`varying vec2 vUv; uniform sampler2D tC,tB,tR; uniform float uT,uFlash,uSpeed,uAsp,uFade; uniform vec2 uRes;
    vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
    void main(){ vec2 c=vUv-.5; float r2=dot(c*vec2(uAsp/1.6,1.),c*vec2(uAsp/1.6,1.)); vec2 ca=c*r2*(.0018+.005*uSpeed);
      vec3 x=vec3(texture2D(tC,vUv+ca).r,texture2D(tC,vUv).g,texture2D(tC,vUv-ca).b);
      // 輪郭をわずかに立てる
      vec3 bl=(texture2D(tC,vUv+vec2(uRes.x,0.)).rgb+texture2D(tC,vUv-vec2(uRes.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,uRes.y)).rgb+texture2D(tC,vUv-vec2(0.,uRes.y)).rgb)*.25; x=max(x+clamp(x-bl,-.25,.25)*.35,0.);
      x+=texture2D(tB,vUv).rgb*.085; x+=vec3(1.,.82,.58)*texture2D(tR,vUv).r*.42;
      x=aces(x*1.55);
      float l=dot(x,vec3(.2126,.7152,.0722)); x=mix(vec3(l),x,1.10); x=mix(x,x*vec3(.95,1.,1.07),(1.-l)*.5); x=mix(x,x*vec3(1.03,1.,.96),l*.5);
      x*=1.-r2*(.42+.45*uSpeed); x=mix(x,vec3(1.),uFlash); x*=uFade;
      x=mix(x*12.92,1.055*pow(max(x,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,x));
      x+=(fract(sin(dot(gl_FragCoord.xy+uT*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
      gl_FragColor=vec4(x,1.); }`, { tC: v(null), tB: v(null), tR: v(null), uT: v(0), uFlash: v(0), uSpeed: v(0), uAsp: v(1.6), uFade: v(1), uRes: v(new THREE.Vector2()) });
    this.fade = 1; this.flash = 0; this.speed = 0;
  }
  size(w, h) {
    this.dispose(); const F = THREE.HalfFloatType, o = { type: F, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.w = w; this.h = h;
    this.rtS = new THREE.WebGLRenderTarget(w, h, { type: F, samples: this.q.msaa, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.rtA = new THREE.WebGLRenderTarget(w, h, o); this.rtB = new THREE.WebGLRenderTarget(w, h, o);
    this.rtCl = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), o); this.rtR = new THREE.WebGLRenderTarget(Math.ceil(w / 3), Math.ceil(h / 3), o);
    this.dn = []; this.up = []; let a = w, b = h;
    for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.dn.push(new THREE.WebGLRenderTarget(a, b, o)); this.up.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.first = true;
  }
  dispose() { if (!this.rtS) return; this.rtS.depthTexture.dispose(); [this.rtS, this.rtA, this.rtB, this.rtCl, this.rtR, ...this.dn, ...this.up].forEach((t) => t.dispose()); }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, cam, dt) {
    const r = this.r; r.setRenderTarget(this.rtS); r.clear(); r.render(scene, cam);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.inv.copy(this.vp).invert();
    if (this.first) { this.prevVP.copy(this.vp); this.first = false; }
    const D = this.rtS.depthTexture;
    for (const m of [this.mCloud, this.mComp, this.mBlur]) { m.uniforms.tDepth.value = D; m.uniforms.uCam.value.copy(cam.position); m.uniforms.uNF.value.set(cam.near, cam.far); }
    this.pass(this.mCloud, this.rtCl);
    let u = this.mComp.uniforms; u.tC.value = this.rtS.texture; u.tCloud.value = this.rtCl.texture; u.uPx.value.set(1 / this.rtCl.width, 1 / this.rtCl.height); this.pass(this.mComp, this.rtA);
    u = this.mBlur.uniforms; u.tC.value = this.rtA.texture; u.uAmt.value = this.q.blur * Math.min(1.4, (1 / 60) / Math.max(dt, 1 / 240)); this.pass(this.mBlur, this.rtB);
    this.prevVP.copy(this.vp);
    let src = this.rtB; const d = this.mDown.uniforms;
    this.dn.forEach((t, i) => { d.tC.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.pass(this.mDown, t); src = t; });
    const p = this.mUp.uniforms; let up = this.dn[5];
    for (let i = 4; i >= 0; i--) { p.tC.value = up.texture; p.tB.value = this.dn[i].texture; p.uPx.value.set(1 / up.width, 1 / up.height); this.pass(this.mUp, this.up[i]); up = this.up[i]; }
    const s = this.sv || (this.sv = new THREE.Vector3()); s.copy(cam.position).addScaledVector(SUN, 1000).project(cam);
    const dir = this.dv || (this.dv = new THREE.Vector3()); cam.getWorldDirection(dir); const f = Math.max(0, dir.dot(SUN));
    const ry = this.mRay.uniforms; ry.tDepth.value = D; ry.tCloud.value = this.rtCl.texture; ry.uS.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); ry.uOn.value = Math.min(1, Math.max(0, (f - 0.25) * 1.7)); this.pass(this.mRay, this.rtR);
    u = this.mOut.uniforms; u.tC.value = this.rtB.texture; u.tB.value = up.texture; u.tR.value = this.rtR.texture; u.uT.value = U.uTime.value % 10; u.uFlash.value = this.flash; u.uSpeed.value = this.speed; u.uAsp.value = this.w / this.h; u.uFade.value = this.fade; u.uRes.value.set(1 / this.w, 1 / this.h);
    this.pass(this.mOut, null);
  }
}
