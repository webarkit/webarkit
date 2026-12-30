"""Draws poses on a clip's own frames. python draw.py <list.json> <out folder>
list.json: [{"clip","file","frame","H","M","processing":[w,h],"title","name"}]. Green: the SIFT estimate M. Red: the pose H. The target is 512x640 px."""
import json, os, sys
import cv2, numpy as np
items = json.load(open(sys.argv[1], encoding="utf-8")); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
def outline(H, k):
    H = np.array(H, float).reshape(3, 3); c = np.array([[-.5, -.5, 1], [511.5, -.5, 1], [511.5, 639.5, 1], [-.5, 639.5, 1]]).T
    q = H @ c
    return None if (q[2] <= 0).any() else ((q[:2] / q[2] + .5) * k - .5).T
for file in {i["file"] for i in items}:
    want = [i for i in items if i["file"] == file]; cap = cv2.VideoCapture(file); n = 0
    while True:
        ok, im = cap.read()
        if not ok: break
        for i in [w for w in want if w["frame"] == n]:
            a = im.copy(); k = a.shape[1] / i["processing"][0]
            for H, colour in ((i["M"], (0, 220, 0)), (i["H"], (0, 0, 255))):
                p = outline(H, k)
                if p is None: i["title"] += " [un vertice dietro la camera]"; continue
                p = np.clip(p, -20000, 20000)
                cv2.polylines(a, [np.round(p).astype(np.int32)], True, colour, 3, cv2.LINE_AA)
                cv2.circle(a, tuple(np.round(p[0]).astype(int).tolist()), 9, colour, -1)
            cv2.rectangle(a, (0, 0), (a.shape[1], 34), (0, 0, 0), -1)
            cv2.putText(a, i["title"], (8, 24), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.imwrite(os.path.join(out, i["name"] + ".png"), a); i["done"] = True
        n += 1
    print(file.split("/")[-1], n, "frames decoded")
missing = [i["name"] for i in items if not i.get("done")]
print(len(items) - len(missing), "drawn; missing", missing); sys.exit(1 if missing else 0)
