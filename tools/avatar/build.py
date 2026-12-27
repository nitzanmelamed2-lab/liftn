"""בונה את הדמות: python build.py <תיקיית הנכסים> <תיקיית הפלט>

דורש numpy, scipy, pillow ו-bpy (להצללה בלבד). בתיקיית הנכסים:
mpfb2/   https://github.com/makehumancommunity/mpfb2 (CC0)
system/, skins01/   החבילות מ-https://static.makehumancommunity.org/assets/assetpacks.html (CC0)
shoes02/   אותו אתר. הנעליים של punkduck, ברישיון CC-BY 3.0, אחרי שינוי צבעים והסרת הסימנים
"""
import sys, os, glob
import numpy as np
from PIL import Image, ImageDraw
from mh import *
from glb import Glb

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
base = Base(f"{SRC}/mpfb2/src/mpfb/data")
SCALE = .1                              # דצימטר למטר
U = "expression/units/caucasian/"
CFG = dict(
    race=dict(caucasian=.55, asian=.2, african=.25), proportions=.7,
    details={
        # הבעה רגועה וידידותית: חיוך קל, עיניים מעט רכות
        U + "mouth-corner-puller": .36, "mouth/mouth-angles-up": .3, U + "mouth-elevation": .08,
        U + "eye-left-slit": .12, U + "eye-right-slit": .12,
        U + "eyebrows-left-up": .12, U + "eyebrows-right-up": .12,
        U + "eyebrows-left-inner-up": .5, U + "eyebrows-right-inner-up": .5,
        "eyebrows/eyebrows-angle-up": .45, "head/head-oval": .6, "ears/l-ear-scale-decr": .8, "ears/r-ear-scale-decr": .8,
        "ears/l-ear-wing-decr": .5, "ears/r-ear-wing-decr": .5,
        "torso/measure-shoulder-dist-decr": .5, "neck/neck-scale-vert-incr": .08, "neck/neck-scale-horiz-decr": .35,
        "forehead/forehead-scale-vert-decr": .4, "head/head-age-decr": .2, "head/head-fat-incr": .1,
        "chin/chin-width-decr": .35, "chin/chin-bones-decr": .4, "chin/chin-height-decr": .15,
        "eyes/l-eye-scale-incr": .32, "eyes/r-eye-scale-incr": .32,
        "nose/nose-scale-horiz-decr": .42, "nose/nose-point-width-decr": .2, "nose/nose-volume-decr": .15,
        "cheek/l-cheek-bones-incr": .15, "cheek/r-cheek-bones-incr": .15,
        "mouth/mouth-upperlip-volume-incr": .15, "mouth/mouth-lowerlip-volume-incr": .15,
    })
# במסת שריר גבוהה: הגדרה ברורה יותר של כתפיים, זרועות, גב, בטן ורגליים
MUSCLES = {k: v for k, v in {
    **{f"arms/{a}-{p}-muscle-incr": .3 for a in "lr" for p in ("upperarm", "lowerarm", "upperarm-shoulder")},
    **{f"legs/{a}-{p}-muscle-incr": .4 for a in "lr" for p in ("upperleg", "lowerleg")},
    "torso/torso-muscle-dorsi-incr": .25, "stomach/stomach-tone-incr": .9,
}.items() if os.path.exists(f"{base.data}/targets/{k}.target.gz")}
print("שרירים:", sorted(MUSCLES))
corners = {(m, w): base.corner(m, w, CFG) + (sum(k * base.target(t) for t, k in MUSCLES.items()) if m == 2 else 0)
           for m in range(3) for w in range(3)}
V0 = corners[1, 1]
names, shapes = [], []
for (m, w), v in corners.items():
    if (m, w) != (1, 1):
        names.append(f"m{m}w{w}"); shapes.append(v)
for s in ("min", "max"):
    names.append(f"h{s}"); shapes.append(V0 + base.height_delta(s))
ALL = [V0] + shapes
rig, wdata = load_rig(base.data)
bones, J = base.joints(rig)
W = sp.lil_matrix((base.n, len(bones)))
for b, lst in wdata.items():
    if b in bones:
        for i, k in lst:
            W[i, bones.index(b)] = k
W = W.tocsr()
# קודקודי עזר (טייץ) בלי משקל מקבלים את משקל הקודקוד הקרוב בגוף
miss = np.asarray(W.sum(1)).ravel() < 1e-6
from scipy.spatial import cKDTree
BODY = np.arange(13380)
near = cKDTree(base.v[BODY]).query(base.v)[1]
P = sp.csr_matrix((np.ones(base.n), (np.arange(base.n), np.where(miss, near, np.arange(base.n)))), shape=(base.n,) * 2)
W = normalize(P @ W)

glb = Glb()
info = {}


def clip(field, tri, vals):
    """חיתוך נקי לאורך קו: משאיר את החלק שבו field חיובי, ומוסיף קודקודים על הקו."""
    n = len(field); cut, rows, out = {}, [], []

    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            i, j = k; t = field[i] / (field[i] - field[j])
            cut[k] = n + len(rows); rows.append((i, j, t))
        return cut[k]
    for t in tri:
        s = [field[i] >= 0 for i in t]
        if all(s):
            out.append(t); continue
        if not any(s):
            continue
        poly = []
        for k in range(3):
            i, j = t[k], t[(k + 1) % 3]
            if s[k]:
                poly.append(i)
            if s[k] != s[(k + 1) % 3]:
                poly.append(mid(i, j))
        for k in range(1, len(poly) - 1):
            out.append([poly[0], poly[k], poly[k + 1]])
    if rows:
        i, j, t = map(np.array, zip(*rows))
        def ext(x):
            u = t.reshape((-1,) + (1,) * (x.ndim - 1))
            return np.concatenate([x, x[i] * (1 - u) + x[j] * u])
        vals = [ext(x) for x in vals]
    return np.array(out), vals, set(range(n, n + len(rows)))


