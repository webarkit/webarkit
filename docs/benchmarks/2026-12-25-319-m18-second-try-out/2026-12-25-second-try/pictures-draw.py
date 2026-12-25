"""The pictures of out/<name>-pictures/key.json: the frame at the clip's own size with the outline of one pose, green, and a
number. Nothing else is drawn or printed: not the clip, the frame, the arm, the schedule or SIFT's estimate.
usage: pictures-draw.py <name>  ->  out/<name>-pictures/<n>.png and sheets of three"""
import json, os, subprocess, sys
import numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor

D = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/") + f"/out/{sys.argv[1]}-pictures/"
Q = np.array([[-.5, -.5], [511.5, -.5], [511.5, 639.5], [-.5, 639.5]])
PAD = 60


def one(x):
    w, h = x["source"]
    raw = subprocess.run(["ffmpeg", "-v", "fatal", "-i", x["clip"], "-fps_mode", "passthrough", "-vf", f"select=eq(n\\,{x['frame']})",
                          "-frames:v", "1", "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE, check=True).stdout
    im = cv2.copyMakeBorder(np.frombuffer(raw, np.uint8).reshape(h, w, 3), PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT, value=(90, 90, 90))
    q = np.c_[Q, np.ones(4)] @ np.asarray(x["H"], float).reshape(3, 3).T
    q = q[:, :2] / q[:, 2:]
    q = (q + .5) * [w / x["processing"][0], h / x["processing"][1]] - .5 + PAD
    if np.all(np.isfinite(q)) and np.abs(q).max() < 3e4:
        cv2.polylines(im, [np.rint(q * 8).astype(np.int32).reshape(-1, 1, 2)], True, (0, 255, 0), 1, cv2.LINE_AA, 3)
    cv2.putText(im, str(x["n"]), (10, 44), 0, 1.4, (255, 255, 255), 3, cv2.LINE_AA)
    cv2.imwrite(f"{D}{x['n']:03d}.png", im)
    return im


with ThreadPoolExecutor(4) as ex:
    P = list(ex.map(one, json.load(open(D + "key.json"))))
H = max(p.shape[0] for p in P)
for s in range(0, len(P), 3):
    row = [cv2.copyMakeBorder(p, 0, H - p.shape[0], 0, 12, cv2.BORDER_CONSTANT) for p in P[s:s + 3]]
    cv2.imwrite(f"{D}sheet-{s // 3 + 1:02d}.png", np.hstack(row))
print(len(P), "pictures,", (len(P) + 2) // 3, "sheets")
