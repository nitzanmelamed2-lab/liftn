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
        U + "mouth-corner-puller": .44, "mouth/mouth-angles-up": .3, U + "mouth-elevation": .08,
        U + "eye-left-slit": .12, U + "eye-right-slit": .12,
        U + "eyebrows-left-up": .12, U + "eyebrows-right-up": .12,
        U + "eyebrows-left-inner-up": .12, U + "eyebrows-right-inner-up": .12,
        "eyebrows/eyebrows-angle-up": .45, "head/head-oval": .6, "ears/l-ear-scale-decr": .8, "ears/r-ear-scale-decr": .8,
        "ears/l-ear-wing-decr": .5, "ears/r-ear-wing-decr": .5,
        "torso/measure-shoulder-dist-decr": .5, "arms/measure-upperarm-circ-decr": .7,
        **{f"arms/{a}-upperarm-shoulder-muscle-decr": .3 for a in "lr"}, "neck/neck-scale-vert-incr": .08, "neck/neck-scale-horiz-decr": .35,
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
    **{f"legs/{a}-upperleg-muscle-incr": .4 for a in "lr"},
    **{f"legs/{a}-lowerleg-muscle-decr": .45 for a in "lr"},          # השוק כבר גדולה מספיק בלי תוספת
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
# "שרירי וגדול": ב-MakeHuman הגוף השרירי נגמר ב-BMI 24.6, וההמשך שלו נראה מנופח. לכן בונים צורה אחת:
# הגוף השרירי שאושר, מלא יותר, עם כתפיים רחבות ומותן מוגדרת
SOFT = corners[0, 2] - corners[0, 1]
STRONG = .6 * corners[2, 1] + .4 * corners[2, 2]
BIG = STRONG + .62 * SOFT + .35 * (corners[2, 2] - corners[2, 1]) + sum(k * base.target(t) for t, k in {
    "torso/torso-vshape-incr": .35, "torso/measure-shoulder-dist-incr": .35, "torso/measure-waist-circ-decr": .35,
    "stomach/stomach-tone-incr": .5}.items())
names.append("big"); shapes.append(BIG)
# "רך": יותר שומן באותו משקל. מותן, בטן וזרועות מלאות יותר, וכתפיים מעט צרות
MILD = corners[0, 1] + sum(k * base.target(t) for t, k in {
    "torso/measure-waist-circ-incr": 1, "stomach/stomach-tone-decr": 1, "stomach/stomach-pregnant-incr": .35,
    "torso/measure-underbust-circ-incr": .5, "hip/hip-scale-horiz-incr": .15,
    "torso/measure-shoulder-dist-decr": .4, "torso/torso-vshape-decr": .5,
    **{f"arms/{a}-upperarm-fat-incr": .5 for a in "lr"}}.items())
names.append("mild"); shapes.append(MILD)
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

# כתף: מעבר הדרגתי יותר בין הגוף לזרוע, כדי שלא תיווצר בליטה כשהזרוע יורדת
def soften_shoulders(W, rounds=14):
    r = [i for f, _ in base.faces["body"] for i in f]; c = [i for f, _ in base.faces["body"] for i in f[1:] + f[:1]]
    A = sp.csr_matrix((np.ones(len(r)), (r, c)), shape=(base.n,) * 2); A = A + A.T; A.data[:] = 1
    L = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    g = sum(np.exp(-(np.linalg.norm(base.v - J[bones.index("upperarm_" + a)] @ base.v, axis=1) / .85) ** 4) for a in "lr")
    g[13380:] = 0; K = sp.diags(g); I = sp.diags(1 - g)
    for _ in range(rounds):
        W = I @ W + K @ (.5 * W + .5 * (L @ W))
    return normalize(W)


W = soften_shoulders(W)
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


