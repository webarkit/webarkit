"""Step 3: the board's reference on exit-board, its error, and R1 and R2 at 480x270. No NFT code of the repository.
Reads out/s3 (corners), out/s2 (SIFT matches), out/s2-exits-fixed.json (the exit's first and last frame)."""
import glob
from common import *
lines = []
def say(*a): lines.append(" ".join(map(str, a))); print(lines[-1])
K = np.array([[1005., 0, 639.5], [0, 1005, 359.5], [0, 0, 1]])
MM = np.c_[np.tile(np.arange(9), 6), np.repeat(np.arange(6), 9)] * 25.0
def corners(clip):
    P = [np.load(f) for f in glob.glob(OUT + f"s3/{clip}.?.npz")]
    i = np.concatenate([p["i"] for p in P]); c = np.concatenate([p["c"] for p in P]); o = np.argsort(i); return i[o], c[o]
i2, c2 = corners("exit-board-2"); ib, cb = corners("exit-board")
say(f"board found in {len(i2)} of {COUNTS['exit-board-2']} frames of exit-board-2 and {len(ib)} of {COUNTS['exit-board']} of exit-board")
fl = (cv2.CALIB_USE_INTRINSIC_GUESS | cv2.CALIB_FIX_FOCAL_LENGTH | cv2.CALIB_FIX_PRINCIPAL_POINT | cv2.CALIB_FIX_ASPECT_RATIO
      | cv2.CALIB_ZERO_TANGENT_DIST | cv2.CALIB_FIX_K3)
def lens(sel):
    obj = [np.c_[MM, np.zeros(54)].astype(np.float32)] * len(sel)
    r, k, d, _, _ = cv2.calibrateCamera(obj, [c2[j].astype(np.float32).reshape(-1, 1, 2) for j in sel], (W, H), K.copy(), np.zeros(5), flags=fl)
    assert np.allclose(k, K) and not d.ravel()[2:].any(); return r, d.ravel()
