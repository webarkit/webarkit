"""Shared pieces of #316's exit reading: decoding (ffmpeg, passthrough), pts, SIFT against pinball.jpg.
No NFT code of the repository is used by any of the Python files here."""
import json, subprocess, sys, os
import numpy as np, cv2
CLIPS = "D:/kalwalt-github/media-originals/tab9-2026-12-24/"
HERE = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")
OUT = HERE + "/out/"
JPG = "D:/kalwalt-github/webarkit-wt/exit-reading/examples/images/pinball.jpg"
W, H = 1280, 720
TW, TH = 614, 768
S = 480 / 1280
COUNTS = {"exit": 2118, "exit-board": 490, "exit-board-2": 376}

def pts(clip):
    o = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                 "frame=pts_time", "-of", "json", CLIPS + clip + ".mp4"])
    t = [float(f["pts_time"]) for f in json.loads(o)["frames"]]
    assert len(t) == COUNTS[clip], (clip, len(t))
    return t

def frames(clip, pix="gray", want=None, vf=None, size=(W, H)):
    """Yields (index, image) for the wanted indices; checks the count when read to the end."""
    ch = 1 if pix == "gray" else 3
    cmd = ["ffmpeg", "-v", "fatal", "-threads", "2", "-i", CLIPS + clip + ".mp4", "-fps_mode", "passthrough"]
    if vf: cmd += ["-vf", vf]
    p = subprocess.Popen(cmd + ["-pix_fmt", pix, "-f", "rawvideo", "-"], stdout=subprocess.PIPE, bufsize=1 << 24)
    n = size[0] * size[1] * ch
    i = 0
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        if want is None or i in want:
            a = np.frombuffer(b, np.uint8)
            yield i, a.reshape(size[1], size[0]) if ch == 1 else a.reshape(size[1], size[0], 3)
        i += 1
    p.wait()
    assert i == COUNTS[clip], (clip, i)

def sift(n=0):
    # enable_precise_upscale: no half-pixel offset of the doubled first octave
    return cv2.SIFT_create(nfeatures=n, contrastThreshold=0.02, enable_precise_upscale=True)

def to480(p):
    """1280x720 px -> 480x270 px, pixel centres kept."""
    return S * (np.asarray(p, float) + 0.5) - 0.5

def proj(M, p):
    p = np.asarray(p, float)
    q = np.c_[p, np.ones(len(p))] @ np.asarray(M, float).reshape(3, 3).T
    return q[:, :2] / q[:, 2:3], q[:, 2]