def asset(name, path, levels=0, round_from=0, fields=(), attr=None):
    clo = load_mhclo(path)
    _, vt, groups = load_obj(clo["obj"])
    fs = [x for g in groups.values() for x in g]
    emit(name, [f for f, _ in fs], [t for _, t in fs], vt, [fit(clo, v) for v in ALL],
         fit_weights(clo, W), levels, round_from=round_from, fields=fields, attr=attr)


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


def outside(cloth, v, idx, gap, pull=None):
    """מרחיק את הבד מהגוף: כל קודקוד לפחות gap מעל פני הגוף הקרובים."""
    n = normals(v[:13380], Tb)
    p = cloth.copy()
    tree = cKDTree(v[:13380])
    for _ in range(3):
        d, j = tree.query(p[idx], k=6)
        w = 1 / (d + .02) ** 2; w /= w.sum(1, keepdims=True)
        nn = (n[j] * w[..., None]).sum(1); nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        h = ((p[idx] - (v[j] * w[..., None]).sum(1)) * nn).sum(1)
        p[idx] += nn * (lambda e: np.maximum(e, 0) + (np.minimum(e, 0) * pull if pull is not None else 0))((gap(base.v[idx]) if callable(gap) else gap) - h)[:, None]
    return p


def garment(name, mask, smooth, gap, fields, attr=None, tight=None, rim=.045):
    """tight: היכן הבד צמוד ממש לעור (כתפיות), ולא מתוח ומוחלק."""
    f = [tf[i] for i in np.where(mask)[0]]; t = [tt[i] for i in np.where(mask)[0]]
    idx = np.unique([i for x in f for i in x])
    S, soft, S1 = smooth_cloth(f, smooth), smooth_cloth(f, 2), smooth_cloth(f, 2)
    q = tight(base.v)[:, None] if tight else 0
    pos = []
    for v in ALL:
        a = S(v) * (1 - q) + S1(v) * q
        for _ in range(10):         # מרחיקים מהגוף ומחליקים את ההזזה, כדי שלא ייווצרו קפלים חדים
            d = outside(a, v, idx, gap) - a
            a = a + soft(d)
        if tight:                   # הכתפייה מונחת על העור, ולא תלויה מעליו
            a = outside(a, v, idx, gap, q[idx, 0])
        pos.append(a)
    # משקלי השלד של הגוף עצמו, כדי שהבגד יזוז בדיוק איתו
    d, j = cKDTree(V0[BODY]).query(pos[0][idx], k=5); w = 1 / (d + .03) ** 2; w /= w.sum(1, keepdims=True)
    M = sp.csr_matrix((w.ravel(), (np.repeat(idx, 5), j.ravel())), shape=(base.n,) * 2)
    emit(name, f, t, base.vt, pos, normalize(M @ W), levels=2, fields=fields, rim=rim, attr=attr)
    return idx


garment("shorts", leg, 1, .035, [lambda p: WAIST - p[:, 1], lambda p: p[:, 1] - HEM])
strap = lambda p: ramp(p[:, 1], 4.45, 5.0)
garment("top", top, 22, lambda p: .05 - .022 * strap(p), [lambda p: p[:, 1] - UNDERBUST, neckline, armhole], panel, strap, .03)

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
    d = cKDTree(eye_v).query(p0)[0]; out["_WET"] = np.exp(-(d / .022) ** 2) * (p[:, 1] > 6.5)          # שפת העפעף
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


def rigid(name, V, N, tri, extra, uv=None, P=None):
    """חלק שמחובר לראש בלבד."""
    P = on_head(V) if P is None else P; D = np.zeros((len(V), 4), int); D[:, 0] = bones.index("head")
    w = np.zeros((len(V), 4)); w[:, 0] = 1
    PARTS[name] = dict(P=P, N=N if isinstance(N, list) else [N] * len(ALL), uv=np.zeros((len(V), 2)) if uv is None else uv, tri=tri, top=D, ww=w, extra=extra)


rng = np.random.default_rng(7)


def bez(t, *c):
    c = np.array(c); n = len(c) - 1
    from math import comb
    return sum(comb(n, k) * ((1 - t) ** (n - k) * t ** k)[:, None] * c[k] for k in range(n + 1))