sel = np.arange(0, len(c2), 8); rms, D = lens(sel)
say(f"lens, exit-board-2, every 8th frame ({len(sel)} views), f 1005, centre fixed: k1 {D[0]:+.5f} k2 {D[1]:+.5f}, reprojection RMS {rms:.3f} px at 1280")
for nm, s in (("first half", sel[:len(sel)//2]), ("second half", sel[len(sel)//2:])):
    r, d = lens(s); say(f"  {nm}: k1 {d[0]:+.5f} k2 {d[1]:+.5f}, RMS {r:.3f}")
def und(p):
    d = (np.asarray(p, float).reshape(-1, 2) - [K[0, 2], K[1, 2]]) / 1005; x = d.copy()
    for _ in range(60): r2 = (x ** 2).sum(1); x = d / (1 + D[0] * r2 + D[1] * r2 * r2)[:, None]
    return x * 1005 + [K[0, 2], K[1, 2]]
def dis(p):
    x = (np.asarray(p, float) - [K[0, 2], K[1, 2]]) / 1005; r2 = (x ** 2).sum(1); return x * (1 + D[0] * r2 + D[1] * r2 * r2)[:, None] * 1005 + [K[0, 2], K[1, 2]]
rr = np.linspace(0, 1.3 * np.hypot(W, H) / 2 / 1005, 400); say("distorted radius grows with the radius to 1.3 x the half diagonal:", bool((np.diff(rr * (1 + D[0] * rr**2 + D[1] * rr**4)) > 0).all()))
q = und(c2[0]); say("undistort, then distort: largest difference", float(np.abs(dis(q) - c2[0]).max()))
homs = lambda a, b: cv2.findHomography(np.asarray(a, float), np.asarray(b, float), 0)[0]
Hb = {int(i): homs(MM, und(c)) for i, c in zip(ib, cb)}      # board mm -> undistorted px
say(f"board's own residual, exit-board: median of frames' RMS {np.median([np.sqrt(((proj(Hb[int(i)], MM)[0]-und(c))**2).sum(1).mean()) for i, c in zip(ib, cb)]):.3f} px at 1280")
P = [np.load(f) for f in glob.glob(OUT + "s2/exit-board.*.npz")]
idx = np.concatenate([p["idx"] for p in P]); src = np.concatenate([p["src"] for p in P]); dst = np.concatenate([p["dst"] for p in P])
# pinball.jpg px -> target level-0 px: out/s3-target-map.txt
off = [float(((np.floor(np.arange(n) * r) + np.maximum(np.floor(np.arange(n) * r) + 1, np.floor((np.arange(n) + 1) * r)) - 1) / 2 - np.arange(n) * r).mean()) for n, r in ((512, TW / 512), (640, TH / 640))]
tgt = (src - off) / [TW / 512, TH / 640]
t = pts("exit-board"); fixN = sum(x < 1.5 for x in t)
E = json.load(open(OUT + "s2-exits-fixed.json"))["exit-board"][0]; first, last = E["first"], E["last"]
assert fixN <= first
m = idx < fixN
mm = np.concatenate([proj(np.linalg.inv(Hb[f]), und(dst[idx == f]))[0] for f in range(fixN)]); ts = np.concatenate([tgt[idx == f] for f in range(fixN)])
cv2.setRNGSeed(1)
A, inl = cv2.findHomography(ts, mm, cv2.RANSAC, 1.0, maxIters=5000, confidence=.9999); k = inl.ravel() > 0
A = homs(ts[k], mm[k]); e = np.linalg.norm(proj(A, ts[k])[0] - mm[k], axis=1)
say(f"the poster beside the board: frames 0-{fixN-1} (before 1.5 s), {k.sum()} of {len(k)} matches, residual median {np.median(e):.3f} mm, RMS {np.sqrt((e**2).mean()):.3f} mm")
q, _ = proj(A, [[-.5, -.5], [511.5, -.5], [511.5, 639.5], [-.5, 639.5]]); say("  sides, mm:", np.linalg.norm(np.roll(q, -1, 0) - q, axis=1).round(2), "(the sheet is stated as 210 x 262.5); diagonals", np.linalg.norm(q[0]-q[2]).round(2), np.linalg.norm(q[1]-q[3]).round(2))
# the reference in 1280 px, undistorted: M[f] ; its image in the frame is dis(M p)
M = {f: Hb[f] @ A for f in Hb}
rows = []
for f in range(COUNTS["exit-board"]):
    s = idx == f; n = int(s.sum()); grp = "fix" if f < fixN else "before" if f < first else "partial" if f <= last else "after"
    if n < 20: rows.append((f, grp, n, np.inf, np.inf, np.nan, np.nan)); continue
    e = S * np.linalg.norm(dis(proj(M[f], tgt[s])[0]) - dst[s], axis=1); x = tgt[s][:, 0]
    raw = S * np.linalg.norm(proj(homs(MM, cb[ib == f][0]) @ A, tgt[s])[0] - dst[s], axis=1)
    rows.append((f, grp, n, np.median(e), np.percentile(e, 95), np.median(e[x < 256]) if (x < 256).sum() > 9 else np.nan, np.median(raw)))
say("error of the reference against the frame's own SIFT matches, 480x270 px; a frame with fewer than 20 matches counts as failing")
hold = True
for g in ("fix", "before", "partial", "after"):
    G = [r for r in rows if r[1] == g]
    if not G: continue
    md = np.array([r[3] for r in G]); ok = float((md <= 1).mean())
    if g in ("partial", "after"): hold &= ok >= .95
    far = np.array([r[5] for r in G]); far = far[np.isfinite(far)]
    say(f"  {g:8s} frames {G[0][0]}-{G[-1][0]} ({len(G)}): share with median <= 1 px {ok:.4f}; frame medians p50 {np.median(md):.3f} p95 {np.percentile(md,95):.3f} max {md.max():.3f}; "
        f"far half of the poster p50 {np.median(far) if len(far) else np.nan:.3f} max {far.max() if len(far) else np.nan:.3f}; frames' 95th percentile p50 {np.median([r[4] for r in G]):.3f} max {max(r[4] for r in G):.3f}; matches min {min(r[2] for r in G)}; raw corners max {np.nanmax([r[6] for r in G]):.3f}")
say("THE REFERENCE HOLDS" if hold else "THE REFERENCE DOES NOT HOLD")
# R1, R2
T480 = np.array([[S, 0, .5 * S - .5], [0, S, .5 * S - .5], [0, 0, 1]])
grid = np.array([[(k % 8 + .5) / 8 * 512 - .5, (k // 8 + .5) / 8 * 640 - .5] for k in range(64)])
dense = np.array([[(i + .5) / 16 * 512 - .5, (j + .5) / 20 * 640 - .5] for j in range(20) for i in range(16)])
def inview(f, p):
    u, w = proj(M[f], p); d = dis(u); near = (u > -64).all(1) & (u[:, 0] < W + 64) & (u[:, 1] < H + 64)
    return d, near & (w > 0) & (d > -.5).all(1) & (d[:, 0] < W - .5) & (d[:, 1] < H - .5)
out = []
Ai = np.linalg.inv(A); bt = proj(Ai, MM)[0]
fit = []
for r in rows:
    f = r[0]; d, v = inview(f, dense)
    a = np.r_[bt, dense[v]]; b = to480(np.r_[cb[ib == f][0], d[v]]); R1 = homs(a, b); R1 /= R1[2, 2]
    R2 = T480 @ M[f]; R2 /= R2[2, 2]
    res = np.linalg.norm(proj(R1, a)[0] - b, axis=1); fit.append((np.sqrt((res[54:]**2).mean()), res[54:].max()))
    g1, w1 = proj(R1, grid); g2, _ = proj(R2, grid); dd = np.linalg.norm(g1 - g2, axis=1)
    pe = dd + r[3]; share = float(((lambda z: z[1])(inview(f, np.array([[(i+.5)/61*512-.5, (j+.5)/77*640-.5] for j in range(77) for i in range(61)])))).mean())
    vg = (g1 > -.5).all(1) & (g1[:, 0] < 479.5) & (g1[:, 1] < 269.5)
    out.append(dict(frame=f, t=t[f], group=r[1], matches=r[2], errInView=r[3], share=share, R1=R1.ravel().tolist(), R2=R2.ravel().tolist(), pointErr=pe.tolist(), refErr=float(np.sqrt((pe**2).mean())), refErrView=float(np.sqrt((pe[vg]**2).mean())) if vg.any() else None))
fit = np.array(fit); say(f"R1's residual on the poster's points in view, 480 px: RMS median {np.median(fit[:,0]):.3f}, max {fit[:,0].max():.3f}; largest point {fit[:,1].max():.3f}")
for g in ("partial", "after"):
    x = np.array([o["refErr"] for o in out if o["group"] == g]); y = np.array([o["refErrView"] for o in out if o["group"] == g], float)
    say(f"the reference's own error over the 8 x 8 grid (RMS of |R1-R2| + the frame's median), {g}: p50 {np.median(x):.2f} p95 {np.percentile(x,95):.2f} max {x.max():.2f} px; over the points in view p50 {np.nanmedian(y):.2f} max {np.nanmax(y):.2f}")
json.dump(dict(k1=D[0], k2=D[1], A=A.ravel().tolist(), holds=bool(hold), frames=out), open(OUT + "s3-reference.json", "w"))
open(OUT + "s3-reference.txt", "w").write("\n".join(lines) + "\n")
