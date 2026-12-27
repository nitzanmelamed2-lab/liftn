"""בונה את הדמות: python build.py <תיקיית הנכסים> <תיקיית הפלט>

דורש numpy, scipy ו-pillow. בתיקיית הנכסים, הכול ברישיון CC0:
mpfb2/   https://github.com/makehumancommunity/mpfb2
system/, skins01/, hair01/   החבילות מ-https://static.makehumancommunity.org/assets/assetpacks.html
"""
import sys, os, glob
import numpy as np
from PIL import Image, ImageFilter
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
        U + "mouth-corner-puller": .5, U + "mouth-elevation": .08,
        U + "eye-left-slit": .12, U + "eye-right-slit": .12,
        U + "eyebrows-left-up": .12, U + "eyebrows-right-up": .12,
        U + "eyebrows-left-inner-up": .5, U + "eyebrows-right-inner-up": .5,
        "eyebrows/eyebrows-angle-up": .45, "head/head-oval": .5, "head/head-age-decr": .2, "head/head-fat-incr": .1,
        "chin/chin-width-decr": .35, "chin/chin-bones-decr": .4, "chin/chin-height-decr": .15,
        "eyes/l-eye-scale-incr": .22, "eyes/r-eye-scale-incr": .22,
        "nose/nose-scale-horiz-decr": .3, "nose/nose-point-width-decr": .2, "nose/nose-volume-decr": .15,
        "cheek/l-cheek-bones-incr": .15, "cheek/r-cheek-bones-incr": .15,
        "mouth/mouth-upperlip-volume-incr": .15, "mouth/mouth-lowerlip-volume-incr": .15,
    })
