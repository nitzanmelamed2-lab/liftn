// הדמות: טעינה, חומרים, ושינוי מבנה הגוף. בלי נתוני משתמש ובלי רשת מעבר לקבצים שכאן.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const tex = (loader, url, color = true) => loader.loadAsync(url).then((t) => {
  t.flipY = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
});

// אור שחודר לעור: מעבר רך ואדמדם בין אור לצל, במקום קו חד.
function skinShader(material, u) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 _scalp; varying vec2 vScalp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvScalp=_scalp;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb=mix(diffuseColor.rgb,hairRoot,smoothstep(.0,1.,dot(vScalp,hairPick))*.8);`)
      .replace("#include <common>", `#include <common>
        uniform vec3 scatter; uniform vec2 hairPick; uniform vec3 hairRoot; varying vec2 vScalp; uniform float poreScale; uniform float poreAmount;
        float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
        float pore(vec2 p){ return vn(p)*.55+vn(p*2.3+7.)*.3+vn(p*.31+3.)*.35; }`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
        void RE_Direct_Skin(const in IncidentLight l,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 gc,const in PhysicalMaterial m,inout ReflectedLight r){
          float nl=dot(gn,l.direction);
          vec3 wrap=clamp((vec3(nl)+scatter)/((1.+scatter)*(1.+scatter)),0.,1.)-vec3(clamp(nl,0.,1.));
          r.directDiffuse+=max(wrap,vec3(-.2))*l.color*BRDF_Lambert(m.diffuseColor);
          RE_Direct_Physical(l,gp,gn,gv,gc,m,r);
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Skin`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec2 q=vMapUv*poreScale; float fade=1.-smoothstep(.25,1.1,max(length(dFdx(q)),length(dFdy(q))));
          float c=pore(q),e=.35; vec2 g=vec2(pore(q+vec2(e,0.))-c,pore(q+vec2(0.,e))-c)*poreAmount*fade;
          vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
          vec3 T=normalize(px*uy.y-py*ux.y+1e-9),B=normalize(py*ux.x-px*uy.x+1e-9);
          normal=normalize(normal-T*g.x-B*g.y); }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        { float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1)); roughnessFactor*=mix(.92,1.08,pore(vMapUv*poreScale*.5)); }`);
  };
}

// בד: מרקם סריג עדין, שפה כהה יותר ותפר
function clothShader(material, band) {
  material.onBeforeCompile = (s) => {
    s.uniforms.band = { value: band };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float _hem; varying float vHem; varying vec3 vP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHem=_hem; vP=position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float band; varying float vHem; varying vec3 vP;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float aa=fwidth(vHem)+.004;
        float inBand=1.-smoothstep(band-aa,band+aa,vHem);
        float line=1.-smoothstep(.008,.008+aa,abs(vHem-band));
        diffuseColor.rgb*=1.-.16*inBand-.35*line;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec3 q=vP*1500.; float fade=1.-smoothstep(.4,1.6,length(fwidth(q)));
          normal=normalize(normal+fade*.10*vec3(sin(q.x+q.z),sin(q.y*1.3+q.x*.5),0.)); }`);
  };
}

export async function loadAvatar(dir) {
  const tl = new THREE.TextureLoader();
  const names = ["skin_light", "skin_dark", "eye_brown", "brow", "lash", "hair_ponytail", "hair_bob", "shoes"];
  const [gltf, ...maps] = await Promise.all([
    new GLTFLoader().loadAsync(dir + "avatar.glb"),
    ...names.map((n) => tex(tl, `${dir}${n}.webp`)),
  ]);
  const map = Object.fromEntries(names.map((n, i) => [n, maps[i]]));
  return new Avatar(gltf, map);
}

export class Avatar {
  constructor(gltf, map) {
    this.root = gltf.scene;
    this.info = gltf.scene.userData;
    this.map = map;
    this.mesh = {};
    this.root.traverse((o) => { if (o.isSkinnedMesh) this.mesh[o.name] = o; });
    this.bones = Object.values(this.mesh)[0].skeleton.bones;
    this.bone = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    this.rest = this.info.bones.map((n) => this.bone[n].getWorldPosition(new THREE.Vector3()));
    this.skinU = { scatter: { value: new THREE.Vector3(.34, .13, .07) }, poreScale: { value: 900 }, poreAmount: { value: .24 }, hairPick: { value: new THREE.Vector2(1, 0) }, hairRoot: { value: new THREE.Color(0x2a1a12) } };
    this.materials();
    for (const m of Object.values(this.mesh)) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
    this.setSkin("light"); this.setHair("ponytail"); this.setShape(.5, .5);
  }

