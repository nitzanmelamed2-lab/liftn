// הדמות: טעינה, חומרים, ושינוי מבנה הגוף. בלי נתוני משתמש ובלי רשת מעבר לקבצים שכאן.
import * as THREE from "../vendor/three.js";
import { SIZES } from "./model/files.js";

const STALL = 20000;                    // הורדה שלא התקדמה 20 שניות נחשבת תקועה

// מורידה כל קובץ פעם אחת, ורק כשצריך אותו. קובץ שנכשל אפשר לבקש שוב.
export class Files {
  constructor(dir, onProgress = () => {}) { this.dir = dir; this.onProgress = onProgress; this.jobs = {}; this.got = {}; }

  once(name, run) {
    return this.jobs[name] ??= run().catch((e) => { delete this.jobs[name]; delete this.got[name]; throw e; });
  }

  async bytes(name) {
    const stop = new AbortController(); let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), STALL); };
    this.got[name] = 0; alive();
    try {
      const r = await fetch(this.dir + name, { signal: stop.signal });
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      const reader = r.body.getReader(), parts = [];
      for (let x = await reader.read(); !x.done; x = await reader.read()) { parts.push(x.value); this.got[name] += x.value.length; alive(); this.report(); }
      return new Blob(parts);
    } finally { clearTimeout(timer); }
  }

  report() {
    const names = Object.keys(this.got), sum = (f) => names.reduce((s, n) => s + f(n), 0);
    this.onProgress(Math.min(1, sum((n) => this.got[n]) / sum((n) => SIZES[n])));
  }

  async unzip(name) { return new Response((await this.bytes(name)).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }

  model(name) {
    return this.once(name, async () => {
      const data = await this.unzip(name);
      return (await new THREE.GLTFLoader().setMeshoptDecoder(THREE.MeshoptDecoder).parseAsync(data, "")).scene;
    });
  }

  texture(name, color = true) {
    return this.once(name, async () => {
      const image = await createImageBitmap(await this.bytes(name), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      const t = new THREE.Texture(image);
      t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
      return t;
    });
  }

  // הגוף עם הצורות הנוספות
  body() {
    return this.once("body", async () => {
      const [scene, looks] = await Promise.all([this.model("body.glbz"), this.once("looks.binz", () => this.unzip("looks.binz"))]);
      return addLooks(scene, looks);
    });
  }

  hair(kind) { return this.model(`hair_${kind}.glbz`); }

  async skin(kind) {
    const [body, face] = await Promise.all([this.texture(`skin_${kind}.webp`), this.texture(`face_${kind}.webp`)]);
    return { kind, body, face };
  }

  // כמה דמויות מאותה הורדה. לכל אחת שלד וחומרים משלה.
  async avatars(count, { skin, hair }) {
    const names = ["face_h", "eye_brown", "brow", "lash", "shoes", "shoes_n"];
    const [scene, tail, look, ...maps] = await Promise.all([this.body(), this.hair(hair), this.skin(skin),
      ...names.map((n) => this.texture(n + ".webp", !["shoes_n", "face_h"].includes(n)))]);
    const map = Object.fromEntries(names.map((n, i) => [n, maps[i]]));
    return Array.from({ length: count }, () => { const a = new Avatar(scene, map); a.setSkin(look); a.setHair(hair, tail); return a; });
  }
}

// ONB-06: הצורות strong ו-trim מ-tools/avatar/looks.py, בהמשך הצורות שכבר בקובץ הגוף
function addLooks(scene, data) {
  const from = 4 + new DataView(data).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, from - 4))), info = scene.userData;
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { index, morphAttributes: m } = o.geometry, Attribute = index.constructor, { count, looks } = head.meshes[o.name] ?? { count: o.geometry.attributes.position.count };
    if (count !== o.geometry.attributes.position.count) throw new Error(`looks: ${o.name}`);
    head.names.forEach((_, i) => {
      m.position.push(new Attribute(looks ? new Int16Array(data, from + looks[i].position, count * 3) : new Int16Array(count * 3), 3, true));
      m.normal.push(new Attribute(looks ? new Int8Array(data, from + looks[i].normal, count * 3) : new Int8Array(count * 3), 3, true));
      o.morphTargetInfluences.push(0);
    });
  });
  scene.userData = { ...info, targets: [...info.targets, ...head.names], joints: [...info.joints, ...head.joints], height: [...info.height, ...head.names.map(() => info.height[0])] };
  return scene;
}

