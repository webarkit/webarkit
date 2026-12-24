"""Pictures. No step is large on exit-board, so none is owed; drawn for the eye: pinball-bench's far steps and D25x2's step in the case on the top exit.
Green: the step. Yellow: SIFT's ESTIMATE. Blue: the inliers."""
import json, subprocess, os, sys, numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); WT = "D:/kalwalt-github/webarkit-wt/tablet-pace/examples/videos/"; C = "D:/kalwalt-github/media-originals/tab9-2026-12-24/"
Q = np.array([[-.5,-.5],[511.5,-.5],[511.5,639.5],[-.5,639.5]]); T = np.array([[.375,0,-.3125],[0,.375,-.3125],[0,0,1]]); J = np.array([[614/512,0,-.4074],[0,1.2,-.3],[0,0,1]])
def proj(M, p): q = np.c_[p, np.ones(len(p))] @ np.asarray(M, float).reshape(3,3).T; return q[:,:2]/q[:,2:]
sb = json.load(open(HERE+"/out/bench-sift.json")); s2 = json.load(open(HERE+"/../2026-12-24-316-exit-reading/out/s2-exit.json"))["H"]
for clip, run, k, f in [("pinball-bench","every",1,191),("pinball-bench","D25",1,271),("pinball-bench","D15",6,90),("exit","D25x2",7,1229),("exit","D25x2",7,1629),("exit","D15",4,1636)]:
    S = [json.loads(l) for l in open(f"{HERE}/out/runs/{clip}.{run}.s{k}.steps.jsonl")]; st = [s for s in S if s["frame"]==f and s["loop"]>=1]
    if not st: print("absent", clip, run, k, f); continue
    st = st[0]; M = np.array(sb[f]["H"]) if clip!="exit" else T @ np.array(s2[f]).reshape(3,3) @ J
    raw = subprocess.check_output(["ffmpeg","-v","fatal","-i",(WT if clip!="exit" else C)+clip+".mp4","-fps_mode","passthrough","-vf",f"select=eq(n\\,{f}),scale=480:270:flags=bilinear","-frames:v","1","-pix_fmt","bgr24","-f","rawvideo","-"])
    P = 260; im = cv2.copyMakeBorder(cv2.resize(np.frombuffer(raw,np.uint8).reshape(270,480,3),None,fx=2,fy=2),P,P,60,60,cv2.BORDER_CONSTANT,value=(90,90,90)); t = lambda p: np.rint((p+.5)*2-.5+[60,P]).astype(int)
    for H,c in ((M,(0,220,255)),(st["H"],(0,255,0))): cv2.polylines(im,[t(proj(H,Q)).reshape(-1,1,2)],True,c,2,cv2.LINE_AA)
    if "src" in st:
        s = np.array(st["src"]).reshape(-1,2)
        for p in t(proj(st["H"], s[np.array(st["weights"])>0])): cv2.circle(im, tuple(int(x) for x in p), 4, (255,80,0), -1)
    cv2.putText(im,f"{clip} {run} seed {k} frame {f}: {st['inliers']}/{st['attempted']} inliers, u {st['u']:.2f}",(10,28),0,.7,(255,255,255),1,cv2.LINE_AA); cv2.imwrite(f"{HERE}/pictures/{clip}-{run}-{f}.png",im)
