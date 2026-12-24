"""Step 2, from the video alone: per frame, SIFT matches to pinball.jpg and the homography they give at 1280x720;
the share of the poster in view; and how much of the poster in view is blown out or brighter than at the start.
usage: s2-sift.py clip part parts  ->  out/s2/<clip>.<part>.npz"""
import sys, os
from common import *
clip, part, parts = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
cv2.setNumThreads(1)
jpg = cv2.imread(JPG, cv2.IMREAD_GRAYSCALE); assert jpg.shape == (TH, TW)
s = sift(); kj, dj = s.detectAndCompute(jpg, None); pj = np.array([k.pt for k in kj])
bf = cv2.BFMatcher(cv2.NORM_L2)
gx, gy = np.meshgrid((np.arange(61) + .5) / 61 * TW - .5, (np.arange(77) + .5) / 77 * TH - .5)
G = np.c_[gx.ravel(), gy.ravel()]
want = set(range(part, COUNTS[clip], parts))
rows, M_src, M_dst, M_i, lum = [], [], [], [], []
for i, f in frames(clip, want=want):
    kf, df = s.detectAndCompute(f, None)
    m = bf.knnMatch(df, dj, k=2) if df is not None and len(kf) > 8 else []
    good = [a for a, b in m if a.distance < 0.75 * b.distance]
    Hm, nin, rms, share = np.full((3, 3), np.nan), 0, np.nan, np.nan
    L = np.full(len(G), np.nan, np.float32)
    if len(good) >= 12:
        a = pj[[g.trainIdx for g in good]]; b = np.array([kf[g.queryIdx].pt for g in good])
        cv2.setRNGSeed(1)
        h, mask = cv2.findHomography(a, b, cv2.RANSAC, 3.0, maxIters=5000, confidence=0.9999)
        if h is not None and mask.sum() >= 12:
            k = mask.ravel() > 0
            Hm, nin = h, int(k.sum())
            q, _ = proj(h, a[k]); rms = float(np.sqrt(((q - b[k]) ** 2).sum(1).mean()))
            q, w = proj(h, G)
            ins = (w > 0) & (q[:, 0] >= -.5) & (q[:, 0] <= W - .5) & (q[:, 1] >= -.5) & (q[:, 1] <= H - .5)
            share = float(ins.mean())
            xi = np.clip(np.rint(q[ins]).astype(int), 0, [W - 1, H - 1]); L[ins] = f[xi[:, 1], xi[:, 0]]
            M_src.append(a[k]); M_dst.append(b[k]); M_i.append(np.full(nin, i))
    rows.append([i, len(good), nin, rms, share, *Hm.ravel()]); lum.append(L)
os.makedirs(OUT + "s2", exist_ok=True)
np.savez_compressed(OUT + f"s2/{clip}.{part}.npz", rows=np.array(rows), lum=np.array(lum),
                    src=np.concatenate(M_src), dst=np.concatenate(M_dst), idx=np.concatenate(M_i))
