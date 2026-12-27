// דחיסת הדמות לאתר: avatar.glb הופך לקובץ גוף ולקובץ לכל תסרוקת.
// שימוש: node pack.mjs <תיקיית מקור> <תיקיית יעד>   (צריך את החבילה meshoptimizer)
import { copyFileSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { MeshoptEncoder as E } from "meshoptimizer";

await E.ready;
const [src, dst] = process.argv.slice(2);
const raw = readFileSync(`${src}/avatar.glb`), len = raw.readUInt32LE(12);
const G = JSON.parse(raw.subarray(20, 20 + len)), bin = raw.subarray(28 + len);
const STEP = 4 / 32767;               // דיוק ההזזות: 0.12 מ"מ
const T = { 5126: Float32Array, 5125: Uint32Array, 5121: Uint8Array, 5120: Int8Array };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function read(i) {
  const a = G.accessors[i], v = G.bufferViews[a.bufferView], n = N[a.type], C = T[a.componentType], z = C.BYTES_PER_ELEMENT;
  const step = v.byteStride || n * z, out = new C(a.count * n), at = bin.byteOffset + v.byteOffset, d = new DataView(bin.buffer);
  const get = { 5126: "getFloat32", 5125: "getUint32", 5121: "getUint8", 5120: "getInt8" }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = d[get](at + k * step + c * z, true);
  return { a: out, n, count: a.count, norm: a.normalized, type: a.type, ct: a.componentType };
}

const snap = (x) => ({ ...x, a: x.a.map((v) => Math.round(v / STEP) * STEP) });

function pack(names, file, keepMorph) {
  const J = { asset: G.asset, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [{}, { extensions: { EXT_meshopt_compression: { fallback: true } } }],
    extensionsUsed: ["KHR_mesh_quantization", "EXT_meshopt_compression"], extensionsRequired: ["KHR_mesh_quantization", "EXT_meshopt_compression"] };
  const parts = []; let size = 0, plain = 0; const cost = {};
  const put = (bytes, count, stride, mode, filter, target, tag) => {
    const enc = E.encodeGltfBuffer(bytes, count, stride, mode, 0);
    J.bufferViews.push({ buffer: 1, byteOffset: plain, byteLength: count * stride, ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}), ...(target ? { target } : {}),
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: size, byteLength: enc.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } });
    const pad = -enc.length & 3; parts.push(Buffer.from(enc), Buffer.alloc(pad)); size += enc.length + pad; plain += (count * stride + 3) & ~3;
    cost[tag] = (cost[tag] || 0) + enc.length; return J.bufferViews.length - 1;
  };
  const acc = (o) => J.accessors.push(o) - 1;
  const bounds = (a, n) => { const min = Array(n).fill(Infinity), max = Array(n).fill(-Infinity); for (let i = 0; i < a.length; i++) { min[i % n] = Math.min(min[i % n], a[i]); max[i % n] = Math.max(max[i % n], a[i]); } return { min, max }; };
  const float = (x, bits, tag, ext) => { const n = x.n, f = E.encodeFilterExp(new Float32Array(x.a), x.count, n * 4, bits, "SharedVector"); return acc({ bufferView: put(f, x.count, n * 4, "ATTRIBUTES", "EXPONENTIAL", 34962, tag), componentType: 5126, count: x.count, type: x.type, ...(ext ? bounds(x.a, n) : {}) }); };
  const ints = (x, C, k, tag, ext) => { const n = x.n, st = Math.ceil(n * C.BYTES_PER_ELEMENT / 4) * 4, w = st / C.BYTES_PER_ELEMENT, o = new C(x.count * w);
    for (let i = 0; i < x.count; i++) for (let c = 0; c < n; c++) o[i * w + c] = Math.round(x.a[i * n + c] * k);
    const b = ext ? bounds(Array.from({ length: x.count * n }, (_, i) => o[Math.floor(i / n) * w + i % n]), n) : {};
    return acc({ bufferView: put(new Uint8Array(o.buffer), x.count, st, "ATTRIBUTES", null, 34962, tag), componentType: { Int16Array: 5122, Int8Array: 5120, Uint8Array: 5121, Uint16Array: 5123 }[C.name], normalized: true, count: x.count, type: x.type, ...b }); };
  const shuffle = (x, map, m) => { const a = new x.a.constructor(m * x.n); for (let i = 0; i < x.count; i++) if (map[i] !== 0xffffffff) for (let c = 0; c < x.n; c++) a[map[i] * x.n + c] = x.a[i * x.n + c]; return { ...x, a, count: m }; };

  for (const node of G.nodes.filter((o) => names.includes(o.name))) {
    const m = G.meshes[node.mesh], p = m.primitives[0], idx = new Uint32Array(read(p.indices).a);
    const [map, count] = E.reorderMesh(idx, true, true);
    const at = {}, tag = m.name;
    for (const [k, i] of Object.entries(p.attributes)) {
      const x = shuffle(read(i), map, count);
      if (k === "POSITION") at[k] = float(x, 15, tag, true);
      else if (k === "TEXCOORD_0") at[k] = float(x, 14, tag);
      else if (k === "_AO") at[k] = ints({ ...x, a: x.a.map((v) => Math.min(1, v)) }, Uint8Array, 255, tag);
      else if (k === "_FLOW") at[k] = ints(x, Int8Array, 127, tag);
      else if (k[0] === "_") at[k] = float(x, 12, tag);
      else { at[k] = ints(x, x.a.constructor, 1, tag); if (!x.norm) delete J.accessors[at[k]].normalized; }
    }
    const b16 = count < 65536, ib = b16 ? new Uint16Array(idx) : idx;
    const indices = acc({ bufferView: put(new Uint8Array(ib.buffer), idx.length, b16 ? 2 : 4, "TRIANGLES", null, 34963, tag), componentType: b16 ? 5123 : 5125, count: idx.length, type: "SCALAR" });
    const targets = !keepMorph ? undefined : p.targets.map((t) => ({ POSITION: ints(snap(shuffle(read(t.POSITION), map, count)), Int16Array, 32767, tag + "*", true), NORMAL: ints(shuffle(read(t.NORMAL), map, count), Int8Array, 1, tag + "*") }));
    J.meshes.push({ name: m.name, primitives: [{ attributes: at, indices, ...(targets ? { targets } : {}) }], ...(targets ? { weights: m.weights, extras: m.extras } : {}) });
    J.scenes[0].nodes.push(J.nodes.push({ name: m.name, mesh: J.meshes.length - 1, skin: 0 }) - 1);
  }
  // שלד
  const first = J.nodes.length, sk = G.skins[0], base = sk.joints[0], move = (i) => i - base + first;
  sk.joints.forEach((i) => { const o = { ...G.nodes[i] }; if (o.children) o.children = o.children.map(move); J.nodes.push(o); });
  const ibm = read(sk.inverseBindMatrices);
  J.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: ibm.a.byteLength }); parts.push(Buffer.from(ibm.a.buffer)); size += ibm.a.byteLength;
  J.skins = [{ joints: sk.joints.map(move), inverseBindMatrices: acc({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: ibm.count, type: "MAT4" }), ...(sk.skeleton !== undefined ? { skeleton: move(sk.skeleton) } : {}) }];
  G.scenes[0].nodes.filter((i) => sk.joints.includes(i)).forEach((i) => J.scenes[0].nodes.push(move(i)));
  J.scenes[0].extras = G.scenes[0].extras;
  J.buffers[0].byteLength = size; J.buffers[1].byteLength = plain;
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(-js.length & 3, 32)]);
  const h = Buffer.alloc(20); h.write("glTF"); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + size, 8); h.writeUInt32LE(js.length, 12); h.write("JSON", 16);
  const c = Buffer.alloc(8); c.writeUInt32LE(size, 0); c.write("BIN\0", 4);
  const out = Buffer.concat([h, js, c, ...parts]); writeFileSync(`${dst}/${file}z`, gzipSync(out, { level: 9 }));   // glbz: הקובץ הדחוס עוד פעם ב-gzip, והדפדפן פותח אותו
  console.log(file, (out.length / 1e6).toFixed(2), "MB, gzip", (gzipSync(out, { level: 9 }).length / 1e6).toFixed(2), Object.entries(cost).map(([k, v]) => `${k}:${(v / 1e3).toFixed(0)}`).join(" "));
}

const all = G.meshes.map((m) => m.name), hair = all.filter((n) => n.startsWith("hair_"));
pack(all.filter((n) => !hair.includes(n)), "body.glb", true);
for (const h of hair) pack([h], h + ".glb", true);

// המרקמים שהאתר טוען, וגודל כל קובץ בשביל פס ההתקדמות
const maps = ["skin_light", "skin_dark", "face_light", "face_dark", "face_h", "eye_brown", "brow", "lash", "shoes", "shoes_n"].map((n) => n + ".webp");
for (const f of maps) copyFileSync(`${src}/${f}`, `${dst}/${f}`);
const sizes = Object.fromEntries(readdirSync(dst).filter((f) => /\.(glbz|webp)$/.test(f)).sort().map((f) => [f, statSync(`${dst}/${f}`).size]));
writeFileSync(`${dst}/files.js`, `// נוצר ב-tools/avatar/pack.mjs. גודל כל קובץ בבייטים, בשביל פס ההתקדמות.\nexport const SIZES = ${JSON.stringify(sizes, null, 2)};\n`);
