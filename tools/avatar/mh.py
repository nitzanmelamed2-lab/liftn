"""קריאת נתוני MakeHuman/MPFB (ברישיון CC0) וחישובי הגאומטריה של הדמות."""
import gzip, json, os
from collections import defaultdict
import numpy as np
import scipy.sparse as sp

MUSCLE = ["minmuscle", "averagemuscle", "maxmuscle"]
WEIGHT = ["minweight", "averageweight", "maxweight"]


def load_obj(path):
    """קודקודים, uv, ופאות לפי קבוצה. כל פאה: (אינדקסי קודקוד, אינדקסי uv)."""
    v, vt, faces, group = [], [], defaultdict(list), "main"
    for line in open(path, encoding="utf8", errors="ignore"):
        p = line.split()
        if not p:
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g":
            group = p[1] if len(p) > 1 else "main"
        elif p[0] == "f":
            c = [x.split("/") for x in p[1:]]
            faces[group].append(([int(x[0]) - 1 for x in c],
                                 [int(x[1]) - 1 if len(x) > 1 and x[1] else 0 for x in c]))
    return np.array(v), np.array(vt or [[0, 0]]), faces


class Base:
    def __init__(self, data):
        self.data = data
        self.v, self.vt, self.faces = load_obj(f"{data}/3dobjs/base.obj")
        self.n = len(self.v)
        self._cache = {}

    def target(self, name):
        if name not in self._cache:
            d = np.zeros((self.n, 3))
            p = f"{self.data}/targets/{name}.target.gz"
            for line in gzip.open(p, "rt"):
                if line.startswith("#") or not line.strip():
                    continue
                i, x, y, z = line.split()
                d[int(i)] = [float(x), float(y), float(z)]
            self._cache[name] = d
        return self._cache[name]

    def corner(self, mi, wi, cfg):
        """צורת הגוף בפינה אחת של רשת שריר × משקל, אישה בוגרת בלבד."""
        m, w = MUSCLE[mi], WEIGHT[wi]
        d = np.zeros((self.n, 3))
        for race, k in cfg["race"].items():
            d += k * self.target(f"macrodetails/{race}-female-young")
        d += self.target(f"macrodetails/universal-female-young-{m}-{w}")
        d += cfg["proportions"] * self.target(
            f"macrodetails/proportions/female-young-{m}-{w}-idealproportions")
        for name, k in cfg.get("breast", {}).items():
            d += k * self.target(f"breast/female-young-{m}-{w}-{name}")
        for name, k in cfg["details"].items():
            d += k * self.target(name)
        return self.v + d

    def height_delta(self, side):
        return self.target(
            f"macrodetails/height/female-young-averagemuscle-averageweight-{side}height")

    def joints(self, rig):
        """מיקום כל עצם כפונקציה לינארית של הקודקודים: מטריצה (עצמות × קודקודים)."""
        names = list(rig)
        rows = []
        for b in names:
            h = rig[b]["head"]
            if h["strategy"] == "CUBE":
                idx = sorted({i for f, _ in self.faces[h["cube_name"]] for i in f})
            elif h["strategy"] == "MEAN":
                idx = h["vertex_indices"]
            else:
                idx = [h["vertex_index"]]
            rows.append(idx)
        M = sp.lil_matrix((len(names), self.n))
        for r, idx in enumerate(rows):
            for i in idx:
                M[r, i] = 1 / len(idx)
        return names, M.tocsr()


def load_mhclo(path):
    """קובץ התאמה של בגד או שיער לגוף."""
    scale, refs, on, delete = {}, [], False, []
    obj = None
    for line in open(path, encoding="utf8", errors="ignore"):
        p = line.split()
        if not p or p[0].startswith("#"):
            continue
        if p[0] in ("x_scale", "y_scale", "z_scale"):
            scale["xyz".index(p[0][0])] = (int(p[1]), int(p[2]), float(p[3]))
            on = False
        elif p[0] == "obj_file":
            obj = p[1]
        elif p[0] == "verts":
            on = True
        elif p[0] == "delete_verts":
            on = False
        elif on:
            try:
                f = [float(x) for x in p]
            except ValueError:
                continue
            refs.append(f if len(f) == 9 else [f[0]] * 3 + [1, 0, 0, 0, 0, 0])
    r = np.array(refs)
    return dict(obj=os.path.join(os.path.dirname(path), obj), scale=scale,
                idx=r[:, :3].astype(int), w=r[:, 3:6], off=r[:, 6:9])