def ponytail():
    out, k = [], 22; t = np.linspace(0, 1, k); base0 = ROOT + AXIS * .12
    X = np.array([1., 0, 0])
    for i in range(150):
        thin = i >= 138                                     # שערות בודדות ששוברות את הצללית
        rho = 1.0 + .07 * rng.random() if thin else np.sqrt(rng.random()) if i > 50 else .9 + .1 * rng.random()
        phi = rng.random() * 2 * np.pi if i > 50 else i / 51 * 2 * np.pi
        end = 1.04 - .42 * rng.random() ** 1.6; u = t * end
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
    return tubes(out)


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
    return tubes(out)


def headband():
    """סרט ראש: טבעת שלמה שמקיפה את כל הראש מעל השיער ומתחת לקוקו. ועוד גומייה לקוקו."""
    import bpy  # noqa: F401 (טוען את mathutils)
    from mathutils.bvhtree import BVHTree
    from scipy.ndimage import gaussian_filter, maximum_filter
    n, rows = 144, 9
    up = np.array([0, .94, -.34]); up /= np.linalg.norm(up); X = np.array([1., 0, 0]); Z = np.cross(X, up)
    c = np.array([0, 7.74, .55]); half = .145
    A = np.linspace(-np.pi, np.pi, n, endpoint=False); H = np.linspace(-1, 1, rows)
    D = Z * np.cos(A)[:, None] + X * np.sin(A)[:, None]

    def ring(k):
        """נמדד בנפרד בכל מבנה גוף, על פני הראש כולל השיער. כך הסרט לא שוקע בתוך השיער."""
        head = lift[k][:13380]; M = AFF[k]; ck = np.r_[c, 1] @ M
        t = [x for x in Tb if base.v[x][:, 1].min() > 6.3 and not ((np.abs(base.v[x][:, 0]) > .66) & (base.v[x][:, 1] < 7.42)).any()]
        tree = BVHTree.FromPolygons(head.tolist(), [list(map(int, x)) for x in t])
        d = D @ M[:3]; d /= np.linalg.norm(d, axis=1, keepdims=True); u = up @ M[:3]; u /= np.linalg.norm(u)
        R = np.full((rows, n), np.nan)
        for i, s in enumerate(H):
            for j in range(n):
                h = tree.ray_cast((ck + u * s * half + d[j] * 3).tolist(), (-d[j]).tolist())
                if h[0] is not None and 3 - h[3] > .5:
                    R[i, j] = 3 - h[3]
        for i in range(rows):
            ok = ~np.isnan(R[i]); R[i] = np.interp(A, A[ok], R[i][ok], period=2 * np.pi)
        R = gaussian_filter(maximum_filter(R, (3, 5), mode=("nearest", "wrap")), (1.2, 3), mode=("nearest", "wrap"))
        P = [ck + d * (R[i] + .028 - .03 * abs(s) ** 6)[:, None] + u * s * half for i, s in enumerate(H)]
        for i, s in ((0, -1), (rows - 1, 1)):                       # שפה פנימית
            P.insert(0 if s < 0 else len(P), ck + d * (R[i] - .05)[:, None] + u * s * half * .97)
        return np.array(P).reshape(-1, 3)
    P = [ring(k) for k in range(len(ALL))]; m = rows + 2
    f = []
    for i in range(m - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            f += [[a, b, b + n], [a, b + n, a + n]]
    V = P[0]; f = np.array(f)
    # גומייה
    k, l = 40, 12; tc = ROOT + AXIS * .17; W2 = np.cross(AXIS, X); a, b = np.meshgrid(np.arange(k), np.arange(l), indexing="ij")
    a, b = a.ravel() * 2 * np.pi / k, b.ravel() * 2 * np.pi / l
    e = np.cos(a)[:, None] * X + np.sin(a)[:, None] * W2
    T = tc + e * (.125 + .045 * np.cos(b))[:, None] + AXIS * (.075 * np.sin(b))[:, None]
    g = np.array([[i * l + j, ((i + 1) % k) * l + j, ((i + 1) % k) * l + (j + 1) % l, i * l + (j + 1) % l] for i in range(k) for j in range(l)])
    g = np.concatenate([g[:, [0, 1, 2]], g[:, [0, 2, 3]]])
    if (normals(V, f) * (V - V.mean(0))).sum(1).mean() < 0:
        f = f[:, ::-1]
    if (normals(T, g) * (T - tc - e * .125)).sum(1).mean() < 0:
        g = g[:, ::-1]
    tie = on_head(T); pos = [np.concatenate(x) for x in zip(P, tie)]; tri = np.concatenate([f, g + len(V)])
    return pos, [np.concatenate([normals(a, f), normals(b, g)]) for a, b in zip(P, tie)], tri, len(V)


eye_clo = load_mhclo(f"{H}/eyes/high-poly/high-poly.mhclo"); eye_v = fit(eye_clo, V0); EYE_Y = eye_v[:, 1].mean()
BROW = f"{SRC}/eyebrows01/eyebrows/mindfront_eyebrows_03/mindfront_eyebrows_03.mhclo"
brow_clo = load_mhclo(BROW); brow_v = fit(brow_clo, base.v)
bq = brow_v[brow_v[:, 0] > 0]; BOX = np.array([bq[:, 0].min() - .06, bq[:, 1].min() - .06, bq[:, 0].max() + .06, bq[:, 1].max() + .06])


def brow_card():
    """משטח דק שעוקב אחרי העור, ועליו מצוירות שערות הגבה. שני הצדדים חולקים אותה טקסטורה."""
    c = np.array([base.v[f].mean(0) for f in bf]); x = np.abs(c[:, 0]); m = .02
    k = np.where((x > BOX[0] - m) & (x < BOX[2] + m) & (c[:, 1] > BOX[1] - m) & (c[:, 1] < BOX[3] + m) & (c[:, 2] > .7))[0]
    f = [bf[i] for i in k]
    vt = np.stack([(np.abs(base.v[:, 0]) - BOX[0]) / (BOX[2] - BOX[0]), (base.v[:, 1] - BOX[1]) / (BOX[3] - BOX[1])], 1)
    up = [np.r_[v[:13380] + normals(v[:13380], Tb) * .012, v[13380:]] for v in ALL]
    emit("eyebrows", f, f, vt, up, W, 1, (bf, bf))


emit("body", [bf[i] for i in vis], [bt[i] for i in vis], base.vt, SKIN, W, 1, (bf, bt), attr=scalp)
asset("eyes", f"{H}/eyes/high-poly/high-poly.mhclo")
brow_card()
asset("eyelashes", f"{H}/eyelashes/eyelashes01/eyelashes01.mhclo", attr=lambda p0, n0, p: {"_LOW": (p0[:, 1] < EYE_Y).astype(float)})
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
rigid("headband", V[0], N, A, {"_TIE": (np.arange(len(V[0])) >= nb).astype(float)}, P=V)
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


# BMI של כל שילוב, לפי נפח הגוף בגובה 1.65 מ' ובצפיפות 1.03. כך המשקל שנבחר קובע את נפח הדמות.
# גוף גדול, מעל own: גוף רך ממשיך בשינוי שבין m0w1 ל-m0w2, וגוף שרירי הולך לכיוון BIG. אותו חישוב כמו ב-setShape
def bmi_grid(M, F):
    t = np.array([[f[0], f[i], f[i + 1]] for f, _ in base.faces["body"] for i in range(1, len(f) - 1)])
    def part(x):
        i = 0 if x < .5 else 1
        w = [0, 0, 0]; w[i] = 1 - (2 * x - i); w[i + 1] = 2 * x - i
        return w
    def one(m, f):
        s = min(1, max(0, (m - .15) / .7)); own = min(f, 1 - .3 * s)
        pm, pf = part(max(0, m)), part(own)
        w = {(i, j): pm[i] * pf[j] for i in range(3) for j in range(3)}
        v = sum(x * corners[k] for k, x in w.items()) + (f - own) * ((1 - s) * SOFT + s * (BIG - STRONG)) + max(0, .15 - m) / .6 * (MILD - corners[0, 1])
        q = np.einsum("ij,ij->i", v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum() / 6
        return round(float(q * 1.03 * (1.65 / (np.ptp(v[:13380, 1]) / 10)) ** 3 / 1.65 ** 2), 2)
    return [[one(m, f) for f in F] for m in M]


extras = dict(bmi=dict(muscle=[-.5, 1.4], fat=[0, 2], grid=bmi_grid(np.linspace(-.5, 1.4, 20), np.linspace(0, 2, 21))),
              targets=names, bones=bones,
              joints=[np.round(p - jp[0], 5).ravel().tolist() for p in jp[1:]],
              height=[round(float(np.ptp(v[:13380, 1]) * SCALE), 4) for v in ALL],
              volume=[round(volume(v), 2) for v in ALL])
glb.save(f"{OUT}/avatar.glb", extras)

# ---- טקסטורות ----
def save(im, name, size, q=88):
    im.resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}", quality=q)


def position_map(faces, uvs, vt, v, n, box=(0, 0, 1, 1), values=None):
    """לכל פיקסל בטקסטורה: המקום שלו בגוף. box: חלק מהטקסטורה (שמאל, למעלה, ימין, למטה)."""
    out = np.full((n, n, 3 if values is None else values.shape[1]), np.nan); lo0 = np.array(box[:2]); size = np.array(box[2:]) - lo0
    val = v if values is None else values
    for f, t in zip(faces, uvs):
        for a in range(1, len(f) - 1):
            q = (vt[[t[0], t[a], t[a + 1]]] * [1, -1] + [0, 1] - lo0) / size * n; w = val[[f[0], f[a], f[a + 1]]]
            lo, hi = np.floor(q.min(0) - 1).astype(int), np.ceil(q.max(0) + 1).astype(int)
            x0, x1, y0, y1 = max(lo[0], 0), min(hi[0], n), max(lo[1], 0), min(hi[1], n)
            m = np.array([q[1] - q[0], q[2] - q[0]]).T
            if x1 <= x0 or y1 <= y0 or abs(np.linalg.det(m)) < 1e-9:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
            uv = np.linalg.solve(m, np.stack([X.ravel() + .5 - q[0, 0], Y.ravel() + .5 - q[0, 1]]))
            b = np.stack([1 - uv.sum(0), *uv]); ok = b.min(0) > -.08
            out[Y.ravel()[ok], X.ravel()[ok]] = b[:, ok].T @ w
    return out


def noise3(p, scale, seed):
    """רעש רך במרחב, כדי שהגוון ישתנה בלי תפרים בין חלקי הטקסטורה."""
    r = np.random.default_rng(seed); g = r.random((32, 32, 32)); q = p * scale + seed; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); s = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                k = np.abs(1 - a - f[..., 0]) * np.abs(1 - b - f[..., 1]) * np.abs(1 - c - f[..., 2])
                s = s + k * g[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32]
    return s - .5