def emit(name, faces, uvs, vt, pos_list, weights, levels=0, nrm_faces=None, fields=(), attr=None, rim=.05, round_from=0):
    """שומר רשת אחת. nrm_faces: פאות לחישוב הנורמלים (כל הגוף, גם מה שמוסתר).
    fields: קווי חיתוך של בגד, כפונקציה של המיקום בגוף הבסיס."""
    full = nrm_faces or (faces, uvs)
    keep = {tuple(f) for f in faces}
    flag = np.array([tuple(f) in keep for f in full[0]])
    f, t = full
    n, nuv = len(pos_list[0]), len(vt)
    rest = base.v if len(base.v) == n else pos_list[0]
    pos_list = pos_list + [rest]
    for k in range(levels):
        size = [len(x) for x in f]
        M, Uu, f, t = subdivide(f, t, n, nuv)
        pos_list = [M @ p for p in pos_list]; weights = M @ weights; vt = Uu @ vt
        n, nuv = M.shape[0], Uu.shape[0]
        flag = np.repeat(flag, size)
    T = tris(f)
    nrm = [normals(p, T) for p in pos_list[:-1]]
    if round_from:      # שיער: נורמלים מעוגלים סביב הראש, כדי שהאור לא יחשוף את הלוחות
        for k, p in enumerate(pos_list[:-1]):
            o = p - (J[bones.index("head")] @ ALL[k] + [0, .75, .35]); o /= np.linalg.norm(o, axis=1, keepdims=True)
            m = nrm[k] * np.sign((nrm[k] * o).sum(1, keepdims=True) + 1e-9)
            m = m * (1 - round_from) + o * round_from
            nrm[k] = m / np.linalg.norm(m, axis=1, keepdims=True)
    # איחוד קודקוד + uv לקודקוד אחד
    key, vi, ti, out = {}, [], [], []
    for ok, ff, tt in zip(flag, f, t):
        if not ok:
            continue
        ids = []
        for a, b in zip(ff, tt):
            if (a, b) not in key:
                key[a, b] = len(vi); vi.append(a); ti.append(b)
            ids.append(key[a, b])
        for k in range(1, len(ids) - 1):
            out.append([ids[0], ids[k], ids[k + 1]])
    vi, ti = np.array(vi), np.array(ti)
    D = np.asarray(weights[vi].todense()); uv = vt[ti].copy(); uv[:, 1] = 1 - uv[:, 1]
    P, N, tri = [p[vi] for p in pos_list], [x[vi] for x in nrm], np.array(out)
    extra = {}
    if fields:
        rims = []
        for fn in fields:
            vals = [D, uv, *P, *N]
            tri, vals, new = clip(fn(P[-1]), tri, vals)
            D, uv = vals[:2]; P = vals[2:2 + len(P)]; N = vals[2 + len(P):]
            rims.append(new)
        # שפה מקופלת, כדי שהבד ייראה בעל עובי
        cnt = {}
        for a in tri:
            for i, j in ((a[0], a[1]), (a[1], a[2]), (a[2], a[0])):
                cnt[i, j] = 1
        new = set().union(*rims)
        edge = [(i, j) for i, j in cnt if (j, i) not in cnt and i in new and j in new]
        used = sorted({i for e in edge for i in e}); m = {i: len(uv) + k for k, i in enumerate(used)}
        add = lambda x, y: np.concatenate([x, y])
        P = [add(p, p[used] - q[used] * rim) for p, q in zip(P[:-1], N)] + [add(P[-1], P[-1][used])]
        N = [add(x, x[used]) for x in N]; D = add(D, D[used]); uv = add(uv, uv[used])
        tri = np.concatenate([tri, [[j, i, m[i]] for i, j in edge], [[j, m[i], m[j]] for i, j in edge]])
        extra["_HEM"] = np.min([fn(P[-1]) for fn in fields], axis=0)
        extra["_HEM"][list(m.values())] = 0
    if attr:
        extra.update(attr(P[0], N[0], P[-1]))
    used = np.unique(tri); back = np.zeros(len(uv), int); back[used] = np.arange(len(used)); tri = back[tri]
    P, N, D, uv = [p[used] for p in P], [x[used] for x in N], D[used], uv[used]
    extra = {k: x[used] for k, x in extra.items()}
    top = np.argsort(-D, 1)[:, :4]
    ww = np.take_along_axis(D, top, 1); ww /= ww.sum(1, keepdims=True)
    q = np.round(ww * 255); q[:, 0] += 255 - q.sum(1); ww = q / 255
    PARTS[name] = dict(P=P[:-1], N=N, uv=uv, tri=tri, top=top, ww=ww, extra=extra)


PARTS = {}


