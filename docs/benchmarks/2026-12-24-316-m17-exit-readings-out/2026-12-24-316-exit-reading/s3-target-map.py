"""pinball.jpg px -> target level-0 px: the analytic mean of compile-target's floored boxes, and SIFT between the two images."""
import sys
from common import *
a = cv2.imread(JPG, 0); b = cv2.imread(sys.argv[1], 0); s = sift()
ka, da = s.detectAndCompute(a, None); kb, db = s.detectAndCompute(b, None)
m = [x for x, y in cv2.BFMatcher().knnMatch(da, db, k=2) if x.distance < .6 * y.distance]
p = np.array([ka[x.queryIdx].pt for x in m]); q = np.array([kb[x.trainIdx].pt for x in m])
for d, r in ((0, TW / 512), (1, TH / 640)):
    x0 = np.floor(np.arange(640) * r); x1 = np.maximum(x0 + 1, np.floor((np.arange(640) + 1) * r))
    off = float(((x0 + x1 - 1) / 2 - np.arange(640) * r).mean())
    e = q[:, d] - (p[:, d] - off) / r; c = q[:, d] - ((p[:, d] + .5) / r - .5)
    print("xy"[d], f"ratio {r:.5f}; boxes' mean centre: jpg = {r:.5f} t {off:+.4f}; {len(m)} matches, target px off: with it median {np.median(e):+.3f}, centre-kept {np.median(c):+.3f}")