def fit(clo, v):
    s = np.ones(3)
    for a, (i, j, d) in clo["scale"].items():
        s[a] = abs(v[i, a] - v[j, a]) / d
    return (v[clo["idx"]] * clo["w"][:, :, None]).sum(1) + clo["off"] * s


def fit_weights(clo, W):
    """משקלי שלד לבגד, לפי הקודקודים שהוא צמוד אליהם."""
    out = sum(sp.diags(np.clip(clo["w"][:, k], 0, None)) @ W[clo["idx"][:, k]] for k in range(3))
    return normalize(out)


def normalize(W):
    s = np.asarray(W.sum(1)).ravel()
    return sp.csr_matrix(sp.diags(1 / np.maximum(s, 1e-9)) @ W)


def subdivide(faces, uvs, n, nuv):
    """שלב אחד של Catmull-Clark. מחזיר מטריצות, כדי שאותו חישוב יחול על כל מבנה גוף."""
    edges, efaces = {}, defaultdict(list)
    for fi, f in enumerate(faces):
        for a, b in zip(f, f[1:] + f[:1]):
            e = (min(a, b), max(a, b))
            edges.setdefault(e, len(edges))
            efaces[e].append(fi)
    nf, ne = len(faces), len(edges)
    r, c, d = [], [], []

    def add(i, j, k):
        r.append(i); c.append(j); d.append(k)
    F = sp.lil_matrix((nf, n))
    for fi, f in enumerate(faces):
        for i in f:
            F[fi, i] = 1 / len(f)
    F = F.tocsr()
    E, Emid = sp.lil_matrix((ne, n)), sp.lil_matrix((ne, n))
    EF = sp.lil_matrix((ne, nf))
    vf, ve, vb = defaultdict(list), defaultdict(list), defaultdict(list)
    for fi, f in enumerate(faces):
        for i in f:
            vf[i].append(fi)
    for e, k in edges.items():
        fs = efaces[e]
        inner = len(fs) == 2
        for i in e:
            E[k, i] = .25 if inner else .5
            Emid[k, i] = .5
            ve[i].append(k)
            if not inner:
                vb[i].append(e[0] if e[1] == i else e[1])
        if inner:
            for x in fs:
                EF[k, x] = .25
    E = E.tocsr() + EF.tocsr() @ F
    A, B, C = (sp.lil_matrix((n, m)) for m in (n, nf, ne))
    for i in range(n):
        if i not in vf:
            A[i, i] = 1
        elif vb[i]:
            if len(vb[i]) == 2:
                A[i, i] = .75
                for j in vb[i]:
                    A[i, j] = .125
            else:
                A[i, i] = 1
        else:
            k = len(vf[i])
            A[i, i] = (k - 3) / k
            for x in vf[i]:
                B[i, x] = 1 / k / k
            for x in ve[i]:
                C[i, x] = 2 / k / len(ve[i])
    V = A.tocsr() + B.tocsr() @ F + C.tocsr() @ Emid.tocsr()
    M = sp.vstack([V, E, F]).tocsr()
    # uv: חלוקה לינארית בתוך כל פאה
    uvkey, ur, uc, ud = {}, [], [], []

    def uv(ids):
        ids = tuple(sorted(ids))
        if ids not in uvkey:
            k = uvkey[ids] = len(uvkey)
            for i in ids:
                ur.append(k); uc.append(i); ud.append(1 / len(ids))
        return uvkey[ids]
    nfaces, nuvs = [], []
    for fi, (f, t) in enumerate(zip(faces, uvs)):
        m = len(f)
        for k in range(m):
            a, b, z = f[k], f[(k + 1) % m], f[k - 1]
            nfaces.append([a, n + edges[(min(a, b), max(a, b))], n + ne + fi,
                           n + edges[(min(a, z), max(a, z))]])
            nuvs.append([uv([t[k]]), uv([t[k], t[(k + 1) % m]]), uv(t), uv([t[k - 1], t[k]])])
    U = sp.csr_matrix((ud, (ur, uc)), shape=(len(uvkey), nuv))
    return M, U, nfaces, nuvs


def tris(faces):
    out = []
    for f in faces:
        for k in range(1, len(f) - 1):
            out.append([f[0], f[k], f[k + 1]])
    return np.array(out)


def normals(v, t):
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    fn = np.cross(b - a, c - a)
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def load_rig(data):
    d = f"{data}/rigs/standard"
    rig = json.load(open(f"{d}/rig.game_engine.json"))
    return rig.get("bones", rig), json.load(open(f"{d}/weights.game_engine.json"))["weights"]