def occlusion(rays=72, reach=2.6):
    """הצללה עדינה אפויה: כמה שמיים כל קודקוד רואה, מתוך כל חלקי הדמות יחד."""
    import bpy  # noqa: F401 (טוען את mathutils)
    from mathutils.bvhtree import BVHTree
    def build(names):
        off, vs, fs = 0, [], []
        for k in names:
            vs.append(PARTS[k]["P"][0]); fs.append(PARTS[k]["tri"] + off); off += len(vs[-1])
        return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist())
    # הגוף מוצל רק מהגוף: ליד שולי הבגד הקודקודים דלילים, וצל מהבגד היה יוצא משונן
    trees = dict(body=build(["body", "eyes"]), rest=build([k for k in PARTS if k not in ("eyebrows", "eyelashes", "hair_ponytail", "hair_braid", "cap")]))
    i = np.arange(rays) + .5                       # כיוונים אחידים על כדור
    y = 1 - 2 * i / rays; a = i * np.pi * (1 + 5 ** .5); r = np.sqrt(1 - y * y)
    D = np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)

    def one(p, n, tree):
        tree = trees[tree]
        d = D + n * 1.02; d /= np.linalg.norm(d, axis=1, keepdims=True)
        o = (p + n * .03).tolist(); s = 0.
        for q in d.tolist():
            hit = tree.ray_cast(o, q, reach)[3]
            s += 1 if hit is None else (hit / reach) ** .6
        return s / rays
    import multiprocessing as mp
    global _one
    _one = one
    with mp.get_context("fork").Pool() as pool:
        for k, x in PARTS.items():
            x["extra"]["_AO"] = np.array(pool.starmap(_call, [(p, n, "body" if k == "body" else "rest") for p, n in zip(x["P"][0], x["N"][0])], chunksize=400))


def _call(*a):
    return _one(*a)


def write():
    for name, x in PARTS.items():
        p0, n0 = x["P"][0] * SCALE, x["N"][0]
        glb.mesh(name, p0, n0, x["uv"], x["tri"], x["top"], x["ww"], [p * SCALE - p0 for p in x["P"][1:]],
                 [n - n0 for n in x["N"][1:]], names, x["extra"])
        info[name] = (len(x["uv"]), len(x["tri"]))


def asset(name, path, levels=0, round_from=0, fields=()):
    clo = load_mhclo(path)
    _, vt, groups = load_obj(clo["obj"])
    fs = [x for g in groups.values() for x in g]
    emit(name, [f for f, _ in fs], [t for _, t in fs], vt, [fit(clo, v) for v in ALL],
         fit_weights(clo, W), levels, round_from=round_from, fields=fields)