  materials() {
    const P = (o) => new THREE.MeshPhysicalMaterial(o), { map, mesh } = this;
    const skin = P({ roughness: .52, specularIntensity: .55, sheen: .25, sheenRoughness: .45, sheenColor: 0xffc9b0 });
    skinShader(skin, this.skinU);
    mesh.body.material = skin;
    mesh.eyes.material = P({ map: map.eye_brown, roughness: .12, clearcoat: 1, clearcoatRoughness: .03, transparent: true, alphaTest: .02 });
    const card = (m, o) => new THREE.MeshPhysicalMaterial({ map: m, side: THREE.DoubleSide, transparent: true, ...o });
    mesh.eyebrows.material = card(map.brow, { roughness: .8, depthWrite: false, color: 0x3a2a22 });
    mesh.eyelashes.material = card(map.lash, { roughness: .8, depthWrite: false, color: 0x120c0a });
    for (const h of ["ponytail", "bob"]) this.hair(mesh["hair_" + h], map["hair_" + h], h);
    const cloth = (c, r) => P({ color: c, roughness: r, sheen: .6, sheenRoughness: .5, sheenColor: 0x8899aa, side: THREE.DoubleSide });
    clothShader(mesh.leggings.material = cloth(0x20283a, .68), .42);
    clothShader(mesh.top.material = cloth(0x2b7479, .72), .1);
    mesh.shoes.material = P({ map: map.shoes, roughness: .6, side: THREE.DoubleSide });
  }