# במסת שריר גבוהה: הגדרה ברורה יותר של כתפיים, זרועות, גב, בטן ורגליים
MUSCLES = {k: v for k, v in {
    **{f"arms/{a}-{p}-muscle-incr": .85 for a in "lr" for p in ("upperarm", "lowerarm", "upperarm-shoulder")},
    **{f"legs/{a}-{p}-muscle-incr": .7 for a in "lr" for p in ("upperleg", "lowerleg")},
    "torso/torso-muscle-dorsi-incr": .55, "stomach/stomach-tone-incr": .9,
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
        extra.update(attr(P[0], N[0]))
    used = np.unique(tri); back = np.zeros(len(uv), int); back[used] = np.arange(len(used)); tri = back[tri]
    P, N, D, uv = [p[used] for p in P], [x[used] for x in N], D[used], uv[used]
    extra = {k: x[used] for k, x in extra.items()}
    top = np.argsort(-D, 1)[:, :4]
    ww = np.take_along_axis(D, top, 1); ww /= ww.sum(1, keepdims=True)
    q = np.round(ww * 255); q[:, 0] += 255 - q.sum(1); ww = q / 255
    p0 = P[0] * SCALE
    glb.mesh(name, p0, N[0], uv, tri, top, ww, [p * SCALE - p0 for p in P[1:-1]], [x - N[0] for x in N[1:]], names, extra)
    info[name] = (len(uv), len(tri))


def asset(name, path, levels=0, round_from=0):
    clo = load_mhclo(path)
    _, vt, groups = load_obj(clo["obj"])
    fs = [x for g in groups.values() for x in g]
    emit(name, [f for f, _ in fs], [t for _, t in fs], vt, [fit(clo, v) for v in ALL],
         fit_weights(clo, W), levels, round_from=round_from)


# ---- בגדים: מתוך "טייץ העזר" של הגוף עצמו, ולכן הם משתנים יחד איתו ----
tights = base.faces["helper-tights"]
tf, tt = [f for f, _ in tights], [t for _, t in tights]
cen = np.array([base.v[f].mean(0) for f in tf])
dom = np.array([bones[i] for i in np.asarray(W.argmax(1)).ravel()])
ARM = {b for b in bones if b.startswith(("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))}
arm = np.array([sum(dom[i] in ARM for i in f) >= 2 for f in tf])
WAIST, ANKLE, UNDERBUST = 1.62, -6.7, 2.45
leg = (cen[:, 1] < WAIST + .5) & ~arm
top = (cen[:, 1] > .9) & ~arm
shoulder = np.array([sum(dom[i] in ARM for i in f) >= 1 for f in tf])


def distance(field):
    """הופך שדה למרחק אמיתי מהקו, כדי שהחיתוך יהיה חלק ולא משונן."""
    def out(p):
        e = .01
        g = np.stack([(field(p + e * d) - field(p - e * d)) / (2 * e) for d in np.eye(3)], 1)
        return field(p) / np.maximum(np.linalg.norm(g, axis=1), .4)
    return out


@distance
def neckline(p):
    """צוואר מעוגל, ונמוך יותר מלפנים."""
    x = np.abs(p[:, 0]); front = np.clip((p[:, 2] - .1) * 3, 0, 1)
    low = 4.72 - .27 * front
    return low + np.clip(x / .93, 0, 1.6) ** 3.2 * 1.05 - p[:, 1]


@distance
def armhole(p):
    """הכתפייה צרה למעלה, ומתרחבת בהדרגה לכיוון בית השחי."""
    x, y = np.abs(p[:, 0]), p[:, 1]
    edge = 1.36 + .75 * np.clip((5.1 - y) / 1.25, 0, 1) ** 2.2
    return np.maximum(edge - x, 3.85 - y)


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


def garment(name, mask, smooth, gap, fields):
    f = [tf[i] for i in np.where(mask)[0]]; t = [tt[i] for i in np.where(mask)[0]]
    idx = np.unique([i for x in f for i in x])
    S, soft = smooth_cloth(f, smooth), smooth_cloth(f, 2)
    pos = []
    for v in ALL:
        a = S(v)
        for _ in range(3):          # מרחיקים מהגוף ומחליקים את ההזזה, כדי שלא ייווצרו קפלים חדים
            d = outside(a, v, idx, gap) - a
            a = a + soft(d)
        pos.append(a)
    emit(name, f, t, base.vt, pos, W, levels=2, fields=fields, rim=.045)
    return idx


garment("leggings", leg, 1, lambda p: .035 + .12 * np.clip((-5.9 - p[:, 1]) / .4, 0, 1),   # הטייץ מכסה את הגרב
         [lambda p: WAIST - p[:, 1], lambda p: p[:, 1] - ANKLE])
garment("top", top, 8, .045, [lambda p: p[:, 1] - UNDERBUST, neckline, armhole])

# ---- גוף: בלי העור שמתחת לבגדים, כך שהדמות לבושה גם בקובץ עצמו ----
bc = np.array([base.v[f].mean(0) for f in bf])
bdom = np.array([sum(dom[i] in ARM for i in f) >= 2 for f in bf])
worn = np.minimum(neckline(bc), armhole(bc))
hide = ~bdom & ((bc[:, 1] < WAIST - .3) |
                (bc[:, 1] > UNDERBUST + .75) & (worn > .3))
vis = [i for i in range(len(bf)) if not hide[i]]


def scalp(p, n):
    """צל השיער על הקרקפת: רך סביב קו השיער, לכל תסרוקת בנפרד."""
    out = []
    for path in HAIR.values():
        clo = load_mhclo(path); h = fit(clo, V0)
        _, vt, g = load_obj(clo["obj"])
        im = np.array(Image.open(HAIR_TEX[path]).convert("RGBA").resize((1024, 1024)))[..., 3] / 255
        pts = []
        for f, t in (x for y in g.values() for x in y):       # נקודות על השערות האטומות בלבד
            for a in np.random.default_rng(1).dirichlet(np.ones(len(f)), 6):
                u = a @ vt[t]
                if im[int((1 - u[1]) * 1023) % 1024, int(u[0] * 1023) % 1024] > .7:
                    pts.append(a @ h[f])
        pts = np.array(pts); pts = pts[pts[:, 1] > V0[:13380, 1].max() - 2.3]
        d = cKDTree(pts).query(p, k=3)[0].mean(1)
        out.append(np.clip(1 - (d - .05) / .09, 0, 1) * (1 if len(out) == 0 else .4))
    return {"_SCALP": np.stack(out, 1)}


H, H1 = f"{SRC}/system", f"{SRC}/hair01/hair"
HAIR = dict(ponytail=f"{H}/hair/ponytail01/ponytail01.mhclo",
            bob=f"{H1}/toigo_curled_under_bob/toigo_curled_under_bob.mhclo")
HAIR_TEX = {HAIR["ponytail"]: f"{H}/hair/ponytail01/ponytail01_diffuse.png",
            HAIR["bob"]: f"{H1}/toigo_curled_under_bob/GingerHair.png"}
emit("body", [bf[i] for i in vis], [bt[i] for i in vis], base.vt, ALL, W, 1, (bf, bt), attr=scalp)
asset("eyes", f"{H}/eyes/high-poly/high-poly.mhclo")
asset("eyebrows", f"{H}/eyebrows/eyebrow010/eyebrow010.mhclo")
asset("eyelashes", f"{H}/eyelashes/eyelashes01/eyelashes01.mhclo")
for k, p in HAIR.items():
    asset("hair_" + k, p, 1, .65)
asset("shoes", f"{H}/clothes/shoes05/shoes05.mhclo", 1)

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
    im = Image.open(path).convert("RGB")
    save(im, name + ".webp", 2048, 90)
    return im


skin(f"{SRC}/skins01/skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png", "skin_light")
skin(f"{H}/skins/young_african_female/young_darkskinned_female_diffuse.png", "skin_dark")
for n, p in dict(eye_brown=f"{H}/eyes/materials/brownlight_eye.png", brow=f"{H}/eyebrows/eyebrow010/eyebrow010.png",
                 lash=f"{H}/eyelashes/eyelashes01/eyelashes01.png").items():
    save(Image.open(p).convert("RGBA"), n + ".webp", 1024 if n == "eye_brown" else 512, 92)
# קשתית חומה: האיור המקורי צהוב מדי
eye = np.array(Image.open(f"{H}/eyes/materials/brownlight_eye.png").convert("RGBA")).astype(float)
rgb = eye[..., :3] / 255; sat = (rgb.max(-1) - rgb.min(-1)) / (rgb.max(-1) + 1e-6)
k = np.clip((sat - .28) / .2, 0, 1)[..., None]
eye[..., :3] = 255 * (rgb * (1 - k) * [.97, .95, .93] + k * rgb * [.66, .50, .55] + k * [.02, .01, .01])
save(Image.fromarray(eye.astype(np.uint8)), "eye_brown.webp", 1024, 92)
save(Image.open(f"{H}/hair/ponytail01/ponytail01_diffuse.png").convert("RGBA"), "hair_ponytail.webp", 2048)
B = f"{H1}/toigo_curled_under_bob"
save(Image.open(f"{B}/GingerHair.png").convert("RGBA"), "hair_bob.webp", 2048)
save(Image.open(glob.glob(f"{H}/clothes/shoes05/*diffuse*.png")[0]).convert("RGB"), "shoes.webp", 1024)
print(info)
print({n: (h, v) for n, h, v in zip(["base"] + names, extras["height"], extras["volume"])})
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(f"{OUT}/{f}") // 1024, "KB")