FACE_BOX = np.array([1536, 800, 2048, 1312]) / 2048
from scipy.ndimage import gaussian_filter
blur = lambda a, k, r: np.stack([gaussian_filter(a[..., c] * k, r) for c in range(3)], -1) / np.maximum(gaussian_filter(k, r), 1e-3)[..., None]
POS = np.nan_to_num(position_map(bf, bt, base.vt, base.v, 2048), nan=-99)
FPOS = np.nan_to_num(position_map(bf, bt, base.vt, base.v, 1024, FACE_BOX), nan=-99)
KNEE = [np.asarray(J[bones.index("calf_" + a)] @ base.v).ravel() for a in "lr"]
near = lambda p, c, r: np.exp(-(((p - np.array(c)) / np.array(r)) ** 2).sum(-1))
eyes_c = [eye_b[eye_b[:, 0] * k > 0].mean(0) for eye_b in (fit(eye_clo, base.v),) for k in (1, -1)]
MOUTH = base.v[[i for i in range(13380) if base.v[i, 2] > 1.2 and abs(base.v[i, 0]) < .3 and 6.75 < base.v[i, 1] < 7.0]].mean(0)
print("עיניים, פה, ברכיים:", np.round(eyes_c, 2).tolist(), MOUTH.round(2), np.round(KNEE, 2).tolist())


