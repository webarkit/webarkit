"""Pictures of the steps in the case (one per distinct frame; loops 1-4 repeat), and, for scale, exit-board's worst steps.
Green: the step's quadrilateral. Yellow: exit, the frame's SIFT homography at 1280 brought to 480 (an ESTIMATE from the part
in view, not a reference); exit-board, R1. Blue dots: the inliers. The grey border is outside the frame.
Also prints the distance step - SIFT over the 8x8 grid, and the same SIFT homography against R1 on exit-board, to say what it is worth."""
from common import *
RX, RY = TW / 512, TH / 640
T = np.array([[S, 0, .5 * S - .5], [0, S, .5 * S - .5], [0, 0, 1]]); J = np.array([[RX, 0, -.4074], [0, RY, -.3], [0, 0, 1]])
grid = np.array([[(k % 8 + .5) / 8 * 512 - .5, (k // 8 + .5) / 8 * 640 - .5] for k in range(64)]); Q = np.array([[-.5, -.5], [511.5, -.5], [511.5, 639.5], [-.5, 639.5]])
load = lambda p: [json.loads(l) for l in open(OUT + p) if l.strip()]
s2 = {c: json.load(open(OUT + f"s2-{c}.json")) for c in ("exit", "exit-board")}; ref = json.load(open(OUT + "s3-reference.json"))["frames"]
siftH = lambda c, f: T @ np.array(s2[c]["H"][f]).reshape(3, 3) @ J
def dist(A, B):
    a, b = proj(A, grid)[0], proj(B, grid)[0]; d = np.linalg.norm(a - b, axis=1); v = (b > -.5).all(1) & (b[:, 0] < 479.5) & (b[:, 1] < 269.5)
    return float(np.sqrt((d**2).mean())), float(np.sqrt((d[v]**2).mean())) if v.any() else np.nan
def scale(M):
    p = proj(M, [[255.5, 319.5], [256.5, 319.5], [255.5, 320.5]])[0]; return float(np.sqrt(abs(np.linalg.det(np.array([p[1] - p[0], p[2] - p[0]])))))
def draw(img, st, other, label, name):
    Z, pad = 2, 420; im = cv2.copyMakeBorder(cv2.resize(img, None, fx=Z, fy=Z, interpolation=cv2.INTER_CUBIC), pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(90, 90, 90))
    P = lambda p: np.rint((np.asarray(p) + .5) * Z - .5 + pad).astype(int)
    for M, c in ((other, (0, 220, 255)), (st["H"], (0, 255, 0))):
        if M is not None: cv2.polylines(im, [P(proj(M, Q)[0]).reshape(-1, 1, 2)], True, c, 2, cv2.LINE_AA)
    if "src" in st:
        s = np.array(st["src"]).reshape(-1, 2); w = np.array(st["weights"])
        for p in P(proj(st["H"], s[w > 0])[0]): cv2.circle(im, tuple(int(x) for x in p), 4, (255, 80, 0), -1, cv2.LINE_AA)
    for k, l in enumerate(label): cv2.putText(im, l, (12, 26 + 24 * k), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(HERE + "/pictures/" + name, im)
lines = []
ex = {s["frame"]: s for s in load("ext/exit.s1.steps.jsonl") if s["loop"] == 1 and s["inliers"] <= 13 and (s["u"] is None or s["u"] > 2.246)}
for f, im in frames("exit", "bgr24", set(ex), "scale=480:270:flags=bilinear", (480, 270)):
    st = ex[f]; M = siftH("exit", f); e, v = dist(st["H"], M); c = scale(M)
    lines.append(f"exit {f}: step against SIFT's estimate over the grid {e:.2f} px ({e/c:.2f} target px), in view {v:.2f} px; SIFT inliers {s2['exit']['nin'][f]:.0f}; scale {c:.3f}")
    draw(im, st, M, [f"exit, frame {f}, {st['media']:.3f} s: {st['inliers']} inliers of {st['attempted']}, hull {st['hull']:.3f}, u {st['u']:.2f} px", "green: step; yellow: SIFT ESTIMATE, not a reference"], f"exit-{f}.png")
bo = {s["frame"]: s for s in load("ext/exit-board.s1.steps.jsonl") if s["loop"] == 1}
E = {f: dist(s["H"], ref[f]["R1"]) for f, s in bo.items()}; worst = sorted(E, key=lambda f: -E[f][0])[:3]
for f, im in frames("exit-board", "bgr24", set(worst), "scale=480:270:flags=bilinear", (480, 270)):
    st = bo[f]; draw(im, st, np.array(ref[f]["R1"]), [f"exit-board, frame {f}: {st['inliers']} inliers of {st['attempted']}, u {st['u']:.2f} px, e {E[f][0]:.2f} px", "green: step; yellow: R1. NOT in the case: the clip's largest errors"], f"exit-board-{f}.png")
part = [f for f in range(490) if ref[f]["group"] == "partial" and ref[f]["share"] < .36]
g = np.array([dist(siftH("exit-board", f), ref[f]["R1"]) for f in part])
lines.append(f"what SIFT's estimate is worth: exit-board, {len(part)} partial frames with under 36% in view, SIFT against R1 over the grid p50 {np.median(g[:,0]):.2f} p95 {np.percentile(g[:,0],95):.2f} max {g[:,0].max():.2f} px")
# the committed wall clip's step in the case
w = [s for s in load("ext/comm-a.s1.steps.jsonl") if s["loop"] == 1 and s["inliers"] <= 13 and (s["u"] is None or s["u"] > 2.246)]
for st in w:
    vid = JPG.replace("images/pinball.jpg", "videos/" + st["clip"])
    raw = subprocess.check_output(["ffmpeg", "-v", "fatal", "-i", vid, "-fps_mode", "passthrough", "-vf", f"select=eq(n\\,{st['frame']}),scale=480:270:flags=bilinear", "-frames:v", "1", "-pix_fmt", "bgr24", "-f", "rawvideo", "-"])
    im = np.frombuffer(raw, np.uint8).reshape(270, 480, 3); q = proj(st["H"], Q)[0]
    lines.append(f"{st['clip']} {st['frame']}: quadrilateral {q.round(0).tolist()}")
    # the same SIFT estimate, at the clip's own size
    j = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", vid]))["streams"][0]; w0, h0 = j["width"], j["height"]
    g = np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "fatal", "-i", vid, "-fps_mode", "passthrough", "-vf", f"select=eq(n\\,{st['frame']})", "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"]), np.uint8).reshape(h0, w0)
    sf = sift(); ka, da = sf.detectAndCompute(cv2.imread(JPG, 0), None); kb, db = sf.detectAndCompute(g, None)
    m = [x for x, y in cv2.BFMatcher().knnMatch(db, da, k=2) if x.distance < .75 * y.distance]; cv2.setRNGSeed(1)
    h, k = cv2.findHomography(np.array([ka[x.trainIdx].pt for x in m]), np.array([kb[x.queryIdx].pt for x in m]), cv2.RANSAC, 3.0, maxIters=5000, confidence=.9999)
    z = 480 / w0; M = np.array([[z, 0, .5 * z - .5], [0, z, .5 * z - .5], [0, 0, 1]]) @ h @ J; e, v = dist(st["H"], M); c = scale(M)
    lines.append(f"  step against SIFT's estimate over the grid {e:.2f} px ({e/c:.2f} target px), in view {v:.2f} px; SIFT inliers {int(k.sum())}; source {w0}x{h0}")
    draw(im, st, M, [f"{st['clip']}, frame {st['frame']}: {st['inliers']} inliers of {st['attempted']}, u {st['u']:.2f} px", "green: step; yellow: SIFT ESTIMATE, not a reference"], f"{st['clip'][:-4]}-{st['frame']}.png")
print("\n".join(lines)); open(OUT + "p1-pictures.txt", "w").write("\n".join(lines) + "\n")