// כמה תוספות לאותו חומר
const patch = (m, ...fns) => { m.onBeforeCompile = (s) => fns.forEach((f) => f(s)); m.customProgramCacheKey = () => fns.map((f) => f.key || f.name).join(); return m; };
const vert = (s, head, body, at = "#include <begin_vertex>") => {
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + head).replace(at, at + "\n" + body);
};
const frag = (s, at, code, before = false) => { s.fragmentShader = s.fragmentShader.replace(at, before ? code + "\n" + at : at + "\n" + code); };
const NOISE = `
  float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;

// הצללה אפויה בקפלים: מתחת לסנטר, בעפעפיים, מתחת לשולי הבגד
function occlusion(s) {
  vert(s, "attribute float _ao; varying float vAo;", "vAo=_ao;");
  frag(s, "#include <common>", "varying float vAo;");
  frag(s, "#include <aomap_fragment>", `{ float ao=clamp(vAo*1.08,0.,1.); reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao;
    float d=mix(1.,ao,.55); reflectedLight.directDiffuse*=mix(vec3(d),vec3(1.),vec3(.12,.0,.0)); reflectedLight.directSpecular*=ao; }`);
}

// אור שחודר לעור: מעבר רך ואדמדם בין אור לצל, במקום קו חד.
const skinShader = (u) => Object.assign((s) => {
  Object.assign(s.uniforms, u);
  vert(s, "attribute float _scalp; attribute float _wet; varying float vScalp; varying float vWet; varying vec3 vP;", "vScalp=_scalp; vWet=_wet; vP=position;");
  frag(s, "#include <common>", `varying float vScalp; varying float vWet; varying vec3 vP; uniform vec3 scatter; uniform sampler2D faceMap; uniform sampler2D faceH;
    // מפת הפנים מכסה מלבן אחד מתוך מפת העור, בחדות כפולה
    const vec4 FB=vec4(.75,.390625,.25,.25); vec2 fuv; float inFace; float lipK; uniform vec3 tint; uniform float sat; uniform float tone; uniform mat3 turn; uniform vec3 hairRoot; uniform float poreScale; uniform float poreAmount; uniform float faceBump; ${NOISE}
    float pore(vec2 p){ return vn(p)*.55+vn(p*2.3+7.)*.3+vn(p*.31+3.)*.35; }`);
  frag(s, "#include <map_fragment>", `{ fuv=(vMapUv-FB.xy)/FB.zw; vec2 fe=min(fuv,1.-fuv); inFace=smoothstep(0.,.06,min(fe.x,fe.y));
      vec4 fc=texture2D(faceMap,fuv); diffuseColor.rgb=mix(diffuseColor.rgb,fc.rgb,inFace);
      lipK=inFace*smoothstep(.11,.24,(fc.r-fc.g)/(fc.r+.05)-.30); }
    { vec3 c=diffuseColor.rgb; float l=dot(c,vec3(.25,.65,.1));
      c=mix(vec3(l),c,sat)*tint;
      float a=vn(vP.xy*38.+vP.z*21.), b=vn(vP.yx*95.+vP.z*60.);      // גוון עור לא אחיד
      c*=1.+vec3(.05,.075,.075)*(a-.5)+vec3(.03,.05,.05)*(b-.5);
      if(tone>.01&&vP.z>0.){ float x=abs(vP.x), y=vP.y, m=smoothstep(.17,.2,y)*(1.-smoothstep(.305,.33,y))*tone;
        float d0=x/.007, d1=(x-.064-.25*(y-.22))/.012, r=0.; for(int i=0;i<2;i++){ float d=(y-(.226+.040*float(i))+.12*x)/.007; r+=exp(-d*d); }
        c*=1.-m*(vec3(.13,.17,.18)*exp(-d0*d0)+vec3(.12,.16,.17)*exp(-d1*d1)+vec3(.07,.09,.1)*r*(1.-smoothstep(.05,.066,x))); }
      diffuseColor.rgb=mix(c,hairRoot,(.45*smoothstep(-.05,.05,vScalp)+.47*smoothstep(.03,.14,vScalp))); diffuseColor.rgb*=mix(vec3(1.),vec3(.95,.74,.70),vWet*.8); }`);
  frag(s, "#include <lights_physical_pars_fragment>", `
    void RE_Direct_Skin(const in IncidentLight l,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 gc,const in PhysicalMaterial m,inout ReflectedLight r){
      float nl=dot(gn,l.direction);
      vec3 wrap=clamp((vec3(nl)+scatter)/((1.+scatter)*(1.+scatter)),0.,1.)-vec3(clamp(nl,0.,1.));
      r.directDiffuse+=max(wrap,vec3(-.2))*l.color*BRDF_Lambert(m.diffuseColor);
      RE_Direct_Physical(l,gp,gn,gv,gc,m,r);
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Skin`);
  frag(s, "#include <normal_fragment_maps>", `
    { vec2 e=vec2(1./1024.,0.); float c=texture2D(faceH,fuv).r; vec2 g=vec2(texture2D(faceH,fuv+e.xy).r-c,texture2D(faceH,fuv+e.yx).r-c)*faceBump*inFace;
      vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
      vec3 T=normalize(px*uy.y-py*ux.y+1e-9),B=normalize(py*ux.x-px*uy.x+1e-9); normal=normalize(normal-T*g.x-B*g.y); }
    { vec2 q=vMapUv*poreScale; float fade=1.-smoothstep(.25,1.1,max(length(dFdx(q)),length(dFdy(q))));
      float c=pore(q),e=.35; vec2 g=vec2(pore(q+vec2(e,0.))-c,pore(q+vec2(0.,e))-c)*poreAmount*fade*(1.-inFace);
      vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
      vec3 T=normalize(px*uy.y-py*ux.y+1e-9),B=normalize(py*ux.x-px*uy.x+1e-9);
      normal=normalize(normal-T*g.x-B*g.y); }`);
  // הגדרת בטן, רק כשיש הרבה שריר ומעט שומן
  frag(s, "#include <normal_fragment_maps>", `if(tone>.01&&vP.z>0.){
      vec2 p=vec2(abs(vP.x),vP.y); float m=smoothstep(.15,.175,p.y)*(1.-smoothstep(.30,.33,p.y)), in1=1.-smoothstep(.055,.075,p.x);
      float k=sign(vP.x), d0=p.x/.012, d1=(p.x-.064-.25*(p.y-.22))/.02, gx=k*(exp(-d0*d0)*d0*1.0+exp(-d1*d1)*d1*.9), gy=0.;
      for(int i=0;i<2;i++){ float d=(p.y-(.226+.040*float(i))+.12*p.x)/.012; gy+=exp(-d*d)*d*.6*in1; }
      vec3 g=vec3(-gx,-gy,0.)*m*tone*.62; normal=normalize(normal+(viewMatrix*vec4(turn*g,0.)).xyz); }`);
  frag(s, "#include <roughnessmap_fragment>", `roughnessFactor*=mix(.82,1.2,vn(vP.xy*26.+vP.z*17.))*mix(.92,1.08,pore(vMapUv*poreScale*.5));
    { float shine=exp(-pow(vP.x/.028,2.))*smoothstep(.69,.72,vP.y); roughnessFactor*=1.-.14*inFace*shine;      // מצח ואף מבריקים מעט יותר
      roughnessFactor=mix(roughnessFactor,.36,lipK*.8); roughnessFactor=mix(roughnessFactor,.12,smoothstep(.45,.9,vWet)); }`);
}, { key: "skin" });

// ריסים תחתונים עדינים יותר מהעליונים
const lashShader = (s) => { vert(s, "attribute float _low; varying float vLow;", "vLow=_low;"); frag(s, "#include <common>", "varying float vLow;"); frag(s, "#include <map_fragment>", "diffuseColor.a*=mix(.95,.38,vLow);"); };

// עין: השתקפות רכה אחת של חלון האור, במקום נקודה חדה
const eyeShader = (s) => frag(s, "#include <emissivemap_fragment>", `{ vec3 r=reflect(-normalize(vViewPosition),normal); vec3 k=normalize((viewMatrix*vec4(.30,.52,.80,0.)).xyz);
    vec3 a=normalize(cross(vec3(0.,1.,0.),k)), b=cross(k,a); vec2 q=abs(vec2(dot(r,a),dot(r,b)))/vec2(.13,.17);
    totalEmissiveRadiance+=vec3(1.,.97,.93)*.85*(1.-smoothstep(.75,1.,max(q.x,q.y)))*step(0.,dot(r,k)); }`);

// בד: מרקם סריג עדין, רצועת גומי בשוליים, תפר, ולגופייה צדדים בגוון נוסף
const FOLDS = `
  float crease(float x){ x=fract(x)-.5; return exp(-x*x*38.); }                       // קפל צר בין אזורים מתוחים
  float folds(vec3 p,bool top){
    float w=vn(p.xy*17.+p.z*9.), h=0., s=abs(p.x);
    if(top){ float a=smoothstep(.29,.31,p.y)*(1.-smoothstep(.335,.365,p.y));
      h+=a*.45*crease(p.y*62.+w*1.5+s*7.)*smoothstep(.01,.06,s);                         // מתחת לחזה
    } else { vec2 d=vec2(s,p.y+.05); float r=length(d), t=atan(d.y,d.x);
      float fr=smoothstep(-.02,.05,p.z)+.8*smoothstep(.02,-.06,p.z);
      h+=fr*smoothstep(.022,.06,r)*exp(-pow((r-.07)/.045,2.))*crease(t*1.7+w*1.5+.2)*.6;                       // קרניים מהמפשעה
      h+=exp(-pow((p.y-.108)/.022,2.))*crease(p.y*50.+w*2.2+s*5.)*.55;                  // מתחת לחגורה
      h+=exp(-pow((p.y+.155)/.03,2.))*crease(p.y*46.+w*2.4)*.35; }                      // מעל הברך
    return h; }`;
// בגוף גדול או שרירי העור נוגע בבד מבפנים. במקומות שרחוקים מהידיים הבד מצויר כ-2 ס"מ קרוב יותר, כדי שעור לא יבצבץ
const closer = (where) => Object.assign((s) => { s.vertexShader = s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
  { vec3 p=position; vec4 near=projectionMatrix*(mvPosition+vec4(0.,0.,.02*${where},0.)); gl_Position.z=near.z/near.w*gl_Position.w; }`); }, { key: where });