def face_height():
    """תבליט עדין של העור: נקבוביות, התאים הזעירים שביניהן, וקמטוטי שפתיים. אפור, גבוה = בהיר."""
    face = [x for x in Tb if base.v[x][:, 1].min() > 6.2 and base.v[x][:, 2].min() > .1]
    a, b, c = (base.v[[x[k] for x in face]] for k in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; r = np.random.default_rng(3); k = int(area.sum() / .0105 ** 2)
    i = r.choice(len(face), k, p=area / area.sum()); u, w = r.random(k), r.random(k); m = u + w > 1; u[m], w[m] = 1 - u[m], 1 - w[m]
    pts = a[i] + (b - a)[i] * u[:, None] + (c - a)[i] * w[:, None]
    d, j = cKDTree(pts).query(FPOS.reshape(-1, 3), k=2, workers=-1)
    deep = r.random(k)[j[:, 0]] ** 3
    h = -.75 * deep * np.exp(-(d[:, 0] / .0035) ** 2) + .32 * np.clip((d[:, 1] - d[:, 0]) / .006, 0, 1)
    h = h.reshape(1024, 1024); x, y = FPOS[..., 0], FPOS[..., 1]
    zone = .55 + .6 * near(FPOS, [0, 7.08, 1.6], [.24, .2, .5]) + .35 * near(np.abs(FPOS), [.40, 7.02, 1.2], [.28, .2, .5]) + .2 * near(FPOS, [0, 7.65, 1.3], [.6, .2, .5])
    lip = LIPS; crease = noise3(np.stack([x * 1., y * .12, y * 0], -1), 42, 5) + .6 * noise3(np.stack([x, y * .15, y * 0], -1), 85, 6)
    return h * zone * (1 - lip) + crease * 1.1 * lip


def lips():
    a = np.array(Image.open(LIGHT).convert("RGB").resize((2048, 2048), Image.LANCZOS)).astype(float)
    x0, y0, x1, y1 = (FACE_BOX * 2048).astype(int); a = a[y0:y1, x0:x1]
    red = gaussian_filter(a[..., 0] - .5 * (a[..., 1] + a[..., 2]), 2); m = ramp(red, 62, 88)
    m = np.array(Image.fromarray((m * 255).astype(np.uint8)).resize((1024, 1024), Image.BICUBIC)) / 255.
    return m * (near(FPOS, MOUTH, [.34, .2, .6]) > .3)


LIGHT = f"{SRC}/skins01/skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png"


def skin(path, name, dark=False):
    """הטקסטורה המקורית אדומה בברכיים, ויש בה צללים צרובים. מאזנים את הגוון, ומוסיפים מפת פנים חדה."""
    im = Image.open(path).convert("RGB").resize((2048, 2048), Image.LANCZOS); a = np.array(im).astype(float); src = a.copy()
    k = ((POS[..., 1] < 5.9) & (POS[..., 1] > -50)).astype(float); soft = gaussian_filter(k, 6)[..., None] * k[..., None]
    low = blur(a, k, 24); mean = np.median(low[k > .5], 0)
    a *= 1 + soft * (np.clip(mean / np.maximum(low, 1), .5, 2.2) ** .93 - 1)
    # כתמים בינוניים: בברכיים כמעט נעלמים, ובשאר הגוף נחלשים
    knee = np.clip(sum(near(POS, c, [1.1, 1.25, 1.6]) for c in KNEE) * 1.6, 0, 1)
    mid, fine = blur(a, k, 14), blur(a, k, 1.6)
    keep = (.42 - .37 * knee)[..., None]
    a = a * (1 - soft) + soft * np.clip(mid + (fine - mid) * keep + (a - fine), 0, 255)
    save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), name + ".webp", 2048, 88)
    x0, y0, x1, y1 = (FACE_BOX * 2048).astype(int)
    f = np.array(Image.fromarray(np.clip(src[y0:y1, x0:x1], 0, 255).astype(np.uint8)).resize((1024, 1024), Image.BICUBIC)).astype(float)
    cheek = np.median(f[near(np.abs(FPOS), [.42, 6.98, 1.2], [.2, .15, .5]) > .5], 0)
    # צל חום צרוב סביב העיניים, בצדי האף ובמצח
    lo = np.stack([gaussian_filter(f[..., c], 26) for c in range(3)], -1); eyes = np.clip(sum(near(FPOS, c, [.36, .24, .5]) for c in eyes_c), 0, 1)
    whole = near(FPOS, [0, 7.25, 1.2], [.8, .75, .9]) * (1 - LIPS)
    f *= 1 + ((.35 * whole + .35 * eyes)[..., None]) * (np.clip(cheek / np.maximum(lo, 1), .6, 1.8) - 1) * (1 - LIPS[..., None])
    # גוון חי: סומק עדין בלחיים, באף ובסנטר, וכתמי גוון קטנים
    warm = .9 * near(np.abs(FPOS), [.44, 7.03, 1.15], [.22, .15, .5]) + .75 * near(FPOS, [0, 7.05, 1.7], [.15, .10, .4]) + .3 * near(FPOS, [0, 6.6, 1.3], [.2, .1, .5])
    q = noise3(FPOS, 9, 1) + .7 * noise3(FPOS, 21, 2); t = noise3(FPOS, 48, 4)
    amp = .5 if dark else .7
    f *= 1 + amp * (warm[..., None] * [.02, -.055, -.045] + (q * (1 - LIPS))[..., None] * [.02, .07, .075] + t[..., None] * [.03, .045, .045])
    spots = np.clip(noise3(FPOS, 70, 8) - .27, 0, 1) * ramp(noise3(FPOS, 6, 9), 0, .25) * (1 - LIPS)
    f *= 1 - spots[..., None] * np.array([.22, .38, .42]) * (0 if dark else 1)
    f *= 1 + np.clip(HEIGHT, -.6, .3)[..., None] * [.05, .085, .09]                    # הנקבובית מעט כהה יותר
    if not dark:
        rose = np.array([196, 118, 108.]); g = f.mean(-1, keepdims=True)
        f = f * (1 - .55 * LIPS[..., None]) + .55 * LIPS[..., None] * rose * (g / max(g[LIPS > .6].mean(), 1)) ** .8
    save(Image.fromarray(np.clip(f, 0, 255).astype(np.uint8)), name.replace("skin", "face") + ".webp", 1024, 86)