# ---- בגדים: מתוך "טייץ העזר" של הגוף עצמו, ולכן הם משתנים יחד איתו ----
tights = base.faces["helper-tights"]
tf, tt = [f for f, _ in tights], [t for _, t in tights]
cen = np.array([base.v[f].mean(0) for f in tf])
dom = np.array([bones[i] for i in np.asarray(W.argmax(1)).ravel()])
ARM = {b for b in bones if b.startswith(("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))}
arm = np.array([sum(dom[i] in ARM for i in f) >= 2 for f in tf])
WAIST, HEM, UNDERBUST = 1.62, -1.95, 2.95
leg = (cen[:, 1] < WAIST + .5) & (cen[:, 1] > HEM - .9) & ~arm
top = (cen[:, 1] > UNDERBUST - .8) & (np.abs(cen[:, 0]) < 1.95 + .5 * np.clip(3.9 - cen[:, 1], -.5, 0))


def distance(field):
    """הופך שדה למרחק אמיתי מהקו, כדי שהחיתוך יהיה חלק ולא משונן."""
    def out(p):
        e = .01
        g = np.stack([(field(p + e * d) - field(p - e * d)) / (2 * e) for d in np.eye(3)], 1)
        return field(p) / np.maximum(np.linalg.norm(g, axis=1), .4)
    return out


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


@distance
def neckline(p):
    """צוואר מעוגל. מאחור הוא צר, כי הכתפיות מתכנסות בין השכמות."""
    x = np.abs(p[:, 0]); front = ramp(p[:, 2], -.35, .35)
    f = 4.42 + np.clip(x / .84, 0, 1.6) ** 3.0 * 1.1
    b = 4.55 + np.clip(x / .74, 0, 1.6) ** 1.7 * .95
    return f * front + b * (1 - front) - p[:, 1]


@distance
def armhole(p):
    """כתפייה צרה למעלה. מאחור גב ספורטיבי: הבד נכנס בין השכמות ומתרחב מתחתיהן."""
    x, y = np.abs(p[:, 0]), p[:, 1]; front = ramp(p[:, 2], -.35, .35)
    f = 1.18 + .91 * np.clip((5.1 - y) / 1.35, 0, 1) ** 2.2
    b = 1.18 - .68 * ramp(5.5 - y, 0, 1.1) + 1.5 * np.clip((4.45 - y) / .75, 0, 1) ** 1.8
    return np.maximum(f * front + b * (1 - front) - x, 3.7 - y)


def panel(p0, n0, p):
    """גוון נוסף: צדי הגופייה מלפנים, והגב העליון מאחור."""
    x, y = np.abs(p[:, 0]), p[:, 1]
    front = x - (1.02 + .10 * np.sin((y - 3) * 1.3) + 1.1 * ramp(y, 4.0, 4.75))
    back = y - (3.5 + .5 * np.cos(np.clip(x / 1.3, 0, 1) * np.pi / 2))
    return {"_PANEL": np.where(p[:, 2] > -.02, front, back)}


def smooth_cloth(faces, k):
    """בד מתוח: החלקה קלה, כדי שלא ייצמד לכל קפל."""
    r, c = [], []
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            r += [a, b]; c += [b, a]
    A = sp.csr_matrix((np.ones(len(r)), (r, c)), shape=(base.n,) * 2); A.data[:] = 1
    d = np.asarray(A.sum(1)).ravel()
    L = sp.diags(1 / np.maximum(d, 1)) @ A
    I = sp.diags(np.where(d > 0, .5, 1.))
    return lambda v: v if k == 0 else smooth_cloth.apply(I + .5 * L, v, k)


smooth_cloth.apply = lambda M, v, k: v if k == 0 else smooth_cloth.apply(M, M @ v, k - 1)
body = [x for x in base.faces["body"]]
bf, bt = [f for f, _ in body], [t for _, t in body]
Tb = tris(bf)


def outside(cloth, v, idx, gap):
    """מרחיק את הבד מהגוף: כל קודקוד לפחות gap מעל פני הגוף הקרובים."""
    n = normals(v[:13380], Tb)
    p = cloth.copy()
    tree = cKDTree(v[:13380])
    for _ in range(3):
        d, j = tree.query(p[idx], k=6)
        w = 1 / (d + .02) ** 2; w /= w.sum(1, keepdims=True)
        nn = (n[j] * w[..., None]).sum(1); nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        h = ((p[idx] - (v[j] * w[..., None]).sum(1)) * nn).sum(1)
        p[idx] += nn * np.clip((gap(base.v[idx]) if callable(gap) else gap) - h, 0, None)[:, None]
    return p


def garment(name, mask, smooth, gap, fields, attr=None):
    f = [tf[i] for i in np.where(mask)[0]]; t = [tt[i] for i in np.where(mask)[0]]
    idx = np.unique([i for x in f for i in x])
    S, soft = smooth_cloth(f, smooth), smooth_cloth(f, 2)
    pos = []
    for v in ALL:
        a = S(v)
        for _ in range(10):         # מרחיקים מהגוף ומחליקים את ההזזה, כדי שלא ייווצרו קפלים חדים
            d = outside(a, v, idx, gap) - a
            a = a + soft(d)
        pos.append(a)
    # משקלי השלד של הגוף עצמו, כדי שהבגד יזוז בדיוק איתו
    d, j = cKDTree(V0[BODY]).query(pos[0][idx], k=5); w = 1 / (d + .03) ** 2; w /= w.sum(1, keepdims=True)
    M = sp.csr_matrix((w.ravel(), (np.repeat(idx, 5), j.ravel())), shape=(base.n,) * 2)
    emit(name, f, t, base.vt, pos, normalize(M @ W), levels=2, fields=fields, rim=.045, attr=attr)
    return idx


garment("shorts", leg, 1, .035, [lambda p: WAIST - p[:, 1], lambda p: p[:, 1] - HEM])
garment("top", top, 22, .05, [lambda p: p[:, 1] - UNDERBUST, neckline, armhole], panel)

# ---- גוף: בלי העור שמתחת לבגדים, כך שהדמות לבושה גם בקובץ עצמו ----
bc = np.array([base.v[f].mean(0) for f in bf])
bdom = np.array([sum(dom[i] in ARM for i in f) >= 2 for f in bf])
worn = np.minimum(neckline(bc), armhole(bc))
hide = ~bdom & (((bc[:, 1] < WAIST - .3) & (bc[:, 1] > HEM + .35)) | (bc[:, 1] < -7.25) |
                (bc[:, 1] > UNDERBUST + .4) & (worn > .3))
vis = [i for i in range(len(bf)) if not hide[i]]
# העור שממש מתחת לשולי הבגד שקוע מעט פנימה, כדי שלא יבצבץ בתנועה
_b = base.v[:13380]
under = np.maximum(np.minimum.reduce([neckline(_b), armhole(_b), _b[:, 1] - UNDERBUST]), np.minimum(WAIST - _b[:, 1], _b[:, 1] - HEM))
under[np.abs(_b[:, 0]) > np.where(_b[:, 1] > 1.2, 1.75, 2.4)] = -1
sink = .11 * ramp(under, .0, .28)[:, None]
SKIN = [np.concatenate([v[:13380] - normals(v[:13380], Tb) * sink, v[13380:]]) for v in ALL]


H = f"{SRC}/system"
# ---- שיער ----
# הקרקפת היא פני הראש עצמם, מעט מורחבים. הקוקו בנוי מרצועות דקות. הכול שלנו, בלי נכס חיצוני.
HEAD = np.array([i for i in BODY if base.v[i, 1] > 7.45 and dom[i] == "head"])
AFF = [np.linalg.lstsq(np.c_[base.v[HEAD], np.ones(len(HEAD))], v[HEAD], rcond=None)[0] for v in ALL]
on_head = lambda p: [np.c_[p, np.ones(len(p))] @ a for a in AFF]
LINE = np.array([(2.5, 7.98), (1.2, 7.93), (1.06, 7.72), (.99, 7.5), (.88, 7.3), (.80, 7.1), (.71, 7.1), (.69, 7.33),
                 (.5, 7.39), (.33, 7.31), (.24, 7.08), (.12, 6.85), (-.1, 6.70), (-2, 6.68), (-2, 10), (2.5, 10)])


def hairline(p):
    """מרחק מקו השיער, חיובי בתוך השיער. הקו מצויר על צללית הצד של הראש."""
    q = p[:, [2, 1]]; d = np.full(len(q), 1e9); inside = np.zeros(len(q), bool)
    for a, b in zip(LINE, np.roll(LINE, -1, 0)):
        e = b - a; t = np.clip(((q - a) @ e) / (e @ e), 0, 1)
        d = np.minimum(d, np.linalg.norm(q - a - t[:, None] * e, axis=1))
        with np.errstate(divide="ignore", invalid="ignore"):
            inside ^= ((a[1] > q[:, 1]) != (b[1] > q[:, 1])) & (q[:, 0] < e[0] * (q[:, 1] - a[1]) / (e[1] or 1e-9) + a[0])
    return np.where(inside, d, -d)


ROOT = np.array([0, 8.22, -.12]); AXIS = np.array([0, .62, -.785])      # נקודת הקשירה והכיוון החוצה
E1, E2 = np.array([1., 0, 0]), np.cross(AXIS, [1., 0, 0])


def cap_attr(p0, n0, p):
    d = p - ROOT; d = d - (d @ AXIS)[:, None] * AXIS
    ring = np.stack([d @ E1, d @ E2], 1); r = np.linalg.norm(ring, axis=1, keepdims=True)
    root = np.r_[ROOT, 1] @ AFF[0]
    f = p0 - root; f = f - (f * n0).sum(1, keepdims=True) * n0
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    return {"_FLOW": f, "_STR": np.c_[ring / np.maximum(r, 1e-6), np.zeros(len(p)), hairline(p)]}


def scalp(p0, n0, p):
    out = {"_SCALP": np.where(p[:, 1] > 6.5, hairline(p), -1)}
    if os.environ.get("CHECK"):         # לבדיקה בלבד: עור שאסור שייראה, כי הוא מתחת לבגד
        a = np.minimum(np.minimum(neckline(p), armhole(p)), p[:, 1] - UNDERBUST); b = np.minimum(WAIST - p[:, 1], p[:, 1] - HEM)
        arms = np.isin(dom[cKDTree(base.v[BODY]).query(p)[1]], list(ARM))
        out["_UNDER"] = np.where(arms, -1, np.maximum(a, b))
    return out


def tubes(ribbons):
    """רצועות שיער: לכל רצועה קו מרכז, רוחב, כיוון הרוחב ונורמל."""
    V, N, F, S, A = [], [], [], [], []
    for c, wide, b, n, seed in ribbons:
        k = len(c); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
        b = b - (b * t).sum(1, keepdims=True) * t; b /= np.linalg.norm(b, axis=1, keepdims=True)
        o = sum(len(x) for x in V)
        for s in (-1, 0, 1):
            V.append(c + b * wide[:, None] * s + n * (.25 * wide[:, None] * (1 - abs(s))))
            m = n + b * s * .55; N.append(m / np.linalg.norm(m, axis=1, keepdims=True)); F.append(t)
            L = np.linspace(0, 1, k)
            S.append(np.c_[np.full(k, seed) + wide.max() * s, L * .35 + seed, np.full(k, s), L])
        for s in (0, 1):
            i = o + s * k + np.arange(k - 1)
            A += np.c_[i, i + k, i + k + 1].tolist() + np.c_[i, i + k + 1, i + 1].tolist()
    return np.concatenate(V), np.concatenate(N), np.concatenate(F), np.concatenate(S), np.array(A)


def rigid(name, V, N, tri, extra, uv=None):
    """חלק שמחובר לראש בלבד."""
    P = on_head(V); D = np.zeros((len(V), 4), int); D[:, 0] = bones.index("head")
    w = np.zeros((len(V), 4)); w[:, 0] = 1
    PARTS[name] = dict(P=P, N=[N] * len(ALL), uv=np.zeros((len(V), 2)) if uv is None else uv, tri=tri, top=D, ww=w, extra=extra)


rng = np.random.default_rng(7)


def bez(t, *c):
    c = np.array(c); n = len(c) - 1
    from math import comb
    return sum(comb(n, k) * ((1 - t) ** (n - k) * t ** k)[:, None] * c[k] for k in range(n + 1))


def ponytail():
    out, k = [], 22; t = np.linspace(0, 1, k); base0 = ROOT + AXIS * .12
    X = np.array([1., 0, 0])
    for i in range(150):
        thin = i >= 118                                     # שערות בודדות ששוברות את הצללית
        rho = 1.02 + .13 * rng.random() if thin else np.sqrt(rng.random()) if i > 50 else .9 + .1 * rng.random()
        phi = rng.random() * 2 * np.pi if i > 50 else i / 51 * 2 * np.pi
        end = rng.uniform(.78, 1.04); u = t * end
        c = bez(u, base0, base0 + [0, .42, -.42], base0 + [0, .1, -1.05], [0, 6.9, -.98], [0, 5.95, -.86])
        T = np.gradient(c, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
        Nn = np.cross(T, X)
        r = np.interp(u, [0, .08, .3, .6, .85, 1.04], [.10, .16, .33, .37, .27, .10])
        r = np.convolve(np.pad(r, 2, "edge"), np.ones(5) / 5, "valid")
        rad = np.cos(phi) * X * 1.12 + np.sin(phi) * Nn
        wav = (np.sin(u * rng.uniform(7, 12) + rng.random() * 6)[:, None] * X * rng.uniform(.01, .05)
               + np.sin(u * rng.uniform(6, 11) + rng.random() * 6)[:, None] * Nn * rng.uniform(.01, .05)) * ramp(u, .1, .5)[:, None]
        c = c + rad * (r * (.93 + (rho - .93) * ramp(u, .12, .45) if thin else rho))[:, None] + wav * (1.3 if thin else 1)
        wide = (rng.uniform(.008, .02) if thin else rng.uniform(.09, .15)) * np.interp(u, [0, .1, .4, 1.04], [.45, .7, 1, .75])
        out.append((c, wide, -np.sin(phi) * X + np.cos(phi) * Nn, rad / np.linalg.norm(rad, axis=1, keepdims=True), i * 1.37))
    return tubes(out + wisps())


def wisps():
    """קווצות דקות משוחררות ליד הרקות."""
    out, k = [], 22; t = np.linspace(0, 1, k)
    skin = cKDTree(base.v[BODY])
    for side in (-1, 1):
        for j in range(4):
            a = np.array([side * .8, 7.72 - .05 * j, .98 - .055 * j]); L = rng.uniform(.35, .9)
            c = bez(t, a, a + [0, -.2 * L, .02], a + [0, -.65 * L, .07], a + [0, -L, rng.uniform(-.16, .08)])
            q = base.v[skin.query(c)[1]]
            for _ in range(3):
                q = base.v[skin.query(np.c_[q[:, 0], c[:, 1:]])[1]]
            x = np.convolve(np.pad(np.abs(q[:, 0]), 3, "edge"), np.ones(7) / 7, "valid")
            c[:, 0] = side * (x + .025 + .05 * np.sin(t * np.pi) + .04 * t * rng.random())
            n = np.tile([side * .9, 0., .43], (k, 1)); b = np.tile([0., 0, 1.], (k, 1))
            out.append((c, np.full(k, rng.uniform(.006, .013)) * np.interp(t, [0, 1], [1, .4]), b, n, 300 + j * 2.1 + side))
    return out


def braid():
    """צמה משלוש קווצות. כל קווצה היא צינור של רצועות שיער."""
    out, k = [], 72; t = np.linspace(0, 1, k); X = np.array([1., 0, 0]); a0 = ROOT + AXIS * .12
    c = bez(t, a0, a0 + [0, .34, -.36], a0 + [0, .0, -.95], [0, 6.7, -.86], [0, 5.55, -.84])
    T = np.gradient(c, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); Nn = np.cross(T, X)
    size = np.interp(t, [0, .06, .2, .7, .92, 1], [.10, .12, .17, .15, .09, .10])
    for s in range(3):
        ph = t * 2 * np.pi * 3.6 + s * 2 * np.pi / 3; w = ramp(t, 0, .1) * (1 - .55 * ramp(t, .88, .95))
        m = c + X * (np.sin(ph) * size * 1.05 * w)[:, None] + Nn * (np.sin(2 * ph) * size * .55 * w)[:, None]
        Q = np.gradient(m, axis=0); Q /= np.linalg.norm(Q, axis=1, keepdims=True)
        a = np.cross(Q, Nn); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(a, Q)
        for i in range(15):
            f = i / 15 * 2 * np.pi + rng.random() * .2; r = size * .74 * (.94 + .1 * rng.random())
            o = np.cos(f) * a * 1.1 + np.sin(f) * b * .85
            out.append((m + o * r[:, None], size * .30, -np.sin(f) * a + np.cos(f) * b, o / np.linalg.norm(o, axis=1, keepdims=True), 400 + s * 40 + i * 1.7))
    out = [(m, w, b, n, q) for m, w, b, n, q in out]
    return tubes(out + wisps())


def headband():
    """סרט ראש: טבעת נטויה שנמדדת מהראש ומהשיער, עם עובי ושפה מעוגלת. ועוד גומייה לקוקו."""
    n, rows = 120, 9
    up = np.array([0, .925, -.38]); up /= np.linalg.norm(up); X = np.array([1., 0, 0]); Z = np.cross(X, up)
    c = np.array([0, 7.74, .55])
    pts = np.concatenate([base.v[HEAD], np.array([base.v[f].mean(0) for f in bf])])
    pts = pts[(pts[:, 1] > 7) & (np.abs(pts[:, 0]) < .8)]
    q = pts - c; h = q @ up; q = q[np.abs(h) < .45]; h = h[np.abs(h) < .45]
    ang = np.arctan2(q @ X, q @ Z); rad = np.hypot(q @ X, q @ Z)
    A = np.linspace(-np.pi, np.pi, n, endpoint=False); H = np.linspace(-1, 1, rows)
    half = .20 + .035 * np.cos(A)
    R = np.zeros((rows, n))
    for i, s in enumerate(H):
        for j, a in enumerate(A):
            da = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi)
            w = np.exp(-(da / .13) ** 2 - ((h - s * half[j]) / .09) ** 2) + 1e-12
            R[i, j] = (rad * w).sum() / w.sum()
    from scipy.ndimage import gaussian_filter1d
    R = gaussian_filter1d(R, 3, axis=1, mode="wrap")
    gap = np.zeros((rows, n))
    for i, s in enumerate(H):
        p = c + (Z * np.cos(A)[:, None] + X * np.sin(A)[:, None]) * R[i][:, None] + up * (s * half)[:, None]
        gap[i] = .10 * ramp(hairline(p), -.02, .45)             # עובי השיער שמתחת לסרט
    from scipy.ndimage import gaussian_filter
    gap = .05 + gaussian_filter(gap, (3, 13), mode=("nearest", "wrap"))
    P, r2 = [], []
    for i, s in enumerate(H):
        edge = -.05 * abs(s) ** 6
        P.append(c + (Z * np.cos(A)[:, None] + X * np.sin(A)[:, None]) * (R[i] + gap[i] + edge)[:, None] + up * (s * half)[:, None])
    # שפה פנימית
    for i, s in ((0, -1), (rows - 1, 1)):
        P.insert(0 if s < 0 else len(P), c + (Z * np.cos(A)[:, None] + X * np.sin(A)[:, None]) * (R[i] - .03)[:, None] + up * (s * half * .96)[:, None])
    P = np.array(P); m = len(P)
    f = []
    for i in range(m - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            f += [[a, b, b + n], [a, b + n, a + n]]
    V = P.reshape(-1, 3); f = np.array(f)
    # גומייה
    k, l = 40, 12; tc = ROOT + AXIS * .17; W2 = np.cross(AXIS, X); a, b = np.meshgrid(np.arange(k), np.arange(l), indexing="ij")
    a, b = a.ravel() * 2 * np.pi / k, b.ravel() * 2 * np.pi / l
    e = np.cos(a)[:, None] * X + np.sin(a)[:, None] * W2
    T = tc + e * (.125 + .045 * np.cos(b))[:, None] + AXIS * (.075 * np.sin(b))[:, None]
    g = np.array([[i * l + j, ((i + 1) % k) * l + j, ((i + 1) % k) * l + (j + 1) % l, i * l + (j + 1) % l] for i in range(k) for j in range(l)])
    g = np.concatenate([g[:, [0, 1, 2]], g[:, [0, 2, 3]]])
    out = []
    for v, t, mid in ((V, f, c), (T, g, None)):
        N = normals(v, t); ref = v - (mid if mid is not None else tc + e * .125)
        if ((N * ref).sum(1)).mean() < 0:
            t = t[:, ::-1]; N = -N
        out.append((v, t, N))
    return np.concatenate([out[0][0], out[1][0]]), np.concatenate([out[0][2], out[1][2]]), np.concatenate([out[0][1], out[1][1] + len(V)]), len(V)


emit("body", [bf[i] for i in vis], [bt[i] for i in vis], base.vt, SKIN, W, 1, (bf, bt), attr=scalp)
asset("eyes", f"{H}/eyes/high-poly/high-poly.mhclo")
asset("eyebrows", f"{H}/eyebrows/eyebrow010/eyebrow010.mhclo")
asset("eyelashes", f"{H}/eyelashes/eyelashes01/eyelashes01.mhclo")
# קרקפת: פני הראש, בעובי שגדל פנימה מקו השיער
thick = .012 + .10 * ramp(hairline(base.v), -.02, .45)
near_root = np.linalg.norm(base.v - ROOT, axis=1); thick += .05 * np.exp(-(near_root / .3) ** 2)
lift = [v + np.r_[normals(v[:13380], Tb) * thick[:13380, None], np.zeros((base.n - 13380, 3))] for v in ALL]
hd = [i for i, f in enumerate(bf) if hairline(base.v[f]).max() > -.25 and base.v[f][:, 1].min() > 6.2]
emit("cap", [bf[i] for i in hd], [bt[i] for i in hd], base.vt, lift, W, 2, None, [hairline], cap_attr, rim=0)
V, N, F, S, A = ponytail()
rigid("hair_ponytail", V, N, A, {"_FLOW": F, "_STR": S})
V, N, F, S, A = braid()
rigid("hair_braid", V, N, A, {"_FLOW": F, "_STR": S})
V, N, A, nb = headband()
rigid("headband", V, N, A, {"_TIE": (np.arange(len(V)) >= nb).astype(float)})
SHOE = f"{SRC}/shoes02/clothes/punkduck_tennis_shoes/punkduck_tennis_shoes.mhclo"
SOCK = -6.93
asset("shoes", SHOE, 1, fields=[lambda p: SOCK - p[:, 1]])


occlusion()
write()

par = [bones.index(rig[b]["parent"]) if rig[b]["parent"] in bones else -1 for b in bones]
jp = [J @ v * SCALE for v in ALL]
glb.skeleton(bones, par, jp[0])


def volume(v):
    a, b, c = (v[Tb[:, k]] for k in range(3))
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6)


extras = dict(targets=names, bones=bones,
              joints=[np.round(p - jp[0], 5).ravel().tolist() for p in jp[1:]],
              height=[round(float(np.ptp(v[:13380, 1]) * SCALE), 4) for v in ALL],
              volume=[round(volume(v), 2) for v in ALL])
glb.save(f"{OUT}/avatar.glb", extras)

# ---- טקסטורות ----
def save(im, name, size, q=88):
    im.resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}", quality=q)


def skin(path, name):
    """הטקסטורה המקורית אדומה מאוד בברכיים ובמרפקים. מאזנים את הגוון בגוף, ולא בפנים."""
    from scipy.ndimage import gaussian_filter
    im = Image.open(path).convert("RGB").resize((2048, 2048), Image.LANCZOS)
    m = Image.new("L", im.size); dr = ImageDraw.Draw(m)
    for f, t in body:
        if base.v[f][:, 1].mean() < 5.9:
            dr.polygon([(x * 2048, (1 - y) * 2048) for x, y in base.vt[t]], fill=255, outline=255)
    k = np.array(m) / 255.; a = np.array(im).astype(float)
    low = np.stack([gaussian_filter(a[..., c] * k, 22) for c in range(3)], -1) / np.maximum(gaussian_filter(k, 22), 1e-3)[..., None]
    mean = np.median(low[k > .5], 0)
    soft = gaussian_filter(k, 6)[..., None] * k[..., None]
    a *= 1 + soft * (np.clip(mean / np.maximum(low, 1), .5, 2.2) ** .92 - 1)
    low = np.stack([gaussian_filter(a[..., c] * k, 7) for c in range(3)], -1) / np.maximum(gaussian_filter(k, 7), 1e-3)[..., None]
    a *= 1 + soft * (np.clip(mean / np.maximum(low, 1), .6, 1.8) ** .6 - 1)
    save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), name + ".webp", 2048, 90)