const WAISTBAND = "smoothstep(.07,.11,p.y)*smoothstep(0.,.03,p.z)*(1.-smoothstep(.12,.15,abs(p.x)))", STRAPS = "smoothstep(.41,.45,p.y)";

const clothShader = (band, second, panels, baseY = .3) => Object.assign((s) => {
  s.uniforms.band = { value: band }; s.uniforms.second = { value: new THREE.Color(second) };
  vert(s, `attribute float _hem; varying float vHem; varying vec3 vP; ${panels ? "attribute float _panel;" : ""} varying float vPanel;`,
    `vHem=_hem; vP=position; vPanel=${panels ? "_panel" : "-1."};`);
  frag(s, "#include <common>", `uniform float band; uniform vec3 second; ${NOISE} ${FOLDS} varying float vHem; varying vec3 vP; varying float vPanel; float trim;`);
  frag(s, "#include <map_fragment>", `
    float aa=fwidth(vHem)+.003, wide=${panels ? "vP.y<uBase+.05?band:.055" : "band"};
    trim=1.-smoothstep(wide-aa,wide+aa,vHem);
    float pa=fwidth(vPanel)+.004, pan=smoothstep(-pa,pa,vPanel);
    diffuseColor.rgb=mix(diffuseColor.rgb,second,max(pan,${panels ? "trim" : "0."}));
    float seam=max(1.-smoothstep(.006,.006+aa,abs(vHem-wide)),${panels ? "(1.-smoothstep(.007,.007+pa,abs(vPanel)))*(1.-trim)" : "0."});
    diffuseColor.rgb*=1.-.45*seam;`.replace("uBase", (baseY - .02).toFixed(3)));
  frag(s, "#include <normal_fragment_maps>", `
    { float h=folds(vP,${panels ? "true" : "false"})*.0011*(1.-trim); vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec3 r1=cross(py,normal),r2=cross(normal,px); float det=dot(px,r1);
      vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); normal=normalize(abs(det)*normal+g); }
    { vec3 q=vP*1500.; float fade=1.-smoothstep(.4,1.6,length(fwidth(q)));
      normal=normalize(normal+fade*.12*vec3(sin(q.x+q.z),sin(q.y*1.3+q.x*.5),0.));
      float rq=vP.y*2600., rf=1.-smoothstep(.5,1.8,fwidth(rq)); normal=normalize(normal+vec3(0.,trim*rf*.16*sin(rq),0.)); }`);
}, { key: "cloth" + (panels ? "p" : "") });

