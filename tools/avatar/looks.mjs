// ONB-06: מעביר את הצורות מ-looks.py לקודקודים של body.glbz, ושומר אותן ב-app/avatar/model/looks.bin.gz. body.glbz לא משתנה.
// שימוש: node tools/avatar/looks.mjs <הקובץ של looks.py>
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { MeshoptDecoder as D } from "../../app/vendor/three.js";

const MODEL = new URL("../../app/avatar/model/", import.meta.url);
const src = JSON.parse(readFileSync(process.argv[2])), names = Object.keys(src.looks);
await D.ready;
const file = gunzipSync(readFileSync(new URL("body.glbz", MODEL))), len = file.readUInt32LE(12);
const G = JSON.parse(file.subarray(20, 20 + len)), bin = file.subarray(28 + len);
function positions(i) {
  const a = G.accessors[i], x = G.bufferViews[a.bufferView].extensions.EXT_meshopt_compression, out = new Uint8Array(x.count * x.byteStride);
  D.decodeGltfBuffer(out, x.count, x.byteStride, bin.subarray(x.byteOffset, x.byteOffset + x.byteLength), x.mode, x.filter);
  return new Float32Array(out.buffer);
}

// לכל קודקוד: המשולש הקרוב בגוף, והערך שבו. רשת תאים, כדי לא לעבור על כל המשולשים
const { p, tri } = src, CELL = .01, cells = new Map(), key = (x, y, z) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
for (let t = 0; t < tri.length; t += 3) {
  const c = [0, 1, 2].map((k) => (p[tri[t] * 3 + k] + p[tri[t + 1] * 3 + k] + p[tri[t + 2] * 3 + k]) / 3), id = key(...c);
  if (!cells.has(id)) cells.set(id, []);
  cells.get(id).push(t);
}
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function closest(q, t) {                                          // Ericson, Real-Time Collision Detection 5.1.5
  const [a, b, c] = [0, 1, 2].map((k) => p.slice(tri[t + k] * 3, tri[t + k] * 3 + 3)), ab = sub(b, a), ac = sub(c, a);
  const w = (u, v) => { const x = a.map((s, i) => s + ab[i] * u + ac[i] * v), d = sub(q, x); return { d: dot(d, d), w: [1 - u - v, u, v], t }; };
  const ap = sub(q, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return w(0, 0);
  const bp = sub(q, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return w(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return w(d1 / (d1 - d3), 0);
  const cp = sub(q, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return w(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return w(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const k = (d4 - d3) / (d4 - d3 + d5 - d6); return w(1 - k, k); }
  const s = 1 / (va + vb + vc); return w(vb * s, vc * s);
}
function find(q) {
  const [x, y, z] = q.map((v) => Math.floor(v / CELL)); let best = null;
  for (let r = 1; r < 6 && !best; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) for (const t of cells.get(`${x + i},${y + j},${z + k}`) ?? []) { const c = closest(q, t); if (!best || c.d < best.d) best = c; }
  return best;
}

const parts = [], meshes = {}; let at = 0;
const put = (a) => { const b = Buffer.from(a.buffer); parts.push(b, Buffer.alloc(-b.length & 3)); const from = at; at += b.length + (-b.length & 3); return from; };
for (const name of ["body", "shorts", "top"]) {
  const pos = positions(G.meshes.find((m) => m.name === name).primitives[0].attributes.POSITION), count = pos.length / 3; let far = 0;
  const hit = Array.from({ length: count }, (_, i) => { const h = find([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); if (h) far = Math.max(far, h.d); return h; });
  const take = (from, scale, C) => { const o = new C(count * 3); hit.forEach((h, i) => { if (h) for (let c = 0; c < 3; c++) o[i * 3 + c] = Math.round(scale * h.w.reduce((s, w, k) => s + w * from[tri[h.t + k] * 3 + c], 0)); }); return o; };
  meshes[name] = { count, looks: names.map((n) => ({ position: put(take(src.looks[n].d, 32767, Int16Array)), normal: put(take(src.looks[n].n, 127, Int8Array)) })) };
  console.log(name, count, "רחוק מהגוף במ\"מ:", (Math.sqrt(far) * 1000).toFixed(1), "בלי התאמה:", hit.filter((h) => !h).length);
}
const order = G.scenes[0].extras.bones.map((b) => src.bones.indexOf(b));
const head = Buffer.from(JSON.stringify({ names, meshes, joints: names.map((n) => order.flatMap((b) => src.looks[n].joints.slice(b * 3, b * 3 + 3))) }));
const size = Buffer.alloc(4); size.writeUInt32LE(head.length + (-head.length & 3));
writeFileSync(new URL("looks.binz", MODEL), gzipSync(Buffer.concat([size, head, Buffer.alloc(-head.length & 3, 32), ...parts]), { level: 9 }));
const list = new URL("files.js", MODEL), text = readFileSync(list, "utf8").replace(/  "looks\.binz": \d+,\n/, "");
writeFileSync(list, text.replace('  "shoes.webp"', `  "looks.binz": ${statSync(new URL("looks.binz", MODEL)).size},\n  "shoes.webp"`));