skin(f"{SRC}/skins01/skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png", "skin_light")
skin(f"{H}/skins/young_african_female/young_darkskinned_female_diffuse.png", "skin_dark")
for n, p in dict(eye_brown=f"{H}/eyes/materials/brownlight_eye.png", brow=f"{H}/eyebrows/eyebrow010/eyebrow010.png",
                 lash=f"{H}/eyelashes/eyelashes01/eyelashes01.png").items():
    save(Image.open(p).convert("RGBA"), n + ".webp", 1024 if n == "eye_brown" else 512, 92)
brow = np.array(Image.open(f"{H}/eyebrows/eyebrow010/eyebrow010.png").convert("RGBA")).astype(float)
brow[..., 3] = 255 * (brow[..., 3] / 255) ** .55                # גבות מלאות יותר
save(Image.fromarray(brow.astype(np.uint8)), "brow.webp", 512, 92)
# קשתית חומה: האיור המקורי צהוב מדי
eye = np.array(Image.open(f"{H}/eyes/materials/brownlight_eye.png").convert("RGBA")).astype(float)
rgb = eye[..., :3] / 255; sat = (rgb.max(-1) - rgb.min(-1)) / (rgb.max(-1) + 1e-6)
k = np.clip((sat - .28) / .2, 0, 1)[..., None]
eye[..., :3] = 255 * (rgb * (1 - k) * [.97, .95, .93] + k * rgb * [.66, .50, .55] + k * [.02, .01, .01])
save(Image.fromarray(eye.astype(np.uint8)), "eye_brown.webp", 1024, 92)