// שיער: שערות לאורך כיוון הסירוק, וברק שנע לרוחבן כמו בשיער אמיתי
const hairShader = (u, cap) => Object.assign((s) => {
  Object.assign(s.uniforms, u);
  vert(s, "attribute vec3 _flow; attribute vec4 _str; varying vec3 vFlow; varying vec4 vStr;", "vStr=_str;");
  vert(s, "", "{ vec3 fl=_flow;\n#ifdef USE_SKINNING\nfl=(skinMatrix*vec4(fl,0.)).xyz;\n#endif\nvFlow=normalMatrix*fl; }", "#include <skinnormal_vertex>");
  frag(s, "#include <common>", `varying vec3 vFlow; varying vec4 vStr; uniform vec3 shine; ${NOISE}
    float hs; float layer(vec2 q,float k){ vec2 p=q*k; return mix(.5,vn(p),1.-smoothstep(.35,1.1,max(length(dFdx(p)),length(dFdy(p))))); }`);
  frag(s, "#include <map_fragment>", cap ? `
    vec2 q=normalize(vStr.xy)*1.; hs=layer(q,34.)*.45+layer(q+3.,95.)*.35+layer(q+9.,260.)*.2;
    float t=-.05+.24*(layer(q,720.)*.5+layer(q,360.)*.35+layer(q,140.)*.15); diffuseColor.a=smoothstep(t-.06,t+.08,vStr.w);` : `
    vec2 q=vec2(vStr.x,vStr.y*.12); hs=layer(q,40.)*.4+layer(q+3.,110.)*.35+layer(q+9.,300.)*.25;
    float e=abs(vStr.z), t=.45+.5*layer(vec2(vStr.x,vStr.y*.1),75.);
    diffuseColor.a=(1.-smoothstep(t,t+.22,e))*(1.-smoothstep(.80,1.,vStr.w+.22*(layer(vec2(vStr.x,1.),60.)-.5)))*(1.-smoothstep(.9,2.6,fwidth(vStr.z)));`);
  frag(s, "#include <map_fragment>", "", false);
  frag(s, "#include <alphamap_fragment>", "diffuseColor.rgb*=mix(.35,1.75,smoothstep(.2,.8,hs));");
  s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>",
    THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, "float faceDirection = 1.0;"));
  frag(s, "#include <lights_physical_pars_fragment>", `
    float kk(vec3 T,vec3 H,float p){ float d=dot(T,H); return smoothstep(-1.,0.,d)*pow(max(1.-d*d,0.),p*.5); }
    void RE_Direct_Hair(const in IncidentLight l,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 gc,const in PhysicalMaterial m,inout ReflectedLight r){
      float nl=dot(gn,l.direction), w=clamp((nl+.35)/1.35,0.,1.);
      r.directDiffuse+=w*l.color*BRDF_Lambert(m.diffuseColor);
      vec3 T=normalize(vFlow), H=normalize(l.direction+gv); float sh=(hs-.5)*.55;
      r.directSpecular+=w*l.color*(shine*.055*kk(normalize(T+gn*(sh-.08)),H,130.)+m.diffuseColor*.9*kk(normalize(T+gn*(sh+.14)),H,38.)*(.4+hs));
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Hair`);
}, { key: cap ? "cap" : "tail" });

