# Second implementation of the recount, from the rule text, compared with recount.json.
import json, sys, math
from statistics import median
from collections import Counter
from fractions import Fraction as Fr
R = sys.argv[1]
C = ["near", "far", "dim"]; K = range(8)
load = lambda p: json.load(open(f"{R}/{p}", encoding="utf-8"))
ref = load("recount/recount.json")
T = {c: [int(round(x * 1000000)) for x in load(f"out/times/hand-{c}.json")] for c in C}
H = {c: {f["frame"]: f["H"] for f in load(f"out/sift/hand-{c}.json")["frames"]} for c in C}
V = {"far": load("out/view/hand-far.json")}
D = {}
for c in C:
    for s in "TF":
        for a in "SZ":
            for k in K:
                with open(f"{R}/out/runs/hand-{c}.{s}.{a}.k{k}.frames.jsonl", encoding="utf-8") as fh:
                    D[c, s, a, k] = [json.loads(l) for l in fh if l.strip()]
diffs = []
def same(name, x, y):
    ok = (x == y) if isinstance(y, (bool, str, list, type(None))) else abs(float(x) - float(y)) < 1e-9
    if not ok: diffs.append((name, x, y))
    global n; n += 1
n = 0
def breaks(rows): return [b for a, b in zip(rows, rows[1:]) if a["state"] == "TRACK" != b["state"]]
B = {q: breaks(rows) for q, rows in D.items()}
mins = lambda cs, k: Fr(sum(T[c][-1] - T[c][k] for c in cs), 60000000)
rate = lambda cs, s, a, k: Fr(sum(len(B[c, s, a, k]) for c in cs)) / mins(cs, k)
# 0
tot = 0
for c in C:
    e = sorted(T[c][r["frame"]] for k in K for r in B[c, "T", "S", k])
    m = 1 + sum(1 for x, y in zip(e, e[1:]) if y - x >= 500000) if e else 0
    tot += m; same(f"moments {c}", m, ref["gate"]["perClip"][c]["moments"])
same("moments", tot, ref["gate"]["total"])
# 1, 6
for s, key in (("T", "c1"), ("F", "c6")):
    S = [rate(C, s, "S", k) for k in K]; Z = [rate(C, s, "Z", k) for k in K]
    for k in K: same(f"{key} S{k}", S[k], ref[key]["S"][k]); same(f"{key} Z{k}", Z[k], ref[key]["Z"][k])
    same(key + " rel", median([1 - z / x for x, z in zip(S, Z)]), ref[key]["medianRel"])
    same(key + " abs", median([x - z for x, z in zip(S, Z)]), ref[key]["medianAbs"])
    same(key + " mS", median(S), ref[key]["medianS"]); same(key + " mZ", median(Z), ref[key]["medianZ"])
    for c in C: same(f"{key} {c}", median([rate([c], s, "Z", k) - rate([c], s, "S", k) for k in K]), ref[key]["clips"][c]["medianDiff"])
    if s == "T":
        d = [median([rate([c], s, "Z", k) - rate([c], s, "S", k) for k in K]) for c in C]
        same("c1", median([1 - z / x for x, z in zip(S, Z)]) >= Fr(3, 10) and median([x - z for x, z in zip(S, Z)]) >= 1 and sum(x < 0 for x in d) >= 2 and max(d) <= 0, ref["c1"]["holds"])
    else: same("c6", median([z - x for x, z in zip(S, Z)]) <= 0, ref["c6"]["holds"])
# 2
hi = 0
for k in K:
    q = [Fr(sum(r["state"] == "TRACK" for c in C for r in D[c, "T", a, k]), sum(len(D[c, "T", a, k]) for c in C)) for a in "SZ"]
    hi += q[1] > q[0]; same(f"c2 S{k}", q[0], ref["c2"]["pairs"][k]["S"]["share"]); same(f"c2 Z{k}", q[1], ref["c2"]["pairs"][k]["Z"]["share"])