  // שיער בשני מעברים: קודם החלק האטום, ואחריו הקצוות השקופים.
  hair(m, t, k) {
    const noFlip = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>",
      THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, "float faceDirection = 1.0;")); };
    const o = { map: t, color: k === "bob" ? 0x9c8a86 : 0xffffff, side: THREE.DoubleSide, roughness: .62, specularIntensity: .16 };
    m.material = new THREE.MeshPhysicalMaterial({ ...o, alphaTest: .55 });
    m.material.onBeforeCompile = noFlip;
    const soft = m.clone();
    soft.material = new THREE.MeshPhysicalMaterial({ ...o, transparent: true, depthWrite: false, alphaTest: .03 });
    soft.material.onBeforeCompile = noFlip;
    soft.renderOrder = 2; soft.castShadow = false; soft.frustumCulled = false;
    m.parent.add(soft);
    soft.skeleton = m.skeleton; soft.bindMatrix = m.bindMatrix;
    soft.morphTargetInfluences = m.morphTargetInfluences;
    m.userData.soft = soft;
  }

  setSkin(k) {
    const m = this.mesh.body.material, dark = k === "dark";
    m.map = this.map["skin_" + k];
    m.sheenColor.set(dark ? 0xb06a48 : 0xffc9b0); m.roughness = dark ? .46 : .52;
    this.skinU.scatter.value.set(...(dark ? [.2, .09, .05] : [.34, .13, .07]));
    m.needsUpdate = true;
    for (const h of ["ponytail", "bob"]) {
      const o = this.mesh["hair_" + h], c = h === "bob" ? 0x9c8a86 : 0xffffff;
      for (const x of [o, o.userData.soft]) x.material.color.set(c).multiplyScalar(dark ? .3 : 1);
    }
  }

  setHair(k) {
    this.skinU.hairPick.value.set(k === "ponytail" ? 1 : 0, k === "bob" ? 1 : 0);
    for (const h of ["ponytail", "bob"]) {
      const m = this.mesh["hair_" + h]; m.visible = m.userData.soft.visible = h === k;
    }
  }

  // muscle ו-fat בין 0 ל-1. height במטרים.
  setShape(muscle, fat, height = 1.65) {
    const cell = (x) => { const w = [0, 0, 0], i = x < .5 ? 0 : 1, f = x * 2 - i; w[i] = 1 - f; w[i + 1] = f; return w; };
    const m = cell(muscle), f = cell(fat), w = {};
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) w[`m${i}w${j}`] = m[i] * f[j];
    const { targets, joints, height: H } = this.info;
    const infl = targets.map((t) => w[t] || 0);
    for (const o of Object.values(this.mesh)) infl.forEach((x, i) => { o.morphTargetInfluences[i] = x; });
    // מפרקים לפי מבנה הגוף
    const pos = this.rest.map((p) => p.clone());
    infl.forEach((x, i) => { if (x) pos.forEach((p, k) => { p.x += x * joints[i][k * 3]; p.y += x * joints[i][k * 3 + 1]; p.z += x * joints[i][k * 3 + 2]; }); });
    const at = Object.fromEntries(this.info.bones.map((n, i) => [n, pos[i]]));
    this.at = at;
    for (const b of this.bones) {
      const p = at[b.name], q = b.parent?.isBone ? at[b.parent.name] : new THREE.Vector3();
      b.position.copy(p).sub(q);
    }
    this.bones.forEach((b, i) => {
      for (const o of Object.values(this.mesh)) o.skeleton.boneInverses[i].makeTranslation(-at[b.name].x, -at[b.name].y, -at[b.name].z);
    });
    const h = H[0] + infl.reduce((s, x, i) => s + x * (H[i + 1] - H[0]), 0);
    this.root.scale.setScalar(height / h);
    this.stand(fat);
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

  // אצבעות מעט כפופות, כמו ביד רפויה
  curl(s, k, amount = 1) {
    const at = this.at, w = at["hand_" + s], d = (n) => at[n + s].clone().sub(w);
    const palm = d("index_01_").cross(d("pinky_01_")).multiplyScalar(-k).normalize();
    ["index", "middle", "ring", "pinky"].forEach((f, i) => {
      const dir = at[`${f}_02_${s}`].clone().sub(at[`${f}_01_${s}`]).normalize();
      const axis = dir.clone().cross(palm).normalize();
      [.16 + i * .05, .38 + i * .05, .28].forEach((x, j) => this.bone[`${f}_0${j + 1}_${s}`].quaternion.setFromAxisAngle(axis, x * amount));
      const side = new THREE.Quaternion().setFromAxisAngle(palm, k * [.10, 0, -.07, -.16][i]);
      this.bone[`${f}_01_${s}`].quaternion.multiply(side);
    });
  }

  // עמידה רגועה: זרועות קרובות לגוף ומרפקים מעט כפופים
  stand(fat = .5) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.bones.forEach((b) => b.quaternion.identity());
    for (const [s, k] of [["l", 1], ["r", -1]]) {
      this.aim("upperarm_" + s, "lowerarm_" + s, V(k * (.21 + .09 * fat), -1, -.05), k * -.15);
      this.aim("lowerarm_" + s, "hand_" + s, V(k * .10, -1, .20), k * -.25);
      this.aim("hand_" + s, "middle_01_" + s, V(k * .0, -1, .16), k * -.45);
      this.curl(s, k);
    }
    for (const [s, k] of [["l", 1], ["r", -1]]) {
      this.aim("thigh_" + s, "calf_" + s, V(k * .035, -1, .02));
      this.aim("calf_" + s, "foot_" + s, V(k * .02, -1, -.06));
      const f = this.bone["foot_" + s], q = f.parent.parent.quaternion.clone().multiply(f.parent.quaternion);
      f.quaternion.copy(q.invert());
    }
    this.root.updateMatrixWorld(true);
    const foot = this.bone.foot_l.getWorldPosition(V(0, 0, 0)).y - this.root.position.y;
    this.root.position.y = (this.at.foot_l.y - this.at.Root.y) * this.root.scale.x - foot;
  }
}

export function studio(renderer, scene) {
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .4;
  const L = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.target.position.set(0, 1, 0); scene.add(l, l.target); return l; };
  const key = L(0xfff1e2, 2.0, 2.0, 2.7, 2.5);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -.0004; key.shadow.normalBias = .006;
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.2, bottom: -1.2, near: .5, far: 8 });
  L(0xf3efec, .9, -2.6, 1.8, 2); L(0xffffff, 1.6, -1.2, 2.6, -2.8);
}