export class Avatar {
  constructor(scene, map) {
    this.root = THREE.cloneSkinned(scene);
    this.info = scene.userData;
    this.map = map;
    this.mesh = {};
    this.root.traverse((o) => { if (o.isSkinnedMesh) this.mesh[o.name] = o; });
    this.bones = Object.values(this.mesh)[0].skeleton.bones;
    this.bone = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    // שלד אחד לכל חלקי הדמות, ולא משותף עם הדמות השנייה
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    for (const m of Object.values(this.mesh)) this.attach(m);
    this.rest = this.info.bones.map((n) => this.bone[n].getWorldPosition(new THREE.Vector3()));
    const U = (value) => ({ value }), C = (h) => U(new THREE.Color(h));
    this.skinU = { scatter: U(new THREE.Vector3()), tint: U(new THREE.Vector3()), sat: U(1), tone: U(0), turn: U(new THREE.Matrix3()), poreScale: U(900), poreAmount: U(.3), faceBump: U(1.6), faceMap: U(null), faceH: U(map.face_h), hairRoot: C(0x120b08) };
    this.hairU = { shine: C(0xffe2c4) };
    this.materials();
    this.setShape({ muscle: .5, fat: .5 });
  }

  attach(m) { m.bind(this.skeleton, m.bindMatrix); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }

  materials() {
    const P = (o) => new THREE.MeshPhysicalMaterial(o), { map, mesh } = this;
    mesh.body.material = patch(P({ roughness: .5, specularIntensity: .6, sheen: .2, sheenRoughness: .45 }), skinShader(this.skinU), occlusion);
    mesh.eyes.material = patch(P({ map: map.eye_brown, color: 0xffffff, roughness: .1, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: .5, transparent: true, alphaTest: .02 }), eyeShader, occlusion);
    const card = (m, o) => P({ map: m, side: THREE.DoubleSide, transparent: true, ...o });
    mesh.eyebrows.material = card(map.brow, { roughness: .8, depthWrite: false, color: 0x21130c });
    mesh.eyelashes.material = patch(card(map.lash, { roughness: .8, depthWrite: false, color: 0x120c0a }), lashShader);
    this.hairMaterial = (cap) => (o) => patch(P({ color: 0x1a110d, roughness: .75, specularIntensity: .12, side: THREE.DoubleSide, ...o }), hairShader(this.hairU, cap), occlusion);
    this.layers(mesh.cap, this.hairMaterial(true));
    const cloth = (c, r) => P({ color: c, roughness: r, sheen: .5, sheenRoughness: .5, sheenColor: 0x5a6a8c, side: THREE.DoubleSide });
    mesh.shorts.material = patch(cloth(0x1d2439, .74), clothShader(.42, 0x262b38), occlusion, closer(WAISTBAND));
    mesh.top.material = patch(cloth(0x1d2439, .7), clothShader(.27, 0x343842, true), occlusion, closer(STRAPS));
    const knit = (s) => { vert(s, "varying vec3 vP;", "vP=position;"); frag(s, "#include <common>", "varying vec3 vP;");
      frag(s, "#include <normal_fragment_maps>", "{ vec3 q=vP*1100.; float f=1.-smoothstep(.15,.6,length(fwidth(q))); normal=normalize(normal+f*.22*vec3(sin(q.x+q.z),sin(q.y),0.)); }"); };
    mesh.headband.material = patch(P({ color: 0x15171d, roughness: .85, sheen: .4, sheenRoughness: .5, sheenColor: 0x555a66, side: THREE.DoubleSide }), knit, occlusion);
    mesh.shoes.material = patch(P({ map: map.shoes, normalMap: map.shoes_n, roughness: .75, side: THREE.DoubleSide }), occlusion);
  }

  // שיער בשני מעברים: קודם החלק האטום, ואחריו הקצוות השקופים.
  layers(m, make) {
    m.material = make({ alphaTest: .5 });
    const soft = m.clone();
    soft.material = make({ transparent: true, depthWrite: false, alphaTest: .02 });
    soft.renderOrder = 2; soft.castShadow = false; soft.frustumCulled = false;
    m.parent.add(soft);
    soft.skeleton = m.skeleton; soft.bindMatrix = m.bindMatrix;
    soft.morphTargetInfluences = m.morphTargetInfluences;
    m.userData.soft = soft;
  }

  setSkin({ kind, body, face }) {
    const m = this.mesh.body.material, dark = kind === "dark", u = this.skinU;
    u.faceMap.value = face; m.map = body; m.needsUpdate = true;
    m.sheenColor.set(dark ? 0x9a7060 : 0xffc9b0); m.roughness = dark ? .56 : .5; u.faceBump.value = dark ? 1.1 : 1.6;
    u.scatter.value.set(...(dark ? [.16, .08, .05] : [.32, .13, .07]));
    u.tint.value.set(...(dark ? [.92, .96, 1.02] : [.93, .85, .81])); u.sat.value = dark ? .62 : .84;
    this.mesh.eyes.material.color.set(dark ? 0xd2c8c0 : 0xfaf5f1);
  }

  setHair(kind, scene) {
    const name = "hair_" + kind;
    if (!this.mesh[name]) {
      let m; scene.traverse((o) => { if (o.isSkinnedMesh) m = o; });
      m = this.mesh[name] = m.clone(); this.root.add(m); this.attach(m);
      m.morphTargetInfluences = this.mesh.body.morphTargetInfluences.slice(0, m.geometry.morphAttributes.position.length);
      this.layers(m, this.hairMaterial(false));
    }
    for (const [n, m] of Object.entries(this.mesh)) if (n.startsWith("hair_")) m.visible = m.userData.soft.visible = n === name;
  }