def shoe_texture():
    """הנעל המקורית לבנה עם סימנים כחולים. מוחקים את הסימנים ואת הכיתוב, ומוסיפים פס טורקיז בסוליה."""
    from scipy.ndimage import binary_dilation, median_filter, uniform_filter
    d = f"{SRC}/shoes02/clothes/punkduck_tennis_shoes/"
    im = np.array(Image.open(d + "tennisshoes.png").convert("RGB")).astype(float); n = len(im)
    y, x = np.mgrid[:n, :n] / n
    blue = im[..., 2] - im[..., 0] > 14
    dark = (im.max(-1) < 170) & (y > .48) & (y < .64) & (x > .22) & (x < .75)      # הכיתוב בתחתית
    bad = binary_dilation(blue | dark, iterations=max(2, n // 400))
    tread = (y > .18) & (y < .5) & (x > .22) & (x < .76)
    ok = ~bad & (im.max(-1) > 60); out = im.copy(); hole = bad & ~(tread & blue)
    for size in (n // 60, n // 20, n // 8):      # מילוי מהסביבה
        k = uniform_filter(ok.astype(float), size); f = k > .02
        fill = np.stack([uniform_filter(im[..., c] * ok, size) for c in range(3)], -1) / np.maximum(k, 1e-6)[..., None]
        out[hole & f] = fill[hole & f]; hole = hole & ~f
    g = out[tread & blue].mean(-1, keepdims=True) / 255
    out[tread & blue] = g * [70, 178, 178]
    return out, x, y


def paint_shoe(im):
    """צובע לפי המקום בנעל עצמה: מפת מיקום בתוך הטקסטורה."""
    n = len(im); clo = load_mhclo(SHOE); v = fit(clo, V0); _, vt, g = load_obj(clo["obj"])
    pos = np.full((n, n, 3), np.nan)
    for f, t in (z for y in g.values() for z in y):
        for a in range(1, len(f) - 1):
            q = vt[[t[0], t[a], t[a + 1]]] * [n, -n] + [0, n]; w = v[[f[0], f[a], f[a + 1]]]
            lo, hi = np.floor(q.min(0) - 1).astype(int), np.ceil(q.max(0) + 1).astype(int)
            X, Y = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], n)), np.arange(max(lo[1], 0), min(hi[1], n)))
            m = np.array([q[1] - q[0], q[2] - q[0]]).T
            if abs(np.linalg.det(m)) < 1e-9:
                continue
            uv = np.linalg.solve(m, np.stack([X.ravel() + .5 - q[0, 0], Y.ravel() + .5 - q[0, 1]]))
            b = np.stack([1 - uv.sum(0), *uv]); ok = b.min(0) > -.08
            pos[Y.ravel()[ok], X.ravel()[ok]] = b[:, ok].T @ w
    y, z = pos[..., 1] - np.nanmin(pos[..., 1]), pos[..., 2]
    z = (z - np.nanmin(z)) / np.ptp(z[~np.isnan(z)])
    yy, xx = np.mgrid[:n, :n] / n
    s = im.mean(-1, keepdims=True) / 235                      # שומרים את התפרים והקפלים של המקור
    def put(mask, c, k=1.):
        k = (np.nan_to_num(mask.astype(float)) * k)[..., None]; im[:] = im * (1 - k) + s * np.array(c) * k
    side, upper = yy < .14, yy > .77
    sock = (xx < .2) & (yy > .2) & (yy < .77)
    put(upper, (196, 200, 202))
    mesh = (np.sin(xx * n * .55) * np.sin(yy * n * .55) > .35)
    put(upper & mesh, (160, 166, 170), .7)
    put(upper & (z < .30 + .10 * np.sin(y * 3)), (92, 100, 108))                 # גב העקב
    put(upper & (np.abs(z - .47 - .16 * (y - .5)) < .035), (120, 128, 134))
    put((xx > .75) & (yy > .22) & (yy < .6), (196, 200, 202))                    # חרטום ולשון
    put((xx > .75) & (yy > .22) & (yy < .6) & mesh, (160, 166, 170), .7)
    put((xx > .86) & (yy > .13) & (yy < .22), (54, 160, 164))
    put(side & (xx > .27), (232, 232, 228))
    h = np.where(yy < .071, (yy - .012) / .056, (yy - .074) / .056)              # גובה בתוך רצועת הסוליה
    put(side & (xx > .27) & (h > .34) & (h < .62), (54, 170, 172))               # פס הטורקיז בסוליה
    put(sock, (222, 222, 220))
    return im


sh, _x, _y = shoe_texture()
paint_shoe(sh)
save(Image.fromarray(np.clip(sh, 0, 255).astype(np.uint8)), "shoes.webp", 1024, 90)
save(Image.open(f"{SRC}/shoes02/clothes/punkduck_tennis_shoes/tennisshoes_normals.png").convert("RGB"), "shoes_n.webp", 1024, 90)
print(info)
print({n: (h, v) for n, h, v in zip(["base"] + names, extras["height"], extras["volume"])})
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(f"{OUT}/{f}") // 1024, "KB")
