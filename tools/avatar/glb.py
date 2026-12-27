"""כתיבת קובץ glTF בינארי (GLB), עם morph targets ושלד."""
import json, struct
import numpy as np


class Glb:
    def __init__(self):
        self.j = dict(asset=dict(version="2.0", generator="LiftN tools/avatar"), scene=0,
                      scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[],
                      buffers=[{}])
        self.b = bytearray()

    def acc(self, a, kind, target=None, bounds=False, normalized=False):
        a = np.ascontiguousarray(a)
        comp = {"float32": 5126, "uint32": 5125, "uint16": 5123, "uint8": 5121,
                "int16": 5122, "int8": 5120}[a.dtype.name]
        stride = a.dtype.itemsize * (a.shape[1] if a.ndim > 1 else 1)
        view = dict(buffer=0, byteOffset=len(self.b))
        if target:
            view["target"] = target
        pad = -stride % 4
        if a.ndim > 1 and pad:   # כל קודקוד מתחיל בכפולה של 4
            a = np.concatenate([a, np.zeros((len(a), pad // a.dtype.itemsize), a.dtype)], 1)
            view["byteStride"] = stride + pad
        raw = a.tobytes()
        view["byteLength"] = len(raw)
        self.b += raw + b"\0" * (-len(raw) % 4)
        self.j["bufferViews"].append(view)
        c = dict(bufferView=len(self.j["bufferViews"]) - 1, componentType=comp, count=len(a), type=kind)
        if normalized:
            c["normalized"] = True
        if bounds:
            n = {"VEC3": 3, "SCALAR": 1}[kind]
            m = a.reshape(len(a), -1)[:, :n]
            c["min"], c["max"] = m.min(0).tolist(), m.max(0).tolist()
        self.j["accessors"].append(c)
        return len(self.j["accessors"]) - 1

    def mesh(self, name, pos, nrm, uv, tri, joints, weights, dpos, dnrm, names, extra=None):
        s8 = lambda x: np.round(np.clip(x, -1, 1) * 127).astype(np.int8)
        attrs = dict(POSITION=self.acc(pos.astype(np.float32), "VEC3", 34962, True),
                     NORMAL=self.acc(s8(nrm), "VEC3", 34962, normalized=True),
                     TEXCOORD_0=self.acc(uv.astype(np.float32), "VEC2", 34962),
                     JOINTS_0=self.acc(joints.astype(np.uint8), "VEC4", 34962),
                     WEIGHTS_0=self.acc(np.round(weights * 255).astype(np.uint8), "VEC4", 34962, normalized=True))
        for k, x in (extra or {}).items():
            attrs[k] = self.acc(x.astype(np.float32), "SCALAR" if x.ndim == 1 else f"VEC{x.shape[1]}", 34962)
        prim = dict(attributes=attrs, indices=self.acc(tri.astype(np.uint32).ravel(), "SCALAR", 34963),
                    targets=[dict(POSITION=self.acc(p.astype(np.float32), "VEC3", None, True),
                                  NORMAL=self.acc(s8(n), "VEC3", normalized=True))
                             for p, n in zip(dpos, dnrm)])
        self.j["meshes"].append(dict(name=name, primitives=[prim], weights=[0] * len(names),
                                     extras=dict(targetNames=names)))
        self.j["nodes"].append(dict(name=name, mesh=len(self.j["meshes"]) - 1, skin=0))
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)

    def skeleton(self, names, parents, pos):
        first = len(self.j["nodes"])
        for i, n in enumerate(names):
            p = parents[i]
            t = pos[i] - (pos[p] if p >= 0 else 0)
            self.j["nodes"].append(dict(name=n, translation=[float(x) for x in t]))
        for i, p in enumerate(parents):
            if p >= 0:
                self.j["nodes"][first + p].setdefault("children", []).append(first + i)
            else:
                self.j["scenes"][0]["nodes"].append(first + i)
        inv = np.tile(np.eye(4), (len(names), 1, 1))
        inv[:, 3, :3] = -pos          # גלטף שומר לפי עמודות
        self.j["skins"] = [dict(joints=[first + i for i in range(len(names))],
                                inverseBindMatrices=self.acc(inv.reshape(-1, 16).astype(np.float32), "MAT4"))]

    def save(self, path, extras):
        self.j["scenes"][0]["extras"] = extras
        self.j["buffers"][0]["byteLength"] = len(self.b)
        self.j["extensionsUsed"] = self.j["extensionsRequired"] = ["KHR_mesh_quantization"]
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.b)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.b), 0x004E4942) + self.b)