  // muscle ו-fat מתוך shapeFor: 0 עד 1 הוא הטווח של MakeHuman. מתחת ל-0.15 הגוף נעשה רך יותר, ומעל 1 ממשיכים באותו כיוון.
  // tone: הגדרת בטן, 0 עד 1. height במטרים.
  setShape({ muscle, fat, tone = 0, strong: firm = 0, trim = 0 }, height = 1.65) {
    const cell = (x) => { const w = [0, 0, 0], i = x < .5 ? 0 : 1, f = x * 2 - i; w[i] = 1 - f; w[i + 1] = f; return w; };
    // גוף גדול, מעל own: גוף רך ממשיך בשינוי שבין m0w1 ל-m0w2, וגוף שרירי הולך לכיוון big. אותו חישוב כמו ב-build.py
    const strong = Math.min(1, Math.max(0, (muscle - .15) / .7)), own = Math.min(fat, 1 - .3 * strong), more = fat - own;
    const m = cell(Math.max(0, muscle)), f = cell(own), w = {}, mild = Math.max(0, .15 - muscle) / .6;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) w[`m${i}w${j}`] = m[i] * f[j];
    w.m0w2 += more * (1 - strong); w.m0w1 -= more * (1 - strong);
    w.mild = mild; w.m0w1 -= mild;      // יותר שומן באותו משקל
    w.big = more * strong; w.m2w1 -= .6 * more * strong; w.m2w2 -= .4 * more * strong;
    w.strong = firm; w.trim = trim;
    const { targets, joints, height: H } = this.info;
    const infl = targets.map((t) => w[t] || 0);
    for (const o of Object.values(this.mesh)) o.morphTargetInfluences.forEach((_, i, all) => { all[i] = infl[i]; });
    // מפרקים לפי מבנה הגוף
    const pos = this.rest.map((p) => p.clone());
    infl.forEach((x, i) => { if (x) pos.forEach((p, k) => { p.x += x * joints[i][k * 3]; p.y += x * joints[i][k * 3 + 1]; p.z += x * joints[i][k * 3 + 2]; }); });
    const at = Object.fromEntries(this.info.bones.map((n, i) => [n, pos[i]]));
    this.at = at;
    for (const b of this.bones) {
      const p = at[b.name], q = b.parent?.isBone ? at[b.parent.name] : new THREE.Vector3();
      b.position.copy(p).sub(q);
    }
    this.bones.forEach((b, i) => this.skeleton.boneInverses[i].makeTranslation(-at[b.name].x, -at[b.name].y, -at[b.name].z));
    this.skinU.tone.value = tone;
    this.mesh.body.onBeforeRender = () => this.skinU.turn.value.setFromMatrix4(this.root.matrixWorld);
    const h = H[0] + infl.reduce((s, x, i) => s + x * (H[i + 1] - H[0]), 0);
    this.root.scale.setScalar(height / h);
    this.stand();
  }

  aim(name, child, dir, twist = 0) {
    const a = this.at[name], b = this.at[child], bone = this.bone[name];
    const world = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), dir.clone().normalize());
    if (twist) world.premultiply(new THREE.Quaternion().setFromAxisAngle(dir.clone().normalize(), twist));
    const parent = new THREE.Quaternion(); let p = bone.parent; const chain = [];
    while (p?.isBone) { chain.unshift(p); p = p.parent; }
    chain.forEach((x) => parent.multiply(x.quaternion));
    bone.quaternion.copy(parent.invert().multiply(world));
  }

  // יד רפויה: האצבעות צמודות ומעט כפופות, והאגודל לידן
  curl(s, k) {
    const at = this.at, w = at["hand_" + s], d = (n) => at[n + s].clone().sub(w), dir = (f, i = 1) => at[`${f}_0${i + 1}_${s}`].clone().sub(at[`${f}_0${i}_${s}`]).normalize();
    const palm = d("index_01_").cross(d("pinky_01_")).multiplyScalar(-k).normalize(), mid = dir("middle");
    ["index", "middle", "ring", "pinky"].forEach((f, i) => {
      const own = dir(f), to = own.clone().lerp(mid, .85).normalize();
      [.13 + i * .045, .30 + i * .05, .2].forEach((x, j) => {
        const seg = j < 2 ? dir(f, j + 1) : own, axis = seg.clone().cross(palm).normalize(), q = new THREE.Quaternion().setFromAxisAngle(axis, x);
        if (!j) q.multiply(new THREE.Quaternion().setFromUnitVectors(own, to));
        this.bone[`${f}_0${j + 1}_${s}`].quaternion.copy(q);
      });
    });
    const t = dir("thumb"), to = t.clone().lerp(mid, .5).addScaledVector(palm, .12).normalize();
    this.bone["thumb_01_" + s].quaternion.setFromUnitVectors(t, to);
  }

  // עמידה ישרה ורגועה, זהה בכל מבנה גוף: רגליים ברוחב הירכיים, זרועות קרובות לגוף ומרפקים מעט כפופים
  stand() {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.bones.forEach((b) => b.quaternion.identity());
    for (const [s, k] of [["l", 1], ["r", -1]]) {
      this.aim("upperarm_" + s, "lowerarm_" + s, V(k * .25, -1, -.06), k * -.15);
      this.aim("lowerarm_" + s, "hand_" + s, V(k * .05, -1, .20), k * -.25);
      this.aim("hand_" + s, "middle_01_" + s, V(k * .0, -1, .16), k * -.45);
      this.curl(s, k);
    }
    for (const [s, k] of [["l", 1], ["r", -1]]) {
      this.aim("thigh_" + s, "calf_" + s, V(k * .035, -1, .02));
      this.aim("calf_" + s, "foot_" + s, V(k * .035, -1, -.05));
      const f = this.bone["foot_" + s], q = f.parent.parent.quaternion.clone().multiply(f.parent.quaternion);
      f.quaternion.copy(q.invert());
    }
    this.root.updateMatrixWorld(true);
    const foot = this.bone.foot_l.getWorldPosition(V(0, 0, 0)).y - this.root.position.y;
    this.root.position.y = (this.at.foot_l.y - this.at.Root.y) * this.root.scale.x - foot;
  }
}