same("c2", hi, ref["c2"]["higher"])
# 3, 4
grid = [((i + .5) * 64 - .5, (j + .5) * 80 - .5) for i in range(8) for j in range(8)]
def pt(h, x, y):
    w = h[6] * x + h[7] * y + h[8]; return (h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, w
def err(c, f, pose):
    h = H[c][f]
    if h:
        d = []
        for x, y in grid:
            u, v, w = pt(h, x, y)
            if w > 0 and -.5 < u < 202.5 and -.5 < v < 359.5:
                a, b, _ = pt(pose, x, y); d.append(math.hypot(a - u, b - v) ** 2)
        if d: return math.sqrt(math.fsum(d) / len(d))
    return math.inf if V.get(c, {}).get(str(f)) == "not in view" else None
E = {(q, i): err(q[0], r["frame"], r["Ht"]) for q, rows in D.items() for i, r in enumerate(rows) if r["Ht"]}
for th, b in ((5, ref), (3.75, ref["beside375"])):
    for s in "TF":
        kept = {}
        for (q, i), e in E.items():
            if q[1] == s and q[2] == "Z" and D[q][i]["kept"]: kept.setdefault((q[0], D[q][i]["frame"]), []).append(e)
        j = {f: v for f, v in kept.items() if None not in v}; w = [f for f, v in j.items() if max(v) >= th]
        r3 = b["c3"][s]
        same(f"c3 {s} n", len(kept), r3["distinct"]); same(f"c3 {s} j", len(j), r3["judged"]); same(f"c3 {s} w", len(w), r3["wrong"]); same(f"c3 {s} max", max(max(v) for v in j.values()), r3["largestError"])
        same(f"c3 {s}", (len(w) * 50 <= len(j)) if len(j) >= 50 else not w, r3["holds"])
        rt = {}
        for a in "SZ":
            es = [(q, D[q][i]["frame"], e) for (q, i), e in E.items() if q[1] == s and q[2] == a]
            jd = [x for x in es if x[2] is not None]; wr = [x for x in jd if x[2] >= th]; rt[a] = Fr(1000 * len(wr), len(jd)); r4 = b["c4"][s][a]
            same(f"c4 {s}{a} acc", len(es), r4["accepted"]); same(f"c4 {s}{a} j", len(jd), r4["judged"]); same(f"c4 {s}{a} w", len(wr), r4["wrong"]); same(f"c4 {s}{a} r", rt[a], r4["per1000"])
            same(f"c4 {s}{a} frames", sorted({(x[0][0], x[1]) for x in wr}), sorted((f["clip"], f["frame"]) for f in r4["wrongFrames"]))
        same(f"c4 {s}", rt["Z"] <= rt["S"] + 1, b["c4"][s]["holds"])
# 5
for c in C:
    v = [Fr(100 * sum(r["charged"] for r in D[c, "T", "Z", k]), len(D[c, "T", "Z", k])) for k in K]
    same(f"c5 {c}", max(v), ref["c5"]["clips"][c]["worst"]["per100"]); same(f"c5 k {c}", v.index(max(v)), ref["c5"]["clips"][c]["worst"]["k"])
# 8
for c in C:
    h = Counter(b["frame"] - a["frame"] for k in K for a, b in zip(D[c, "F", "S", k], D[c, "F", "S", k][1:]) if a["state"] == "TRACK")
    same(f"adv {c}", {str(x): y for x, y in h.items()} == ref["fCheck"]["afterTrackS"][c]["counts"], True)
    same(f"skips {c}", sum((x - 1) * y for x, y in h.items()), ref["fCheck"]["skipped"][c]["skips"])
    h = Counter(b["frame"] - a["frame"] for k in K for a, b in zip(D[c, "F", "Z", k], D[c, "F", "Z", k][1:]) if a["kept"])
    same(f"advZ {c}", {str(x): y for x, y in h.items()} == ref["fCheck"]["afterKeptZ"][c]["counts"], True)
# 9
def fresh(q):
    rest = 31200 if q[1] == "T" else 19000; rows = D[q]; w = []
    end = [T[q[0]][r["frame"]] + rest + 13400 * (int(r["step"]) + r["charged"]) + (0 if r["state"] == "TRACK" else 82950) for r in rows]
    P = [i for i, r in enumerate(rows) if r["state"] != "LOST"]
    for a, b in zip(P, P[1:]):
        if rows[b]["state"] == "TRACK" and b == a + 1: continue
        w.append(end[b] - end[a])
    if P[-1] != len(rows) - 1: w.append(max(0, T[q[0]][-1] - end[P[-1]]))
    return w
for s in "TF":
    for a in "SZ":
        W = {(c, k): fresh((c, s, a, k)) for c in C for k in K}; o = ref["fresh"][f"{a}.{s}"]
        same(f"fresh {a}{s}", median([Fr(sum(sum(W[c, k]) for c in C), 1000000) / mins(C, k) for k in K]), o["median"])
        same(f"fresh max {a}{s}", max(max(x) for x in W.values()) / 1000, o["longest"]["ms"])
        for c in C: same(f"fresh {a}{s} {c}", median([Fr(sum(W[c, k]), 1000000) / mins([c], k) for k in K]), o["clips"][c]["median"])
# other readings
alt = {}
alt["c1 clip medians on counts, not per minute"] = [float(median([len(B[c, "T", "Z", k]) - len(B[c, "T", "S", k]) for k in K])) for c in C]
alt["c6 median on counts, not per minute"] = float(median([sum(len(B[c, "F", "Z", k]) - len(B[c, "F", "S", k]) for c in C) for k in K]))
def unchained(e):
    m, st = 0, None
    for x in e:
        if st is None or x - st >= 500000: m += 1; st = x
    return m
alt["moments not chained, 0.5 s from the first"] = [unchained(sorted(T[c][r["frame"]] for k in K for r in B[c, "T", "S", k])) for c in C]
for s in "TF":
    o = {}
    for a in "SZ":
        es = [e for (q, i), e in E.items() if q[1] == s and q[2] == a]; o[a] = 1000 * sum(e is None or e >= 5 for e in es) / len(es)
    alt[f"c4 {s}, unjudged steps counted as wrong, per 1000"] = o
json.dump({"compared": n, "differences": [list(map(str, d)) for d in diffs], "otherReadings": alt}, open(f"{R}/recount/crosscheck.json", "w"), indent=1)
print(n, "figures compared,", len(diffs), "differ"); print(diffs[:10]); print(json.dumps(alt, indent=1))
