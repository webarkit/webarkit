"""Every frame's SIFT homography to pinball.jpg, at the clip's own size, brought to target px -> processing px.
An ESTIMATE, not a reference. The first check's s2-sift.py, with the worktree's variable (ST_WT) and one check more: the
clip's size is the one ffmpeg decodes, upright (00-fissato-nota-1.md, point 3), or nothing is read.
That one is M17's s2-bench-sift.py made general, with the same SIFT, ratio and RANSAC settings: the clip, its size and
the processing size are arguments; the x and y scales are separate; the frames are read as a stream; the RNG is
seeded before each RANSAC.
No NFT code of the repository is used.

usage: s2-sift.py <name> <clip.mp4> <srcW> <srcH> <procW> <procH>   ->  out/sift/<name>.json, out/sift/<name>.txt
"""
import json, subprocess, sys, os
import numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor

cv2.setNumThreads(1)
HERE = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")
WT = os.environ.get("ST_WT", "D:/kalwalt-github/webarkit-wt/second-try")
name, vid = sys.argv[1], sys.argv[2]
W, H, PW, PH = (int(x) for x in sys.argv[3:7])
# The stored size and the shown one have the same number of bytes: a stored one would be read as skewed stripes.
seen = subprocess.run(["ffmpeg", "-v", "error", "-i", vid, "-frames:v", "1", "-pix_fmt", "gray", "-c:v", "pgm", "-f", "image2pipe", "-"],
                      stdout=subprocess.PIPE, check=True).stdout[:32].split()[1:3]
if [int(x) for x in seen] != [W, H]:
    sys.exit(f"{name}: ffmpeg decodes {seen[0].decode()}x{seen[1].decode()}, not {W}x{H}")
zx, zy = PW / W, PH / H
# clip px -> processing px, pixel centres kept; target px (512x640) -> pinball.jpg px (614x768), M17's s3-target-map.txt
T = np.array([[zx, 0, .5 * zx - .5], [0, zy, .5 * zy - .5], [0, 0, 1]])
J = np.array([[614 / 512, 0, -.4074], [0, 768 / 640, -.3], [0, 0, 1]])
mk = lambda: cv2.SIFT_create(nfeatures=0, contrastThreshold=0.02, enable_precise_upscale=True)
jpg = cv2.imread(WT + "/examples/images/pinball.jpg", 0)
assert jpg is not None and jpg.shape == (768, 614), jpg.shape
ka, da = mk().detectAndCompute(jpg, None)
pa = np.array([k.pt for k in ka])


def one(a):
    i, g = a
    kb, db = mk().detectAndCompute(g, None)
    m = [x for x, y in cv2.BFMatcher().knnMatch(db, da, k=2) if x.distance < .75 * y.distance] if db is not None and len(kb) >= 2 else []
    if len(m) < 12:
        return dict(frame=i, H=None, nin=0, good=len(m))
    cv2.setRNGSeed(1)
    h, k = cv2.findHomography(pa[[x.trainIdx for x in m]], np.array([kb[x.queryIdx].pt for x in m]), cv2.RANSAC, 3.0, maxIters=5000, confidence=.9999)
    n = 0 if h is None else int(k.sum())
    return dict(frame=i, H=(T @ h @ J).ravel().tolist() if n >= 12 else None, nin=n, good=len(m))


def frames():
    p = subprocess.Popen(["ffmpeg", "-v", "fatal", "-i", vid, "-fps_mode", "passthrough", "-pix_fmt", "gray", "-f", "rawvideo", "-"],
                         stdout=subprocess.PIPE, bufsize=1 << 24)
    n, i = W * H, 0
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            assert len(b) == 0, (name, "a partial frame", len(b))
            break
        yield i, np.frombuffer(b, np.uint8).reshape(H, W)
        i += 1
    p.wait()


R = []
with ThreadPoolExecutor(2) as ex:
    batch = []
    for f in frames():
        batch.append(f)
        if len(batch) == 16:
            R += list(ex.map(one, batch)); batch = []
    R += list(ex.map(one, batch))
assert [r["frame"] for r in R] == list(range(len(R)))
os.makedirs(HERE + "/out/sift", exist_ok=True)
json.dump(dict(name=name, clip=vid, source=[W, H], processing=[PW, PH], frames=R), open(f"{HERE}/out/sift/{name}.json", "w"))
n = [r["nin"] for r in R]
line = f"{name}: {len(R)} frames at {W}x{H} -> {PW}x{PH}; without an estimate: {sum(r['H'] is None for r in R)}; inliers min/median {min(n)} {int(np.median(n))}"
open(f"{HERE}/out/sift/{name}.txt", "w").write(line + "\n")
print(line)