def brow_texture():
    """שערות הגבה של Mindfront, מצוירות לתוך תמונה אחת עם שקיפות."""
    _, _, g = load_obj(brow_clo["obj"]); w, h, k = 768, 256, 4
    im = Image.new("L", (w * k, h * k)); layer = np.zeros((h * k, w * k), np.float32); r = np.random.default_rng(5)
    q = (brow_v[:, :2] - BOX[:2]) / (BOX[2:] - BOX[:2]) * [w * k, -h * k] + [0, h * k]
    fs = [f for x in g.values() for f, _ in x if brow_v[f][:, 0].min() > 0]
    dr = ImageDraw.Draw(im)
    for f in fs:
        dr.polygon([tuple(x) for x in q[f]], fill=255)
    a = np.array(im.resize((w, h), Image.LANCZOS)).astype(float) / 255
    x = np.linspace(0, 1, w); a = a * (.35 + .65 * ramp(x, .06, .34))
    a = np.clip(.62 * a + .22 * gaussian_filter(a, 1.2) + .16 * gaussian_filter(a, 9), 0, 1)            # שיער רך, וצל קל על העור שמתחתיו
    out = np.full((h, w, 4), 255, np.uint8); out[..., 3] = a * 255
    Image.fromarray(out).save(f"{OUT}/brow.webp", quality=90)
    print("גבה: כיסוי", a.mean().round(3))


