"""Pictures of the poses in out/read/pictures.json (r3-pictures.mjs): each accepted pose that is far from SIFT's
estimate, unjudged, or large on exit-board. One picture each, and sheets of twelve.
Green: the arm's pose. Yellow: SIFT's ESTIMATE of the frame (an estimate, not a reference). Red, thin: what arm S has
on that frame in the same run, when it has a pose.
usage: p-pictures.py  ->  pictures/<name>.png, pictures/sheet-<n>.png"""
import json, subprocess, os
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")
Q = np.array([[-.5, -.5], [511.5, -.5], [511.5, 639.5], [-.5, 639.5]])


def proj(M, p):
    q = np.c_[p, np.ones(len(p))] @ np.asarray(M, float).reshape(3, 3).T
    return q[:, :2] / q[:, 2:]


P = json.load(open(HERE + "/out/read/pictures.json"))
os.makedirs(HERE + "/pictures", exist_ok=True)
tiles = []
for x in P:
    pw, ph = x["processing"]
    raw = subprocess.check_output(["ffmpeg", "-v", "fatal", "-i", x["clip"], "-fps_mode", "passthrough", "-vf",
                                   f"select=eq(n\\,{x['frame']}),scale={pw}:{ph}:flags=bilinear", "-frames:v", "1",
                                   "-pix_fmt", "bgr24", "-f", "rawvideo", "-"])
    z = 2
    pad = 150 if pw > ph else 110
    im = cv2.copyMakeBorder(cv2.resize(np.frombuffer(raw, np.uint8).reshape(ph, pw, 3), None, fx=z, fy=z), pad, pad, pad, pad,
                            cv2.BORDER_CONSTANT, value=(90, 90, 90))
    t = lambda p: np.rint((p + .5) * z - .5 + pad).astype(np.int32)
    for H, c, w in ((x["S"], (60, 60, 255), 1), (x["sift"], (0, 220, 255), 2), (x["H"], (0, 255, 0), 2)):
        if H is None:
            continue
        q = proj(H, Q)
        if np.all(np.isfinite(q)) and np.abs(q).max() < 1e5:
            cv2.polylines(im, [t(q).reshape(-1, 1, 2)], True, c, w, cv2.LINE_AA)
    cv2.putText(im, x["label"], (8, 22), 0, .55, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.putText(im, f"S: {x['sState']}", (8, 44), 0, .55, (120, 120, 255), 1, cv2.LINE_AA)
    cv2.imwrite(f"{HERE}/pictures/{x['name']}.png", im)
    tiles.append(im)
# Sheets: twelve to a sheet, each tile fitted in 640 x 500.
TW, TH, COLS, ROWS = 640, 500, 4, 3
for s in range(0, len(tiles), COLS * ROWS):
    sheet = np.full((TH * ROWS, TW * COLS, 3), 40, np.uint8)
    for i, im in enumerate(tiles[s:s + COLS * ROWS]):
        f = min(TW / im.shape[1], TH / im.shape[0])
        r = cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
        y, x0 = (i // COLS) * TH, (i % COLS) * TW
        sheet[y:y + r.shape[0], x0:x0 + r.shape[1]] = r
    cv2.imwrite(f"{HERE}/pictures/sheet-{s // (COLS * ROWS) + 1:02d}.png", sheet)
print(len(tiles), "pictures,", (len(tiles) + COLS * ROWS - 1) // (COLS * ROWS), "sheets")
