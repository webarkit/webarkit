"""Step 3: the board's 54 inner corners in every frame of exit-board and exit-board-2, at 1280x720; and, on some frames,
again on ffmpeg's 480x270 bilinear frames (the tracker's), to test the 1280 -> 480 mapping. usage: s3-board.py clip part parts"""
import sys, os
from common import *
clip, part, parts = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); cv2.setNumThreads(1)
crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 0.001)
want = set(range(part, COUNTS[clip], parts)); I, C = [], []
def find(f, win):
    ok, c = cv2.findChessboardCorners(f, (9, 6), flags=cv2.CALIB_CB_ADAPTIVE_THRESH + cv2.CALIB_CB_NORMALIZE_IMAGE)
    if not ok: return None
    c = cv2.cornerSubPix(f, c.astype(np.float32), (win, win), (-1, -1), crit).reshape(-1, 2)
    if c[0, 0] > c[8, 0]: c = c[::-1]              # first corner top left
    assert c[0, 0] < c[8, 0] and c[0, 1] < c[45, 1]
    return c.astype(float)
for i, f in frames(clip, want=want):
    c = find(f, 7)
    if c is None: print(clip, i, "no board"); continue
    I.append(i); C.append(c)
os.makedirs(OUT + "s3", exist_ok=True); np.savez(OUT + f"s3/{clip}.{part}.npz", i=np.array(I), c=np.array(C))
if part == 0 and clip == "exit-board":
    D = []; byi = dict(zip(I, C))
    for i, f in frames(clip, want=set(I[::4]), vf="scale=480:270:flags=bilinear", size=(480, 270)):
        c = find(f, 3)
        if c is not None: D.append(c - to480(byi[i]))
    D = np.concatenate(D); print(f"1280->480 mapping: {len(D)} corners, found at 480 minus mapped: mean {D.mean(0).round(4)}, sd {D.std(0).round(3)} px")