LIPS = lips(); HEIGHT = face_height()
save(Image.fromarray(np.clip(128 + HEIGHT * 120, 0, 255).astype(np.uint8)), "face_h.webp", 1024, 84)
skin(LIGHT, "skin_light")
skin(f"{H}/skins/young_african_female/young_darkskinned_female_diffuse.png", "skin_dark", True)
save(Image.open(f"{H}/eyelashes/eyelashes01/eyelashes01.png").convert("RGBA"), "lash.webp", 512, 92)
brow_texture()


def eye_texture():
    """קשתית חומה עם עומק: טבעת כהה בהיקף, חלק עליון מוצל ותחתון מואר, ולובן רך."""
    eye = np.array(Image.open(f"{H}/eyes/materials/brownlight_eye.png").convert("RGBA")).astype(float); n = len(eye)
    rgb = eye[..., :3] / 255; y, x = np.mgrid[:n, :n] / n
    for cx, cy in ((.2925, .7035), (.7055, .2965)):
        r = np.hypot(x - cx, y - cy) / .1135; iris = 1 - ramp(r, .93, 1.05); white = (r < 2.2) & (iris < 1)
        lum = rgb.mean(-1, keepdims=True); fib = np.clip((lum - .1) / .55, 0, 1)
        brown = np.array([.075, .032, .016]) * (1 - fib) + np.array([.50, .275, .135]) * fib
        brown *= (1 - .72 * ramp(r, .74, 1.0))[..., None] * (.62 + .75 * ramp((y - cy) / .1135, -.7, .9))[..., None]
        brown += (np.exp(-((r - .42) / .12) ** 2) * .055)[..., None] * [1, .62, .3]
        brown *= ramp(r, .30, .38)[..., None]
        w = rgb * [1.02, .985, .965]; w = w * .55 + .45 * np.array([.80, .775, .755]); w *= (1 - .17 * np.exp(-((r - 1.05) / .13) ** 2))[..., None]
        far = r < 2.2
        rgb = np.where(far[..., None], brown * iris[..., None] + w * (1 - iris[..., None]), rgb)
    eye[..., :3] = np.clip(rgb, 0, 1) * 255
    save(Image.fromarray(eye.astype(np.uint8)), "eye_brown.webp", 1024, 90)


eye_texture()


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
    fs = [z for y in g.values() for z in y]; pos = position_map([f for f, _ in fs], [t for _, t in fs], vt, v, n)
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
# החיוך צריך להיות זהה בכל מבנה גוף: כמה זוויות הפה גבוהות ממרכז הפה, ביחס לרוחב הפה
_m = [i for i in range(13380) if abs(base.v[i, 0]) < .36 and abs(base.v[i, 1] - MOUTH[1]) < .16 and base.v[i, 2] > 1.1]
_c = max((i for i in _m if abs(base.v[i, 1] - MOUTH[1]) < .04), key=lambda i: base.v[i, 0]); _o = min(_m, key=lambda i: abs(base.v[i, 0]) * 3 + abs(base.v[i, 1] - MOUTH[1]))
print("חיוך:", {n: round(float((v[_c, 1] - v[_o, 1]) / (2 * abs(v[_c, 0]))), 3) for n, v in zip(["base"] + names, ALL)})
print({n: (h, v) for n, h, v in zip(["base"] + names, extras["height"], extras["volume"])})
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(f"{OUT}/{f}") // 1024, "KB")