// סטודיו: אור חם ורך, רקע בז׳, וצל אחד מתחת לרגליים
export function studio(renderer, scene) {
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  scene.background = canvas(512, 512, (g) => {
    const v = g.createLinearGradient(0, 0, 0, 512);
    [[0, "#c9c0b7"], [.45, "#dcd4cb"], [.74, "#d9d0c6"], [.86, "#e6dfd7"], [1, "#e2dad1"]].forEach((x) => v.addColorStop(...x));
    g.fillStyle = v; g.fillRect(0, 0, 512, 512);
    for (const [x, y, r, c] of [[60, 160, 230, "226,234,236"], [470, 190, 250, "250,226,200"]]) {
      const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},.75)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(0, 0, 512, 512);
    }
  });
  // תאורת הסביבה: חדר בהיר עם שלושה משטחי אור רכים
  const room = new THREE.Scene(); room.background = new THREE.Color(0x8f857b);
  const box = (c, i, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  box(0xffe6c8, 7, 3, 4, 4, 2.5, 3); box(0xe4eef6, 3, 3, 4, -4.5, 1.5, 2); box(0xfff0e0, 5, 5, 2, 0, 5, -1); box(0xffe9d2, 4, 1.5, 4, 3.5, 1.5, -4); box(0xdfe9f2, 4, 1.5, 4, -3.5, 1.5, -4);
  box(0xcfc2b4, 1.1, 9, 9, 0, -4, 0);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, .05).texture; scene.environmentIntensity = .72;
  const L = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.target.position.set(0, 1, 0); scene.add(l, l.target); return l; };
  const key = L(0xfff0e0, 1.75, 1.5, 3.4, 2.5);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -.0004; key.shadow.normalBias = .006;
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.2, bottom: -1.2, near: .5, far: 8 });
  L(0xe9f0f5, .55, -2.6, 1.8, 2); L(0xfff0dd, 1.5, 1.8, 2.4, -2.6); L(0xeaf2f8, 1.1, -1.9, 2.2, -2.6);
}

// צל רך מתחת לדמות אחת
export function groundShadow() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const q = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  [[0, .62], [.35, .42], [.7, .12], [1, 0]].forEach(([t, a]) => q.addColorStop(t, `rgba(70,54,42,${a})`));
  g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.95, .62).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.position.y = .001; m.renderOrder = -1; return m;
}
