"""Step 2: from out/s2/*.npz, the exits of a clip. usage: s2-exits.py clip -> prints, writes out/s2-<clip>.json"""
import sys, glob
from common import *
clip = sys.argv[1]; t = pts(clip); N = COUNTS[clip]
P = [np.load(f) for f in sorted(glob.glob(OUT + f"s2/{clip}.*.npz"))]
R = np.concatenate([p["rows"] for p in P]); L = np.concatenate([p["lum"] for p in P])
o = np.argsort(R[:, 0]); R, L = R[o], L[o]; assert (R[:, 0] == np.arange(N)).all()
share = R[:, 4]; nin = R[:, 2]
C = np.array([[-.5, -.5], [TW - .5, -.5], [TW - .5, TH - .5], [-.5, TH - .5]])
over = np.full((N, 4), np.nan)                     # px beyond right, left, top, bottom
for i in range(N):
    if np.isfinite(share[i]):
        q, w = proj(R[i, 5:].reshape(3, 3), C)
        over[i] = [q[:, 0].max() - (W - .5), -.5 - q[:, 0].min(), -.5 - q[:, 1].min(), q[:, 1].max() - (H - .5)]
base = np.nanmedian(L[:min(90, N)], 0)
vis = np.isfinite(L); n = np.maximum(vis.sum(1), 1)
blown = ((L >= 240) & (base < 200)).sum(1) / n
bright = ((L - base) > 60).sum(1) / n
print(clip, "frames with no SIFT homography:", [i for i in range(N) if not np.isfinite(share[i])][:40], "min inliers", nin.min(), "rms max", np.nanmax(R[:, 3]).round(2))
touch = np.nan_to_num((over >= 0).any(1).astype(float)) > 0
runs = []; i = 0
while i < N:
    if touch[i]:
        j = i
        while j + 1 < N and touch[j + 1]: j += 1
        runs.append([i, j]); i = j + 1
    else: i += 1
print("raw runs of contact:")
for a, b in runs:
    k = a + int(np.nanargmin(share[a:b + 1])); s = int(np.nanargmax(np.nanmax(over[a:b + 1], 0)))
    print(f"  {a}-{b} ({t[a]:.3f}-{t[b]:.3f} s) side {['right','left','top','bottom'][s]}, over {np.nanmax(over[a:b+1]):.0f} px, least share {share[k]:.3f} at {k} ({t[k]:.3f} s)")
print("glare per half second: blown share max / bright share max (only where either > 0.5%)")
for a in range(0, N, 15):
    m, r = blown[a:a + 15].max(), bright[a:a + 15].max()
    if max(m, r) > .005: print(f"  {a}-{min(a+14,N-1)} ({t[a]:.2f} s): {m:.3f} / {r:.3f}")
json.dump(dict(share=[None if not np.isfinite(x) else x for x in share], over=np.nan_to_num(over, nan=-9999).tolist(), blown=blown.tolist(), bright=bright.tolist(), nin=nin.tolist(), t=t, H=[None if not np.isfinite(r[5]) else r[5:].tolist() for r in R]), open(OUT + f"s2-{clip}.json", "w"))
