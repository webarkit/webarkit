"""pinball-bench: every frame's SIFT homography to pinball.jpg, at the clip's size, brought to target px -> 480x270 px.
An ESTIMATE, not a reference. Same settings as the first reading's s2-sift.py and p1-pictures.py. -> out/bench-sift.json"""
import json, subprocess, sys, os
import numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor
cv2.setNumThreads(1)
HERE = os.path.dirname(os.path.abspath(__file__)); WT = "D:/kalwalt-github/webarkit-wt/tablet-pace/examples/"
vid = WT + "videos/pinball-bench.mp4"; W, H = 1280, 720; z = 480 / W
T = np.array([[z, 0, .5*z-.5], [0, z, .5*z-.5], [0, 0, 1]]); J = np.array([[614/512, 0, -.4074], [0, 768/640, -.3], [0, 0, 1]])
mk = lambda: cv2.SIFT_create(nfeatures=0, contrastThreshold=0.02, enable_precise_upscale=True)
ka, da = mk().detectAndCompute(cv2.imread(WT + "images/pinball.jpg", 0), None); pa = np.array([k.pt for k in ka])
def one(a):
    i, g = a; kb, db = mk().detectAndCompute(g, None)
    m = [x for x, y in cv2.BFMatcher().knnMatch(db, da, k=2) if x.distance < .75 * y.distance] if db is not None else []
    if len(m) < 12: return dict(frame=i, H=None, nin=0)
    h, k = cv2.findHomography(pa[[x.trainIdx for x in m]], np.array([kb[x.queryIdx].pt for x in m]), cv2.RANSAC, 3.0, maxIters=5000, confidence=.9999)
    n = 0 if h is None else int(k.sum())
    return dict(frame=i, H=(T @ h @ J).ravel().tolist() if n >= 12 else None, nin=n)
raw = subprocess.check_output(["ffmpeg", "-v", "fatal", "-i", vid, "-fps_mode", "passthrough", "-pix_fmt", "gray", "-f", "rawvideo", "-"])
F = np.frombuffer(raw, np.uint8).reshape(-1, H, W)
with ThreadPoolExecutor(2) as ex: R = list(ex.map(one, enumerate(F)))
json.dump(R, open(HERE + "/out/bench-sift.json", "w"))
n = [r["nin"] for r in R]; print(len(R), "frames; without an estimate:", sum(r["H"] is None for r in R), "; inliers min/median", min(n), int(np.median(n)))
