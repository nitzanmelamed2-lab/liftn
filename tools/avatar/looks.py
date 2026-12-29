"""ONB-06: שתי צורות שמתווספות לדמות הקיימת, בלי לבנות אותה מחדש.
strong: כתפיים, זרועות, ירכיים וישבן מלאים יותר, בלי שהמותן מתרחבת.
trim: מותן צרה יותר ובטן שטוחה יותר. הזרועות לא גדלות.

python looks.py <תיקיית mpfb2> <קובץ פלט>   ואחריו node looks.mjs <אותו קובץ>
דורש numpy ו-scipy. המקור: https://github.com/makehumancommunity/mpfb2 (הנתונים ברישיון CC0)
"""
import json, sys
import numpy as np
from mh import Base, load_rig, normals, subdivide, tris

SRC, OUT = sys.argv[1], sys.argv[2]
base = Base(f"{SRC}/src/mpfb/data")
SCALE = .1
both = lambda part, k: {f"{part.replace('*', a)}": k for a in "lr"}
LOOKS = dict(
    strong={
        **both("arms/*-upperarm-shoulder-muscle-incr", .5), **both("arms/*-upperarm-muscle-incr", .35), **both("arms/*-lowerarm-muscle-incr", .2),
        **both("legs/*-upperleg-muscle-incr", 1.1), **both("legs/*-lowerleg-muscle-incr", .15),
        "buttocks/buttocks-volume-incr": .6, "pelvis/pelvis-tone-incr": .6,
        "torso/torso-muscle-dorsi-incr": .25, "torso/measure-shoulder-dist-incr": .2, "torso/measure-waist-circ-decr": .2, "stomach/stomach-tone-incr": .3,
    },
    trim={
        "torso/measure-waist-circ-decr": .35, "stomach/stomach-tone-incr": 1, "stomach/stomach-pregnant-decr": .6, "torso/measure-hips-circ-decr": .5, "torso/measure-underbust-circ-decr": .3,
        **both("arms/*-upperarm-fat-decr", .3), **both("legs/*-upperleg-fat-decr", .7),
    },
)
# הצרת המותן לרוחב, כחלק מהרוחב. הצורה המוכנה של MakeHuman כמעט רק משטחת את הבטן
NARROW = dict(strong=.07, trim=.2)
# קווי שריר עדינים: רק הכיוון של פני העור משתנה, ולא הגודל
LINES = {**both("arms/*-upperarm-shoulder-muscle-incr", 1), **both("arms/*-upperarm-muscle-incr", 1), **both("legs/*-upperleg-muscle-incr", 1), **both("legs/*-lowerleg-muscle-incr", .6)}
DEFINED = dict(strong=.4, trim=1)


def narrow(v):
    x, y = v[:, 0], (v[:, 1] - 1.85) / np.where(v[:, 1] > 1.85, .85, .85)
    return np.stack([-x * np.exp(-y * y) * np.clip((2.4 - abs(x)) / .4, 0, 1), 0 * x, 0 * x], 1)


# הצורה שעליה נבנתה הדמות: אותם מרכיבים כמו ב-build.py, בלי פרטי הפנים, כי הפנים לא משתנים כאן
CFG = dict(race=dict(caucasian=.55, asian=.2, african=.25), proportions=.7, details={
    "torso/measure-shoulder-dist-decr": .5, "arms/measure-upperarm-circ-decr": .7, **both("arms/*-upperarm-shoulder-muscle-decr", .3)})
v0 = base.corner(1, 1, CFG)
faces = base.faces["body"]
M, _, f, _ = subdivide([x for x, _ in faces], [t for _, t in faces], base.n, len(base.vt))
T = tris(f)
rig, _ = load_rig(base.data)
bones, J = base.joints(rig)
p0 = M @ v0
n0 = normals(p0, T)
out = dict(bones=bones, looks={}, tri=T.ravel().tolist(), p=np.round(p0 * SCALE, 5).ravel().tolist())
lines = sum(k * base.target(t) for t, k in LINES.items())
for name, parts in LOOKS.items():
    d = sum(k * base.target(t) for t, k in parts.items()) + NARROW[name] * narrow(v0)
    d = d * np.clip((6.35 - v0[:, 1:2]) / .5, 0, 1)            # מהצוואר ומעלה שום דבר לא זז
    out["looks"][name] = dict(d=np.round(M @ d * SCALE, 5).ravel().tolist(), n=np.round(normals(p0 + M @ (d + DEFINED[name] * lines), T) - n0, 3).ravel().tolist(),
                              joints=np.round(J @ d * SCALE, 5).ravel().tolist())
    print(name, "הזזה מרבית במ\"מ:", round(float(np.linalg.norm(d, axis=1)[:13380].max() * 100), 1))
json.dump(out, open(OUT, "w"))
