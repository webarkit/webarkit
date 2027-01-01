# 🖼️ Examples

Demos of the `CvBackend` contract. They live at the repo root rather than inside
a package because they exercise the **contract**, not one implementation —
swapping in another `CvBackend` (WebARKitLib-rs, once it implements one) later should mean changing one import, not rewriting a page.
See the [root README](../README.md) for how this fits into the wider webarkit ecosystem.

## 🚀 Running

Prerequisites: Node.js as pinned in [`.nvmrc`](../.nvmrc) (currently v24.21.0), npm 9+.

```bash
npm install
npm run build          # the examples load the built dist/, not the sources;
                       # this also writes bench-nft.html's package bundle and
                       # its provenance manifest into examples/dist/ (git-ignored)
npx http-server -p 8080 -s -c-1   # -c-1: Cache-Control: no-store (below)
```

**Serve with `Cache-Control: no-store`**, which `-c-1` sets: http-server's
default, `max-age=3600`, lets the browser run a module from its cache
without asking the server, or after a 304 that a date validator can grant,
so an edit made and reverted since the last load can still be the code that
runs, and no hash taken at Start can see it. `bench-nft.html` refuses a
session run when a module it loaded came from the cache, or a response
lacks `no-store`. The demos are not affected, but the same server serves
the whole repository, which is why the root README's command carries `-c-1`
too.

Then open <http://localhost:8080/examples/pinball-static-jsfeatnext-backend.html>,
<http://localhost:8080/examples/pinball-webcam-jsfeatnext-backend.html>,
<http://localhost:8080/examples/pinball-pose-jsfeatnext-backend.html>, or
<http://localhost:8080/examples/bench-nft.html>.

Serve over HTTP: ES modules do not load from `file://`, and `getUserMedia`
(the webcam demo) additionally requires a secure context — `http://localhost`
qualifies, a plain non-localhost `http://` host does not.

The demos use no bundler. The packages emit ESM with explicit file extensions,
so an import map in the page is enough to point the bare specifiers at the
built output.

**Two loading schemes, and why.** The demos load each package's own `dist/`
through an import map, because a demo must show how a consumer loads the
packages. `bench-nft.html` loads one bundle of the three instead,
`dist/webarkit-packages.mjs`, because it measures two detection arms that
must run the same code: its detection worker cannot read an import map, and
the packages import each other by bare name, so the worker loads the bundle
by URL and the page maps the package names to that same file. One artifact
for both arms, so they cannot diverge
([#110](https://github.com/webarkit/webarkit/issues/110)). The bundle is the
bench page's only; it is not how the packages are meant to be consumed.

## `pinball-static-jsfeatnext-backend.html`

Named for the backend it drives, leaving room for a `-purecv-backend` sibling
that runs the same page against the other implementation.

The full pipeline on two still images:

```
detect → describe → match → [filterMatches] → estimateHomography → poseFromHomography
```

It draws keypoints on both frames, match lines coloured by whether RANSAC kept
them, and — the part that actually tells you it worked — the target's outline
reprojected into the scene through the recovered homography. If that quadrilateral
lands on the pinball machine, every stage agreed with every other one.

Two things in it are not incidental, and both were found by the demo failing
first:

**The target is searched across scales, the scene is not.** In the photo the
printed target is about a third the size of the reference, and ORB descriptors
do not survive that on their own. The scene is treated like a live frame — one
level, whatever the camera gave — while the target is detected over eight
pyramid levels, which is how a tracker works too: the reference is prepared
once, offline, and the per-frame work stays cheap.

**Matching runs one target level at a time.** Pooling every level into a single
train set and applying Lowe's ratio test halves the match count, because the
same physical feature appears at several levels and the two best candidates are
then often both correct. Measured here: 99 matches per-level against 45 pooled (2.2×) — exact and
reproducible figures, re-measured after jsfeat-next 0.17 made `detect` a pure
function of its inputs (webarkit/webarkit#27, required since #28); the same
fix recovered the last corner of every image row, which is why every count
sits slightly above the 0.16-era measurements.
Partitioning is the caller's job — `Descriptors` is deliberately a flat buffer,
and `Keypoint.level` is what makes it possible from outside. Both pieces now
come from `@webarkit/nft-tracker`: `buildTargetFromImage` prepares the
multi-scale reference, and `buildLevelIndex` + `matchPerLevel` do the
per-level matching over the target's stored level ranges. The page keeps its
own explicit `detect → describe → match → estimateHomography →
poseFromHomography` calls, because showing every stage is what it is for.

The **"target from" selector** swaps `buildTargetFromImage` for a compiled
`.wnft` decoded from disk, leaving every later stage untouched — see
[Targets](#targets-targetspinballwnft) below.

### Why this one came first

Two reasons the static demo was built before the webcam one, not instead of it.

**Debuggability.** With a fixed input, anything strange on screen is the vision
code. A webcam adds lighting, focus, exposure, resolution and frame timing, all
of which can produce exactly the same symptom as a broken matcher. Getting the
pipeline right against two known images first is what made the webcam demo's
own parameters (resolution, keypoint cap, pyramid depth) measurable rather than
guessed — see its own section below.

**Architecture.** The `CvBackend` contract is deliberately _stateless_, and a
webcam demo is where that boundary actually gets tested: does the pipeline
still make sense called fresh every tick, with nothing carried over? The answer
turned out to be yes, with one caveat (see the known limitation below) — but a
_tracker_ (which target, when to re-detect, what to do when tracking is lost,
how to smooth the pose over time) is still the high-level AR layer's job, not
either example's. Neither demo attempts it.

## `pinball-webcam-jsfeatnext-backend.html`

The same pipeline, live, through `NftTracker` — the page calls
`tracker.process(frame, timestampMs)` once per tick and draws what comes
back. `NftTracker` carries state between ticks only for a target with
tracking patches (milestone M2 of
[#48](https://github.com/webarkit/webarkit/issues/48)); this page builds its
target with `buildTargetFromImage`, which writes none, so the tracker runs
detection-only — M1 of
[ADR-0001](../docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md) — and
carries **no state between ticks**: each frame is detected, matched and
pose-estimated from nothing, and a tick that fails to lock on has no memory of
the tick before it that did. The page still owns the
camera, the loop and the canvas; the package owns none of them (ADR point 7).

Parameters, chosen from measurements taken directly against these images (see
the commit `938aab0`'s follow-on and this README's own history for the sweep):
processing resolution capped at **480×360** and the scene capped at
**`maxKeypoints: 300`** — the two settings that gave the best speed/reliability
trade-off among six combinations tried (640×480, 480×360, 320×240 at a few
caps each); 320×240 was tried and rejected — not just slower, its matches
collapsed outright (12 instead of ~55), a resolution floor rather than a speed
one. The target stays at 8 pyramid levels, same as the static demo, computed
once before the camera even opens.

### Known limitation: single-scale live frame

Only the **target** is searched across pyramid levels; the live frame is
detected at `levels: 1` to stay fast. Comparing against the real ARToolKit
NFT / `WebARKitLib` engine (source in `webarkit/WebARKitLib`, `lib/SRC/KPM/FreakMatcher`)
surfaced why that is a real gap, not just a simplification: its
`numOctaves(width, height, kMinCoarseSize=8)` is called identically for the
reference image **and** the live query frame (`visual_database-inline.h`,
`addImage`/`query`) — at 320×240 (the actual resolution its own reference
example processes video frames at, `threejs_worker_ES6.js`: `pscale = 320 /
Math.max(vw, (vh/3)*4)`) that is still 5 octaves × 3 scales/octave = 15 scale
samples, symmetrically, on both sides.

This adapter's `detect()` does the equivalent — pyramid + `DetectOptions.levels`
— but this demo only spends that budget on the target. A caller needing the
live frame's own scale to vary (camera far from the target, or moving) should
pass `levels` > 1 to the scene's `detect()` call too; the trade-off is
per-frame cost, which is exactly why this demo does not do it by default (see
the parameters above). Worth revisiting once the cost of a lighter multi-level
search on the scene side is measured with the same rigour the current
parameters got — tracked informally against this file for now, no issue yet.

## `pinball-pose-jsfeatnext-backend.html`

Draws the tracker's **pose** ([#200](https://github.com/webarkit/webarkit/issues/200)).
Every other page draws the target's corners under `H`, and the pose filter
of [#106](https://github.com/webarkit/webarkit/issues/106) (`poseFilter`,
merged in [#199](https://github.com/webarkit/webarkit/pull/199)) does not
touch `H`, so until this page it changed no pixel anywhere. Here, beside
the corners under `H` (amber), the page projects through `K · [R | t]`:

- `result.pose`, in green: the target's outline at `z = 0`, a box standing on
  it, a quarter of the target's width high, and its three axes from the
  target's centre (x red, y green, z blue);
- optionally, behind a checkbox, `result.poseSelection.pose` in magenta,
  dashed, drawn over it: the unfiltered pose. With the filter off the two
  coincide; with it on they show its effect side by side. The stats panel's
  angle between the two rotations is a display, not a metric.

The model is the target's plane in level-0 pixels, `z = 0` on the plane, as
`projectPose` in `packages/nft-tracker/test/pose/pose_metric.ts` defines it.
The box stands on `−z`: `Pose` is in the OpenCV camera frame, which looks
down `+Z`, and the target's `x` and `y` run the way the camera's do, so `+z`
points into the target and `−z` toward the camera.
`js/pose-draw.mjs` explains the derivation, its tests check it on synthetic
poses, and the page reports whether it held on every pose it drew since the
last Start or filter change (`data-box-top-nearer`), which `npm run check:page`
reads on the static clip's real poses. It holds for a pose that shows the
target's printed side. A pose that shows it from behind (`R[8] < 0`), as some
`"DETECT"` results with 5 or 6 inliers do in `pinball-bench.mp4`'s opening
frames, stands its box behind the plane, and the flag reads `"false"`.
A pose with any point on or behind the camera's plane is not drawn.

**It needs `targets/pinball.wnft`**, loaded and decoded as `bench-nft.html`
loads it. A target from `buildTargetFromImage`, as the webcam demo builds
one, has no tracking patches, so its tracker runs detection-only, every
result is `"DETECT"`, and the filter, which resets on any result that is
not `"TRACK"`, never acts. The page refuses to start on a detection-only
tracker.

**The filter switch:** off, or `{ mode: "one-euro" }` with its five
parameters (`rotation` and `translation` `minCutOff` and `beta`, and
`dCutOff`), which default to the package's exported `DEFAULT_POSE_FILTER_*`
constants. A change rebuilds the tracker, so the filter starts unseeded.
The processing box is the bench page's default, 480×360, and every other
tracker option is the package's default, as the bench page runs with no
`?tracker=`, but for the second try: on here, as the tracker ships, and off
there (**The second try**, below).

**Timestamps.** For a bundled clip this page passes `process` the frame's
media time in milliseconds, from `requestVideoFrameCallback`'s metadata, so
the filter sees the clip's own frame spacing whatever the processing rate.
At a loop wrap the timestamp steps back, which resets the filter by its
reset rule; the stats panel counts the wraps. For the webcam it passes
`performance.now()`, as the webcam demo does. This is the page's own
choice: `bench-nft.html` passes `performance.now()` for a clip too, and
reads media time only for its loop counter and its export, so with a filter
on it would see wall-clock spacing.

**It is not a measurement.** No exported value reads the pose, and this
page exports nothing.

## `bench-nft.html`

Measures the pipeline frame-by-frame on whatever device opens it, against a
live webcam, a user-chosen video file, or one of six bundled reference clips
(`videos/pinball-*.mp4`) — the two video sources loop, so a short clip
still fills the measurement window and a run can be repeated; a webcam is
already live and has no clip to loop. It changes nothing
about how the pipeline runs — it only times it, in eight stages per frame
(frame acquisition, grayscale conversion, `detect`, `describe`, `match`,
`estimateHomography`, `poseFromHomography` and the frame total; a worker
run adds a ninth, `detectionPost`, below) and, when
`NftTracker` runs, in its own timings of its tracking step.
p50, p95 and max are kept over a configurable window (frame count), and the
whole window is downloadable as JSON, with the user agent, the source and
processing resolutions, and a device label typed in by hand — none of that
is inferrable from the numbers alone, and a benchmark without it cannot be
told apart from the one run before it.

Three modes, selected before pressing Start (or with `?mode=`):

- **stateless pipeline** (`stateless`) — the same `detect → describe →
match → estimateHomography → poseFromHomography` calls as the static demo,
  written out in `js/bench-stateless.mjs` rather than through `detectTarget`,
  against `@webarkit/nft-tracker`'s own `DEFAULT_SCENE_LEVELS` /
  `DEFAULT_MAX_SCENE_KEYPOINTS` / `DEFAULT_RATIO` / `DEFAULT_RANSAC_THRESHOLD`.
  Like `detectTarget`, and unlike the static demo, it refuses a fit RANSAC
  accepted on fewer than `MIN_DETECTION_INLIERS` (5) inliers, as a LOST frame
  with the reason `too-few-inliers`
  ([#191](https://github.com/webarkit/webarkit/issues/191), from commit
  `7d3b914`), and, like it, one whose `H` does not show the target facing
  the camera (`targetSide`), with the reason `not-facing`
  ([#202](https://github.com/webarkit/webarkit/issues/202)); a test holds the
  two to the same answer. Before each of the two changes it posed the fits that
  change refuses, so a stateless export from before one and one from after it
  are not comparable on the hand-held clips. Each export's
  `provenance.manifest.served` records the served files' hashes, which tell the
  two apart.
- **NftTracker, detection-only** (`detection-only`) — `tracker.process(frame,
timestampMs)` with `detectionOnly: true`: M1 of
  [ADR-0001](../docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md),
  every frame detected from scratch, the same pipeline as the stateless mode
  and expected to report the same match and inlier counts. Exports made before
  the tracking mode called this mode `tracker`; their target had no patches,
  so it was detection-only too.
- **NftTracker, tracking** (`tracking`) — M2's `LOST → DETECT → TRACK` state
  machine: a detection locks on, and the frames after it track the target's
  patches without detecting. It needs a target with patches.

One of those defaults can be overridden per run: **max keypoints (scene)**,
the `maxKeypoints` budget passed to the scene-side `detect` (the stateless
pipeline passes it directly, `NftTracker` receives it as
`maxSceneKeypoints`). It defaults to `DEFAULT_MAX_SCENE_KEYPOINTS`, so a run
that leaves it alone is the same run this page measured before the control
existed. It can also be set from the URL —
`bench-nft.html?maxKeypoints=150` — which is quicker than a number field on a
phone reached over `adb reverse`; a missing, non-numeric or non-positive
value falls back to the default. The export records the budget a run used as
`maxKeypoints` (an export without that field predates the control and ran at
the default), and every frame records `numSceneKeypoints`, what `detect`
actually returned. The two differ whenever a frame has fewer corners than the
budget, and a timing taken on such a frame says nothing about the budget.

The **processing box** can be overridden the same way. Every frame is fitted
into it with aspect ratio preserved, which decides how many pixels the
`acquire` stage draws and reads back, and how many `detect` then searches.
It defaults to 480×360, the page's box from the start, and can be set with
the two "processing box" fields or from the URL:
`bench-nft.html?procWidth=360&procHeight=360`. A square box gives the same
long side to a portrait and a landscape source, which is how the two can be
compared at equal output size. The export records the configured box as
`processingBox` (absent in exports that predate it, which used 480×360),
next to `processingResolution`, the size the source was actually fitted to.

For a **webcam** source, a menu next to the radio chooses the **rear**
(default) or **front** camera, or set it from the URL with `?camera=rear` or
`?camera=front`. Without it, Android Chrome opens the front camera, which
can't be pointed at a target while you look at the screen. The request is a
preference (`facingMode: { ideal: … }`), so a laptop with a single webcam
still gets that webcam. The export's `camera` field records what was asked
for and what the camera actually delivered: `facingMode`, `frameRate`, and
the camera's name as the browser reports it. The frame rate is recorded
because, on the file path, frame rate measurably changed `acquire` (see
[`docs/benchmarks/README.md`](../docs/benchmarks/README.md)). The field is
`null` for file and bundled-clip runs.

Every mode is timed by wrapping the `CvBackend` instance passed to it, so the
stage split is available for `NftTracker` even though `process()` does not
expose it. Both `NftTracker` modes are also given a `clock`
(`performance.now`), and the tracker reports its tracking step's own
`timings`: `trackMs` for the whole step, of which `pyramidMs` is
`buildFramePyramid`, `alignMs` `alignPatch` (each patch's warp and its
alignment) and `fitMs` `robustHomography` — exactly as `src/tracker.ts`
defines them. On a TRACK frame nothing is detected, so the detection stages'
percentiles are taken over the frames that detected.

**The target** (`?target=`). By default the page builds its target at load
with `buildTargetFromImage`, from `images/pinball.jpg` at 640 px on its long
side; that target has no patches, and a run with no parameters stays the run
this page always measured. The other choice is `targets/pinball.wnft`,
fetched and decoded, never built here — the only target with patches (48 of
16 × 16, 47 of them from level 0) — and the tracking mode selects it. Start refuses
to track a target the tracker would not track, before any source starts,
rather than run detection-only under the tracking label. The export's
`target` records which one a run used: `file`, the file's `sha256`,
`builtWith` for the in-page build, and what it carries.

**Comparing two modes on the same footage.** `timestampMs` passed to each
tick is `performance.now()`, not `video.currentTime`, so two separate Start
clicks against a looped video land at two different, arbitrary points in the
loop by default — two runs then measure
different content, not just different code paths, which defeats the point of
comparing them. The **"start at (s)"** field (either video source; a webcam
has no timeline to seek) seeks there before the first tick, so running it once
for each mode with the same value gives two runs over the same _starting_
point. The export carries `startAtSeconds` (`null` for a webcam run) precisely
so a downloaded report can be checked to have actually started from the same
point, rather than trusted on the assumption that the field was set the same
way both times.

**A shared `startAt` is not a shared frame sequence, though.**
`requestVideoFrameCallback` fires once per frame the browser actually
_presents_, and a main thread busy for longer than the clip's own frame
interval (real here: `total`'s own p50 sits close to a ~25fps clip's ~40ms
budget) makes the browser coalesce to the latest decoded frame, skipping
whichever ones went stale while it was blocked. Two modes cost a slightly
different number of milliseconds per frame, so
they skip a different number of frames and drift apart — tick 47 in one run
is not guaranteed to be the same clip moment as tick 47 in the other, even
from an identical `startAt`. Each frame's own `mediaTimeSeconds` (from
`requestVideoFrameCallback`'s metadata, or `video.currentTime` on the rAF
fallback) is recorded for exactly this reason: **compare two exports by
`mediaTimeSeconds`, not by array index or position in `frames`.**
`scripts/compare-bench.mjs` does exactly that (below).

**What each frame records.** Besides the stage timings and the counts every
export has always had (`numSceneKeypoints`, `numMatches`, `numInliers`, `ok`,
`reason`, `mediaTimeSeconds`), each frame carries its `state` (`LOST`,
`DETECT` or `TRACK`; for the stateless pipeline, `DETECT` with a pose and
`LOST` without one), the tracker's `quality`, `trackLoss`, `tracking` (the
step's patch counts and its fit's `inliers`, `rmsError`, `fitIterations` and
`fitConverged`) and `trackerTimings` — copied as the tracker reports them,
`null` without a tracker — and `corners`, the target's four corners
reprojected into the frame by the frame's homography. Five fields say what
became of detection on the frame (`DEFINITIONS.detectionUse`):
`needsDetection` (the frame ended without a lock and the tracker asks an
application for a detection — only a worker run's tracker does),
`detectionUse` (`internal`: the tracker detected on this frame; `consumed`: a
worker's detection was handed to `process` and used; `ignored`: one was handed
in while a lock held, which the policy never does; `none`; `null` for the
stateless pipeline), `detectionLatencyMs` (this frame's timestamp minus the
consumed detection's), `detectionInFlight` (a worker's detection was in
flight while `process` ran) and `detectedAt` (`{ timestampMs,
mediaTimeSeconds, framesAgo }`: the frame the used detection was computed on
— this one for the tracker's own, the frame posted to the worker for a
consumed one — or `null`). A worker run's frames that posted to the worker
also time the post, `timings.detectionPost`, inside `total`; it is absent,
not 0, on every other frame.

**The run summary.** The "Run summary" panel, and the export's `runSummary`,
over the same window as the stage percentiles (the export's, with `?loops=`,
over the counted loops: see the run protocol below): the frames per state and the
**TRACK share**; **re-acquisitions** (a re-detection on the first frame after
a loop wrap counted apart); a lock's **first steps**, and how many were
confirmed, and a **held lock's steps**, and how many were lost (a loss on the
first frame after a loop wrap counted apart);
**`trackStepMs`** — `trackMs` on TRACK frames, ADR-0001 point 5's tracker-side
TypeScript compute in the tracking state, against its 8 ms at p95 —
`pyramidMs`, `alignMs`, `fitMs` and the frame pyramid levels built; fit health
(fits that stopped at their cap, which the tracker reports rather than
refuses); quality and tracked patches; and the corners' **`jitterPx`** —
their standard deviation about their own straight-line motion within each
one-second window, so neither a slow drift of the footage nor the run's frame
rate moves it — and **`spreadPx`**, their standard deviation over the whole
run, motion and drift included. Both pool every frame with a pose, DETECT and
TRACK alike, so one wrong detection weighs on them heavily: read them on a
clip where the target stays in view and every pose is right, such as the
static clip. Each is defined once, in
[`js/bench-metrics.mjs`](./js/bench-metrics.mjs)'s `DEFINITIONS`; the page
shows the ones it headlines, and every export carries all of them with
`metricsVersion`, so two exports cannot mean different things by one name.
The export also records `ticks`, the frames processed since Start (the window
is the last `windowSize` of them), and `clockResolutionMs`: Chrome coarsens
`performance.now()` to 0.1 ms on a page that is not cross-origin isolated, so
a stage cheaper than that reads 0.

**Comparing two exports: `scripts/compare-bench.mjs`.**
`node scripts/compare-bench.mjs first.json second.json` prints both runs'
summaries and the corners' jitter and spread on the frames both posed
(`DEFINITIONS.alignment`): the tracking and the stateless run of one clip,
side by side, on the same footage. It refuses — one line, exit 1 — exports it
cannot align: a webcam run (its media time is the stream's), an export from
before `metricsVersion` 1, or of a version the module does not read
(`READABLE_METRICS_VERSIONS`), another clip, another processing size, or one
whose second-try option (`?secondTry=`, below) the tracker would refuse, or
whose frames do not bear it out. A row names each run's second-try arm.

**`metricsVersion` 2 adds a stability metric of the pose.** Each frame gains `H`,
at full precision, and `poseCorners`, the target's corners through
`K · [r1 r2 t]` of the result's pose, `K` being `intrinsics(width, height)` of the
processing size: assumed, and no calibration. The summary gains `posePosedFrames`,
`poseJitterWindows`, `poseJitterPx` and `poseSpreadPx`, the same frozen formulas over
`poseCorners`. No version 1 key changes meaning. **It reads jitter, not accuracy:** it
cannot see a constant offset between two arms, so a lower figure is not a nearer pose.
`compareExports` reads versions 1 and 2. On two version 2 exports it adds a pose part
beside the comparison under `H`, with `poseCornerDistancePx`, a descriptive reading;
on a pair with a version 1 export that part is `null`. `compare-bench.mjs` prints it
in the same table, below the corners' rows: each run's whole-window `posePosedFrames`,
`poseJitterPx` and `poseSpreadPx` (`—` for a version 1 export), then the pose part's
`poseJitterWindows`, `poseJitterPx` and `poseSpreadPx` of each run on the media times both
have `poseCorners`, and the pair's `poseCornerDistancePx`, its row labelled descriptive,
never a criterion. Where the part is `null` it prints one row saying why: a version 1
export, or no media time with `poseCorners` in both. Each pose figure's definition is
printed after the table, as `jitterPx`'s and `spreadPx`'s are. The definitions are in `DEFINITIONS`, and the record is
[#228's registration](../docs/benchmarks/2026-11-06-228-133-stage3-registration.md).

**Checking an export for a stalled clip: `scripts/stall-check.mjs`.**
`node scripts/stall-check.mjs export.json` runs the stall check of M3's step
7 (`js/bench-stall.mjs`, #117) over one export: a line with its largest gap
in media time and the loops it read, a `FAIL` line for each failure — an arm
can fail more than once, one line a loop or a frame — then `stall check:
PASS` or `stall check: FAIL`, exit 0 or 1. An export it parses but cannot
read (no clip duration, fewer than two frames, a `frames` that is not a list,
a frame that is not an object, a media time that is not finite) has no first
line, and fails with a line naming why: exit 1. With no path, a file it
cannot read, one that is not JSON, or JSON that is not an object, there is no
check to run: one line on stderr, no verdict, exit 2. Its four arms
— gaps, monotonicity, coverage, cumulative — and where their bounds come
from are in [the M3 record](../docs/benchmarks/2026-10-01-m3-session-additions.md#a-per-run-check-for-a-stalled-clip),
which also keeps the copy that ran. The page does not run it.

**Timing the frame pyramid on the device.** The tracker builds only the
pyramid levels its patches start on; with `pinball.wnft`'s patches — 47 of
level 0 and one of level 1, every one seen below its own scale — on the
bundled clips and on the camera path, that is one level — the frame itself,
nothing computed — so `pyramidMs` reads about 0. The **Time frame
pyramid** button measures what #63 estimated instead: `buildFramePyramid` at
1–6 levels of 270×360, 480×270 and 640×480, by
`packages/nft-tracker/scripts/bench-tracking.mjs`'s method (p50 and p95 of 300
runs after 50 warm-up), downloaded as its own JSON.

**URL parameters.** Besides `?maxKeypoints=`, `?procWidth=`/`?procHeight=`
and `?camera=`: `?mode=`, `?target=`, `?window=` (10–2000 frames) and
`?clip=` (a bundled clip's file name, which also selects that source) — e.g.
`bench-nft.html?mode=tracking&window=300&clip=pinball-static.mp4`
(tracking defaults to `target=wnft`); and `?detection=`, `?loops=`,
`?run=`, `?seed=`, `?poseFilter=` and `?secondTry=`, below. A value of one of
those six that cannot be read refuses Start rather than fall back to a default.

**Seeded RANSAC: `?seed=`.** An integer in [-4294967295, 4294967295] seeds
every detection's RANSAC from the seed and the media time of the frame it
detects (`frameRng` in [`js/frame-rng.mjs`](./js/frame-rng.mjs), #151): the
tracker's own detection through its `rngFor`, the worker's from the seed and
media time each `detect` message carries, and the stateless pipeline's through
`estimateHomography`'s `rng`. The same frame draws the same samples in any run,
on either path. The export records `seed` and `seedPolicy` (`frame`), both
`null` without a seed, which draws as the page always has. Start refuses a
seeded run on a backend that does not declare `deterministicRansac`. A media
time does not fix a frame's pixels: under load the page's grab can return
another frame's for the same `mediaTime`, and a seed cannot make different
pixels detect alike (`check:page`'s seeded check compares only frames whose
grabbed pixels are identical).

**The pose filter: `?poseFilter=`.** `one-euro` runs `NftTracker` with its
`poseFilter` option on, at the package's defaults (`DEFAULT_POSE_FILTER_*` in
`packages/nft-tracker/src/tracker.ts`), in the tracking and the
detection-only modes (#243); `off`, or no `?poseFilter=`, runs it off, as the
page always has. The filter's parameters are not read from the URL: a
campaign measures the shipped defaults. Anything else, a parameter included,
refuses Start, and so does `one-euro` in the stateless mode, which has no
tracker. The page builds the option with every parameter written out from the
bundle's defaults, `{ mode: "one-euro", rotation: { minCutOff, beta },
translation: { minCutOff, beta }, dCutOff }`, or `{ mode: "off" }`
(`poseFilterOption` in [`js/bench-params.mjs`](./js/bench-params.mjs)), and
the export records that same object in `tracker.options.poseFilter`, so a
filtered export stays readable after a default changes. An export older than
the option has none there, and ran off. A stateless export has no `tracker`,
so it records no filter, `off` included. `poseCorners` read the result's
pose, which is the filtered one with the option on. The filter reads
`process`'s `timestampMs` as milliseconds, and the page passes
`performance.now()` taken at the start of each frame's callback: wall time,
not the clip's media time, on both detection paths.
`replay-clips.mjs --sequence` replays an export with the options it recorded,
so a filtered export replays filtered, with the parameters it recorded, but
on the clip's media time in milliseconds, not the device's wall time.
`replay-clips.mjs --transfer`, which replays with its own options, refuses an
export recorded with the filter on rather than replay it unfiltered.

**The second try: `?secondTry=`.** `last-pose` runs `NftTracker` with its
`secondTry` option on, `{ mode: "last-pose" }` (#320): a held step that is
refused runs once more on the same frame, from the last pose
([`packages/nft-tracker/README.md`](../packages/nft-tracker/README.md)). `off`,
or no `?secondTry=`, runs without it. **That default is the page's, not the
tracker's,** which has the second try on (#321): the page keeps it off, by the
maintainer's choice, so that its exports stay comparable with the older ones, and
passes the option in full either way. The pages that show the
tracker rather than measure it, `pinball-pose-…` and `pinball-webcam-…`, name no
`secondTry` and run it as it ships; the webcam one only detects, so it never tries
again. The second try runs in the tracking mode, on both detection paths, since
the step is the main thread's in either. Anything else refuses Start, and so does `last-pose` in the two modes
with no step to try again: the stateless one, which has no tracker, and
detection-only, which holds no lock. The export records the option in
`tracker.options.secondTry`; an export older than it has none there, and ran
without. With the option on every frame carries `secondTry`: `null` when no
second try ran on it, or `{ kept, loss }`, whether its pose was kept and, if
not, why it was refused. With it off no frame has the key. A frame with a second
try has the time of both steps in its `trackerTimings`, so `trackStepMs`, taken
over the TRACK frames, includes it where it was kept; a refused one's time is
in its frame's `trackerTimings` and in `frameMs`. A frame that a second try saved
counts in `heldLockSteps.n` and not in `lost`. The page's definitions do
not change with the option, and neither does `metricsVersion`.
`compare-bench.mjs` names each run's arm, `replay-clips.mjs --sequence` replays
an export with the option it recorded, off when it recorded none, and
`--transfer`, which replays with its own options, refuses one recorded with it
on, or whose frames say it was. Every other form of `replay-clips.mjs` runs with
it off.

### Detection off the frame loop: `?detection=worker`

In the tracking mode, `?detection=worker` moves the detection pipeline off the
frame loop into a module worker — the measurement
[`docs/benchmarks/README.md`](../docs/benchmarks/README.md) plans in
"2026-09-29 — M3: detection off the frame, measured". `?detection=sync`, the
default, is the tracker's own detection on the frame loop, and stays the
baseline. The worker is `js/detection-worker.mjs` over
`js/detection-worker-core.mjs`. A module worker does not read the page's
import map, so it imports the packages by URL from the page's bundle,
`dist/webarkit-packages.mjs`, which **`npm run build` writes** (git-ignored,
like the packages' `dist/`). The page's own import map points at the same
file, so without that build the page does not start at all: its module
script fails to load, with the error in the console only.

**Provenance.** `npm run build` also writes `dist/provenance.json`: the
commit, whether the guarded paths were clean, and the hash of the bundle and
of each file the page serves unbuilt. At Start, a session run (`?loops=` or
`?run=`) fetches those files again, revalidating with the server, and is
refused, with the reason, if any differs, if the tree was dirty, if the
manifest changed since the page loaded, or if the page or the worker loaded a
module the manifest does not list. A worker run is also refused when a module
the manifest marks as the worker's is missing from the page's resource
timeline: Chrome records the worker's imports there, and a browser that does
not leaves the check blind, which must refuse rather than pass. So, for the
same reason, does a module or the page run from the HTTP cache (its body did
not cross the network: a cache hit, or a 304, which can be validated by date
and so does not prove the bytes), a resource timeline whose buffer has
overflowed, and a response without `Cache-Control: no-store`. Each refusal
names its own remedy, and every finding is also written into the export's
`provenance.note`, in a run that is not a session run too. This attests the bytes the server serves
at Start, not those the page loaded earlier; the load-time comparison narrows
that gap without closing it. Other runs are only recorded. Every export
carries what was checked under `provenance`, beside `protocol`.

At load the page starts the worker and sends it the `.wnft` bytes and the
detection options the tracker runs with (`init` is sent again at Start if the
keypoint budget changed). Start is enabled only once the worker answers
`ready` with the SHA-256 of the target the page decoded; a worker that fails to
load or to prepare the target keeps Start disabled and shows why — never a
silent fall back to `sync` under a URL that asked for the worker — and one that
fails after `ready`, even while a Start is starting its source, refuses that
Start with its own error, before any frame is processed. Start refuses,
in one line and before any source starts, the worker outside the tracking
mode or with the in-page image target.

The tracker then runs with `externalDetection` and never detects itself, and
the page follows the on-demand policy (`js/detection-policy.mjs`): a frame
that ends without a lock asks for a detection; the page posts that frame's
grey pixels to the worker — transferred, not copied — if no detection is in
flight or held, and drops the request otherwise; the result is held and handed
to the next frame's `process`, whose tracking step confirms or refuses it.
The stats list shows the jobs posted and consumed, the requests dropped and
the job in flight. A job the worker fails, or leaves unanswered for 5 s, or a
throw anywhere in a frame's callback — the policy, the tracker's `process`,
the post, and everything after them, the frame's record, the overlay, the
stats — stops the run with the status `failed` and the error, its cause naming
the frame on one line, and that run is not exported: reload the page to run
again. A synchronous run stops the same way on a throw anywhere in a frame's
callback, rather than leave its loop dead with no error shown; its export stays
possible, with `run.endedBy: "failed"`, and its `protocol` says it is not a
session run.

A worker run's export adds `detection`: its `path`, `policy` (exports older
than #110 also carry `workerBundleSha256`, the old worker bundle's hash; newer
ones attest the code under `provenance`), `accounting`, `staleReplies` (the worker's replies to
this run's own jobs that arrived after it ended — one per job it discarded at
its end, so never more than `discardedAtStop`; a second reply to such a job
fails the worker — discarded rather than handed in, counted on this run
whenever they arrive, between runs or during a later run, and exported as the
count stood when the export was taken; the routing is
`js/detection-replies.mjs`) and `jobs`, one
per detection posted — `jobId`, `runId`, the posting frame's `tick` (its index
since Start), `frameTimestampMs` (that frame's `timestampMs`) and
`frameMediaTimeSeconds`; `postedAtMs` and `arrivedAtMs`, on the main thread's
clock; `handlerMs`, the time of the handler that received the result;
`workerMs`, the worker's stage times and `total`, on its own clock;
`consumedAtTick`, and `outcome` (`consumed`, `ignored` or `discardedAtStop`);
and `lateReplyAtMs`, when a reply to a job discarded at the run's end arrived,
on the main thread's clock, or `null`.
A job that never got a reply has `null` arrival, handler and worker times. The
accounting is asserted, not described: `requests = consumptions + dropped +
discardedAtStop`, and `ignored = 0` (`DEFINITIONS.detectionAccounting`).
**Download refuses** — one line, `Not exported: <why>`, nothing saved — a
worker run that fails either, one that stopped on an error, and one still
going, whose accounting closes when it ends. A refusal is about the Download,
not the run: it leaves the status row as it was (`done`, `stopped` or
`failed`), so the row still says how the run ended. A synchronous run's export
has `detection.path: "sync"` and no jobs.

**The run protocol.** `?loops=N` (a clip, not the webcam) makes a run of
whole loops of the clip: loop 0, from the run's first frame, warms up, loops 1
to N are counted, and the page stops itself on its first frame of loop N + 1,
with the status `done`. The export records `loops: { firstLoop: 1, loopCount:
N }` and `clipDurationS`, and its stage summary `summaryMs` and its
`runSummary` read the counted loops' frames — never the warm-up loop's, whose
first acquisition is cold; `summaryMsFrames` says `counted loops`, and
`window` in a run without `?loops=` — except `trackTimeShare` — the share of video time with a confirmed
lock, over those loops on a fixed grid of media time — which reads them all,
and is `complete` only if the window still holds the warm-up's last frame:
give a run of several loops `?window=2000`. Media time is unwrapped with the
clip's duration (`clipDurationS`, the browser's `video.duration`); a frame past
it by more than 1 ms would lay the loops over each other, so it is refused
rather than read: the `trackTimeShare` row shows why, and Download refuses the
run in one line. A frame past it by at most 1 ms is rounding, and stands at the
clip's end, whatever frame the run processed next; a frame with no finite
media time is refused the same way. `?run=` is the run's place in a
session's order, exported as `run.order` beside `run.startedAtIso`,
`run.endedAtIso` and `run.endedBy`, how the run ended: `done`, `stopped` (Stop)
or `failed` — a run that failed is `failed` whatever ended it first — with
`run.failure`, the cause the page showed, or `null`. For example:
`bench-nft.html?mode=tracking&detection=worker&clip=pinball-bench.mp4&window=2000&loops=4&run=2`.

**A session run.** Every export records `protocol: { sessionRun, gaps }`
(`sessionRunGaps` in [`js/bench-metrics.mjs`](./js/bench-metrics.mjs),
`DEFINITIONS.protocol`): whether the run is one of the device session's, and
what keeps it from being one, a line each. A session run is a tracking or a
stateless run of a bundled clip with `?loops=4`, `?run=` and a window that kept
every frame (`?window=2000`), which ended itself (`done`) and records its
detection path; a tracking run's `trackTimeShare` is complete, and a worker
run's accounting holds; and it ran at the page's defaults —
`targets/pinball.wnft` (no `?targetFile=`), no `?tracker=`, the default scene
keypoint budget and processing box. A field the export does not record is a
gap, never a pass. The page
exports a run with gaps all the same, since an exploratory run is legitimate,
and says so on one line without touching the status row: `Exported; not a
session run: <gaps>`. `scripts/replay-clips.mjs --transfer` reads session runs
only: a tracking run's export that is not one refuses the whole directory.

## The bundled reference clips: `videos/pinball-*.mp4`

A "user-chosen video file" is reproducible only as long as whoever reruns the
benchmark still has the exact same file — which nobody but the original tester
does. The **"bundled clip"** radio loads one of these committed files instead
(fetched by URL, no file picker), so a report from one run can actually be
compared against a report from another: same footage, byte for byte, on
whoever's device opens the page. The dropdown next to the radio picks which
one; the export's `bundledClip` field records which was actually used, for
the same reason `startAtSeconds` does.

- **`pinball-bench.mp4`** — 11.96s, 1280×720, ~940 KB. The printed
  `pinball.jpg` target on a wall, filmed frontally at an angle and a distance
  that changes over the clip, the same real-scene conditions
  `images/pinball-demo.jpg` was shot under for the static demo.
- **`pinball-bench-table.mp4`** — 8.90s, 1080×1920 (portrait), ~2.3 MB. The
  same target lying flat on a table, filmed from a steep oblique angle — a
  much harder shot for a single-scale scene detector (see the webcam demo's
  own "known limitation" section above) than the frontal wall clip, and
  useful for exactly that reason.
- **`pinball-static.mp4`** — 12.17s, 720×1280 (portrait), 30 fps, ~920 KB.
  The printed target on a wall again, but with the camera held **fixed**: the
  framing does not change over the clip, so every frame shows the same scene.
  That makes it the clip for measuring a parameter rather than a scene. Any
  change in a stage's timing between two runs on it comes from the parameter,
  not from what the camera was pointed at. It also fills a scene `detect`
  budget on every frame: at this page's processing size (203×360) FAST finds
  roughly 1,200–1,300 corners per frame, well above any budget below 1,000.
  Committed as delivered: already H.264 (`libx264`), no audio track, no
  rotation tag (the frame is stored portrait, so the rotation pitfall below
  does not apply), and `moov` ahead of `mdat` (the `+faststart` layout). The
  command that produced it was not recorded.
- **`pinball-tilt-cross.mp4`** — 14.00s (13.995633), 720×1280 (portrait), 417
  frames, ~1.2 MB (1,187,889 bytes). The tablet still, the printed target on a
  rigid board tilted by raising its upper edge, with the lower edge resting on
  the table: held nearly frontal, then raised slowly in one direction and held.
  Meant to cross the threshold of #133's guard once. Original frames #32 (1.032978 s)
  to #448 (14.995289 s). SHA-256
  `3a332a308f6fa36d6b72508892f737700fbb55fb4efb651f1e9fefafc695308e`.
- **`pinball-tilt-mid.mp4`** — 21.99s (21.993122), 720×1280 (portrait), 657
  frames, ~1.7 MB (1,699,104 bytes). The same setup: held at a moderate tilt,
  raised slowly, held, lowered slowly, held. Original frames #32 (1.032989 s)
  to #688 (22.993267 s). SHA-256
  `f29c37d71fa074bc8ae4e8c94a89a2f9b6654e458a6d4b144ee5bdf85267e915`.
- **`pinball-tilt-sweep.mp4`** — 28.99s (28.991344), 720×1280 (portrait), 868
  frames, ~2.6 MB (2,552,520 bytes). The same setup: held at a larger tilt,
  raised slowly, held, lowered slowly, held. Original frames #32 (1.033022 s)
  to #899 (29.991044 s). SHA-256
  `90c5af74401577b29f7090f07b9205d7d5e6524baed7f48d44a6dc9ea4eb9dcf`.
- **`pinball-fast.mp4`** — 29.92s (29.923678), 1280×720, 898 frames, ~2.4 MB
  (2,414,954 bytes). The printed target taped to a plain white wall, the tablet
  hand-held and moved fast, with pauses between the moves: the footage for
  [#279](https://github.com/webarkit/webarkit/issues/279), fast moves and the
  locks that start after them. SHA-256
  `af8d3cfe9d6256bab13d3688284033b4591d49e54158427ea1882e9958aa3dbb`.
- **`pinball-distance.mp4`** — 49.52s (49.517978), 1280×720, 1486 frames, ~4.7
  MB (4,718,079 bytes). The printed target taped to a white cabinet door, the
  tablet hand-held, nearly frontal and centred, moved from close to far and back
  twice: the footage for [#289](https://github.com/webarkit/webarkit/issues/289),
  the target's size in the image. SHA-256
  `5fd99a80a1a00c654c1b00ecf7d173141b08361ec75f0efe2692886b5a47e040`.
- **`pinball-edge.mp4`** — 37.85s (37.854900), 1280×720, 1136 frames, ~3.6 MB
  (3,580,166 bytes). The same scene, the target held against the frame's right
  edge at changing size, touching it on some frames: #289's footage for the
  target against the frame's edge. SHA-256
  `515139010d011957f3a306156494518981877962b1814ce60115fd6f6f41aa02`.
- **`pinball-fast-locked.mp4`** — 30.16s (30.157389), 1280×720, 905 frames,
  ~3.4 MB (3,358,202 bytes). The same scene, the tablet moved fast with pauses,
  as in `pinball-fast.mp4`, with the camera's exposure locked: #289's footage
  for fast moves at a steady exposure. SHA-256
  `a8918b3411de9b639c54bb3c629105fff896edae1835f71ec6bf5e02fdc9dd63`.
- **`pinball-hand-far.mp4`** — 16.00s (15.995000), 720×1280, 480 frames, ~1.3
  MB (1,311,540 bytes). The printed target on a wall, the tablet hand-held in
  portrait and moved, the target small in the image: the third clip of the
  tablet session of [#321](https://github.com/webarkit/webarkit/issues/321),
  which decided the `secondTry` option's default. SHA-256
  `ec982701225dcb02d2c33799ae37ba468fec965eaa3d9adbf9cf7b192d46e09a`.

The first two are re-encoded from a phone-captured original with `-an` (audio dropped;
nothing here reads it) and `-crf 28` (visually lossless at this content and
resolution, a large size cut from the source's typical ~15 Mbps phone
bitrate). Beyond that the two commands differ, and the difference matters:

```bash
# pinball-bench.mp4 -- landscape source, explicitly downscaled
ffmpeg -i original.mp4 -vf scale=1280:720 -an -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/pinball-bench.mp4

# pinball-bench-table.mp4 -- portrait phone recording, NO -vf at all
ffmpeg -i original.mp4 -an -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/pinball-bench-table.mp4
```

The table clip's source carries a `rotate: 90` / `displaymatrix: -90°` tag (a
portrait recording stored as a 1920×1080 landscape-coded frame, tagged to
display rotated). ffmpeg auto-applies that correction ONLY when no `-vf` is
given; supplying one — as the wall clip's command does, to downscale it —
replaces ffmpeg's own auto-rotate step instead of adding to it, so the
rotation tag is silently dropped and the output plays back squished into the
wrong aspect ratio. This is not hypothetical: it happened on the first attempt
at this exact file, produced a `pinball-bench-table.mp4` that looked distorted
and never locked onto anything, and cost the original raw recording (kept in
no other copy) to find. Check `ffmpeg -i` for a `rotate`/`displaymatrix` line
before deciding whether a re-encode may use `-vf` at all; if it must (to
resize), bake the rotation in explicitly rather than omitting it, and verify
with an extracted frame before compressing away the only copy.

The wall clip's own processing-box note: 720p and CRF 28 keep it close in size
to `images/pinball-demo.jpg` (877 KB) while still exceeding this page's own
processing box (480×360, fitted with aspect preserved — a 16:9 source like
this one actually lands at 480×270, not 480×360; the export's
`processingResolution` records that real size, not the configured box) by a
comfortable margin — downscaling further would start constraining what a
_higher_ processing resolution could be benchmarked against later. The table
clip is left at its native 1080×1920 rather than downscaled to match, since
after the rotation incident above the priority was verifying orientation over
minimizing size a second time; revisit if its ~2.3 MB becomes a real problem.

The three `pinball-tilt-*` clips were recorded on 2026-11-05 on the Tab_9_WiFi
for [#228](https://github.com/webarkit/webarkit/issues/228)'s repeated Stage 1.
The page's dropdown offers them, after the other three, for M9's campaign
([#243](https://github.com/webarkit/webarkit/issues/243)); `?clip=` takes them
too. `scripts/replay-clips.mjs` reads them only through `--clips tilt`, a form of
its own, whose device schedules still carry an acquisition borrowed from the
static clip (`TILT_BORROWED_ACQUIRE_MS`), not measured, and say so in each
export's `schedule`. The device's own acquisition on them is measured in M9's
pre-flight (milestone 11, item 5), and the script's constants change only then. `ambiguous-rate.mjs` and `jitter-dry-run.mjs`, in
`packages/nft-tracker/scripts/`, sweep this directory when given no clip, so they
do include them. The authority for adding them is item 2 of the
[maintainer's rulings on #228](https://github.com/webarkit/webarkit/issues/228#issuecomment-6671748262),
posted on 2026-11-05. What motivates it is in the
[Stage 1 record](../docs/benchmarks/2026-11-04-228-stage1-probe.md), at
`e55a3da`: "At 10° and above the corpus gives no verdict between IPPE and CF"
(line 29), "a rigid path holding tilts from 10° to 30° with the lock held through
the sweep" (lines 746–747), and "A rigid slow sweep of tilt through 0° to 15° would
express the switch alone. Whether that footage is needed is for the ruling."
(lines 781–782). The tilt each clip spans is not stated here: the repeated
Stage 1 measures it.

Like the table clip's source, their originals are landscape-coded with a -90°
display matrix; here 1280×720, H.264 Baseline, with an AAC track, at about 30 fps,
variable. They are encoded with ffmpeg 9.0.2:

```bash
# pinball-tilt-*.mp4 -- <start> is the pts_time of the first frame kept, read from the original with ffprobe
ffmpeg -ss <start> -to <end> -i original.mp4 -an -map_metadata -1 -fps_mode passthrough -enc_time_base demux -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/<name>.mp4
```

| Clip    | `<start>` | `<end>` |
| ------- | --------- | ------- |
| `cross` | 1.032978  | 15.0    |
| `mid`   | 1.032989  | 23.0    |
| `sweep` | 1.033022  | 30.0    |

- **No `-vf`, and no `setpts`:** the rotation pitfall above is why no filter is
  used. It is caution, not a failure seen on this build: on ffmpeg 9.0.2,
  `-vf null` and `-vf setpts=PTS` gave `cross` the same bytes. The frames are
  stored portrait, 720×1280, with no rotation tag.
- **`-ss` at the first kept frame's `pts_time`:** that frame maps to 0, so the clip
  starts at 0.000000 like the original three, with no filter. The first second is
  dropped for the touch that starts the recording, and `-to` on `cross` and `mid`
  drops the touch that stops it.
- **`-enc_time_base demux`:** keeps the original's timestamps exactly. Without
  it they are snapped to a 1/30 s grid.
- **`-fps_mode passthrough`:** states that no frame is added to reach a constant
  rate, so the command does not rest on a build's default. A duplicated frame is a
  frame with zero motion, which a jitter metric would read as stability. On
  ffmpeg 9.0.2 the default gives `cross` the same bytes; with `-fps_mode cfr`, and
  without `-enc_time_base demux`, it has 420 frames, not 417.
- **`-map_metadata -1`:** states that nothing from the original's metadata is
  carried. On ffmpeg 9.0.2 `cross` has no creation time or Android tag without it
  either; what it changes there is the stream's language and handler tags.

Frame count: 417, 657 and 868 frames, in the original's window and in the output.

Timestamps: 0 frames off the original time, comparing the output's `pts` plus the first kept frame's against the original's, in integer ticks at 1/90000 s.

`pinball-fast.mp4` was recorded on 2026-11-26 on the same Tab_9_WiFi with Open
Camera 1.56.2, 1280×720 at a fixed 30 fps. Its source is not the camera file but
the session's committed copy in
[artoolkit-nft-bench](https://github.com/webarkit/artoolkit-nft-bench):
`data/videos/tab9-2026-11-26/fast.mp4` at the merge commit of its PR #27,
`46bd6d6128f28884c5088bc56e70cb4b9f4d2cfb`, SHA-256
`6120c7a35bb3bf37ab2677f9fb449e3cb4e7cb8abdc47edd6b8e84aaf8141915` (10,299,957
bytes; the camera original, its audio, metadata and CRF 18 re-encode are described
in that folder's `README.md`). The camera original is kept outside every
repository. The page's dropdown offers it after the tilt clips, and `?clip=` takes
it; `scripts/replay-clips.mjs` reads it only through `--clips fast`, whose device
schedules borrow the wall clip's acquisition (`FAST_BORROWED_ACQUIRE_MS`), not
measured. It is encoded with ffmpeg 9.0.2:

```bash
# pinball-fast.mp4 -- from artoolkit-nft-bench's data/videos/tab9-2026-11-26/fast.mp4 at 46bd6d6
ffmpeg -copyts -i fast.mp4 -an -map_metadata -1 -fps_mode passthrough -enc_time_base demux -video_track_timescale 90000 -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/pinball-fast.mp4
```

- **1280×720, not the processing size:** the maintainer's decision, made for #279
  against its text's "the processing size the bench uses". The page scales every
  source into its processing box itself (480×270 for this clip); the wall clip is
  stored at 1280×720 too; and #277 found `segment.py`'s quads at 480×270 wrong on
  late wall frames, so the segmented reference is made at full size
  ([`docs/benchmarks/2026-11-27-279-reference-fast.json`](../docs/benchmarks/2026-11-27-279-reference-fast.json)).
  And on this clip `segment.py` at 480×270 accepts 811 of 898 frames, against 879
  on its source at 1280×720 (the record's check, reported there and not weighed):
  68 frames apart, where the encode criterion allows 17.96, so a file stored at the
  processing size would not keep what the criterion protects. The 480×270 figure
  comes from the bench clip scaled at decode, not from a 480×270 encode, which was
  not made.
  No `-vf`: the source is already 1280×720, yuv420p, with no rotation tag.
- **The timestamps are the source's, exactly:** `-copyts` with
  `-enc_time_base demux` keeps every frame's, the first at 189 ticks of 90 kHz
  (0.002100 s), as the source has it. `-video_track_timescale 90000` is the
  flag artoolkit-nft-bench's `encode_session.sh` gives; on ffmpeg 9.0.2 it changes
  nothing here (the command without it gives the same bytes), and it is kept so
  that the command does not rest on a build's default. The bare command resamples to 1/30 s on a
  1/15360 time base, and `-fps_mode passthrough -enc_time_base demux` alone moves
  the first frame to 0. The clip therefore starts at 0.002100 s, not 0.
- **CRF 28, the highest of 28, 26, 24 and 22 that keeps the measurement**,
  checked with `scripts/verify_encode.py poster fast.mp4 videos/pinball-fast.mp4
--tol-frac 0.02 --psnr-median 38 --psnr-min 34 --ssim-median 0.95` from
  artoolkit-nft-bench at `46bd6d6`, read-only: the same 898 frames and timestamps;
  `segment.py` accepting the same frames within 2% of the clip (4 differ, of a
  17.96 limit); per-frame luma PSNR median 44.67 dB, minimum 42.89 dB, SSIM median
  0.9909. The criteria are the maintainer's, fixed on 2026-11-27 before any
  encode was read. The encode is deterministic: a second run gave the same bytes.

`pinball-distance.mp4`, `pinball-edge.mp4` and `pinball-fast-locked.mp4` were
recorded on 2026-12-09 on the same Tab_9_WiFi, with the same app and settings as
`pinball-fast.mp4`, for [#289](https://github.com/webarkit/webarkit/issues/289).
The exposure was locked with Open Camera's exposure lock in `fast-locked` only,
and automatic in the other two; the shutter time is not known. The backdrop is a
white cabinet with vertical seams between its doors, not a plain wall. Their
sources are the session's committed copies in artoolkit-nft-bench, in
`data/videos/tab9-2026-12-09/` at the merge commit of its PR #28,
`70620176c0839867191b61938341d8deb42a23bf` (the camera originals, their audio,
metadata, CRF 18 re-encodes and the session's limits are described in that
folder's `README.md`; the originals are kept outside every repository):

| Clip                      | Source            | Bytes      | SHA-256                                                            |
| ------------------------- | ----------------- | ---------- | ------------------------------------------------------------------ |
| `pinball-distance.mp4`    | `distance.mp4`    | 11,289,949 | `dba93cff48ffe6af8aeccde10b0d65b9187659ffa68c2c18caa50e3d52c5da6c` |
| `pinball-edge.mp4`        | `edge.mp4`        | 8,455,244  | `00bcf274cb4dd41941fc6c2587fd29d4bf8be8bd6561874ed7ef69a9658f9886` |
| `pinball-fast-locked.mp4` | `fast-locked.mp4` | 13,799,686 | `a94ecff3cd759e662ba7173fb20b19d0414f261f1fb3fb1c3cac378f52be897d` |

The page's dropdown offers them after `pinball-fast.mp4`, the pose demo's
source list too, and `?clip=` takes them; `scripts/replay-clips.mjs` reads each
only through a form of its own, `--clips distance`, `--clips edge` and `--clips
fast-locked`, whose device schedules borrow the wall clip's acquisition
(`SESSION_2026_12_09_BORROWED_ACQUIRE_MS`), not measured. They are encoded with
ffmpeg 9.0.2 by `pinball-fast.mp4`'s command:

```bash
# pinball-<clip>.mp4 -- from artoolkit-nft-bench's data/videos/tab9-2026-12-09/<clip>.mp4 at 7062017
ffmpeg -copyts -i <clip>.mp4 -an -map_metadata -1 -fps_mode passthrough -enc_time_base demux -video_track_timescale 90000 -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/pinball-<clip>.mp4
```

- **1280×720, not the processing size,** for the reasons `pinball-fast.mp4`'s
  entry gives. The segmented references are made at full size, on the sources
  ([`docs/benchmarks/2026-12-09-289-reference-m13-clips.md`](../docs/benchmarks/2026-12-09-289-reference-m13-clips.md)).
  No `-vf`: the sources are 1280×720, yuv420p, with no rotation tag.
- **The timestamps are the sources', exactly:** the first frame at 0 ticks of
  90 kHz in `distance`, 126 (0.001400 s) in `edge` and 774 (0.008600 s) in
  `fast-locked`, as the sources have them.
- **CRF 28, the first tried, for all three**, checked with
  `scripts/verify_encode.py poster <clip>.mp4 videos/pinball-<clip>.mp4
--tol-frac 0.02 --psnr-median 38 --psnr-min 34 --ssim-median 0.95` from
  artoolkit-nft-bench at `7062017`, read-only. The criteria are the maintainer's,
  fixed in #289's brief before any encode was read; CRF 28 passed on each, so 26,
  24 and 22 were not tried. The encodes are deterministic: a second run gave the
  same bytes.

| Clip          | Frames, timestamps | `segment.py` acceptance differs | PSNR median / min (dB) | SSIM median |
| ------------- | ------------------ | ------------------------------- | ---------------------- | ----------- |
| `distance`    | 1486, identical    | 1 frame (#11), limit 29.72      | 43.59 / 37.90          | 0.9938      |
| `edge`        | 1136, identical    | 0 frames, limit 22.72           | 42.80 / 39.65          | 0.9936      |
| `fast-locked` | 905, identical     | 0 frames, limit 18.10           | 41.19 / 38.77          | 0.9903      |

The corners `segment_quad` gives on the encode against those it gives on the
source, on frames both accept, per corner, median / p99, px at 1280×720, beside
the noise floor of 2026-11-26's `static-tripod` (the original's own
frame-to-frame corner movement, from artoolkit-nft-bench's
`data/videos/tab9-2026-11-26/README.md`). Reported by `verify_encode.py`, not a
criterion:

| Clip                         | Frames | TL          | TR          | BR          | BL          |
| ---------------------------- | ------ | ----------- | ----------- | ----------- | ----------- |
| `distance`                   | 1477   | 0.15 / 2.61 | 0.13 / 0.50 | 0.13 / 0.45 | 0.17 / 8.32 |
| `edge`                       | 1123   | 0.14 / 0.48 | 0.09 / 0.34 | 0.10 / 0.31 | 0.17 / 0.64 |
| `fast-locked`                | 905    | 0.16 / 0.53 | 0.14 / 0.53 | 0.13 / 0.47 | 0.16 / 0.52 |
| `static-tripod`, noise floor | 413    | 0.34 / 1.28 | 0.25 / 1.20 | 1.29 / 8.16 | 0.57 / 2.28 |

The medians are below the noise floor's on every corner. `distance`'s TL and BL
p99s, 2.61 and 8.32 px, are its largest; how many frames carry them was not
checked.

`pinball-hand-far.mp4` is seconds 5 to 21 of `hand-far.mp4`, recorded on
2026-12-25 on the same Tab_9_WiFi for M18's second desktop check, focus locked,
exposure automatic
([its record](../docs/benchmarks/2026-12-25-319-m18-second-try.md), "The clips").
The source is kept outside every repository: 61,021,800 bytes, SHA-256
`0d59440de239f0fd37b7eed690c99259e562b30a36f6520e81bfc76a477036f6`, 1,798
frames stored at 1280×720 with a rotation of −90°. The piece was chosen in #321's
brief, before anyone looked at what the option does in it; why this clip and why
16 seconds are in the
[registration](../docs/benchmarks/2026-12-27-321-registration.md). The page's
dropdown offers it after `pinball-fast-locked.mp4`, the pose demo's source list
too, and `?clip=` takes it; `scripts/replay-clips.mjs` reads it only through
`--clips hand-far`, whose device schedules borrow the static clip's acquisition
(`HAND_FAR_BORROWED_ACQUIRE_MS`), not measured. It is encoded with ffmpeg 9.0.2:

```bash
# pinball-hand-far.mp4 -- 5.031689 is the time of the source's first frame at or after second 5
ffmpeg -ss 5.031689 -to 21 -i hand-far.mp4 -an -map_metadata -1 -fps_mode passthrough -enc_time_base demux -video_track_timescale 90000 -c:v libx264 -preset medium -crf 28 -movflags +faststart videos/pinball-hand-far.mp4
```

- **Upright, with no rotation tag:** there is no `-vf`, so ffmpeg applies the
  source's rotation itself and stores 720×1280, as for the table clip.
- **The timestamps are the source's, exactly,** on all 480 frames, moved so that
  the first is at 0.
- **CRF 28, as `pinball-bench-table.mp4`.** Per-frame luma PSNR against the
  source: median 44.11 dB, minimum 40.56 dB; SSIM median 0.9914, minimum 0.9789.
  The pose that SIFT reads on the encode is 0.09 px from the one it reads on the
  source in the median and 1.42 px at most, in the tracker's 203×360 image. The
  encode is deterministic: a second run gave the same bytes.

`pinball-bench.mp4` has an [ADR-0001](../docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md)
action item 6 baseline measured against it, run **on** the reference device
chosen there (a Samsung-class Android tablet), not merely sourced from
footage recorded on it — see [`docs/benchmarks/README.md`](../docs/benchmarks/README.md)
for the numbers, the device, and why that distinction is called out
explicitly. Re-encoding a clip a baseline depends on is a change to that
baseline's premise, not a refresh: a new baseline needs a new measurement,
the same way recompiling `targets/pinball.wnft` needs updating the Rust test
that reads it (see [Targets](#targets-targetspinballwnft) below).

## Targets: `targets/pinball.wnft`

The static demo's "target from" selector chooses between the two ways a target
can reach the page:

- **the image (built here)** — `buildTargetFromImage` at page load, over the
  `<img>` the page just decoded. This is what the demo has always done.
- **`targets/pinball.wnft`** — a target compiled once, offline, from the very
  same `images/pinball.jpg`, committed, and `decode`d here.

Everything after that point is identical for both, because a decoded target _is_
a target. That is the whole claim of the file format, and the selector is the
demo's way of showing it rather than asserting it — `packages/nft-tracker`'s
`test/wnft_roundtrip.test.ts` is the assertion.

**Expect the numbers to differ slightly between the two**, and do not read that
as loss. The file carries the target exactly; the two runs simply do not start
from the same pixels. This page builds its grey image with
`OffscreenCanvas.drawImage`, whose resampling is implementation-defined, and the
compiler used a box filter in Node. Measured on these images: 2067 keypoints and
99 matches built here, 2062 and 91 from the file. Both lock on, and the
recovered pose differs between them by less than it differs between two reloads
of _either_ one — RANSAC draws its minimal sample from `Math.random`, and the
demo passes no `RansacOptions.rng` (webarkit/webarkit#24), so inlier counts and
translations move a little on every run regardless of where the target came
from.

What _does_ separate the two is the **"target prepared in"** row, which the page
times apart from the per-frame **"pipeline"** row precisely so the difference is
visible: building the target here costs the page an order of magnitude more than
loading it does.

Don't read either figure as the cost of the format, in either direction. The
build row is worst on the first load, before the JIT has warmed up, and settles
lower afterwards; the file row is mostly the `fetch()` of the file (110 KB when
measured, before it carried tracking patches; 128 KB now), not the decode.
Measured apart from both effects, the gap is roughly **200×** — 84 ms to build
against 0.40 ms to decode. The [root README](../README.md#-compiled-targets-wnft)
has the table and the conditions.

The file is regenerated with, and only with:

```bash
npm run build
node packages/nft-tracker/bin/compile-target.mjs examples/images/pinball.jpg \
    -o examples/targets/pinball.wnft --physical-size 210x262.5
```

The physical size is the sheet the reference was printed on: 210 mm wide, and a
height that keeps the image's own 4:5 aspect rather than a stationery size that
does not. Leave it out and model-plane units stay level-0 pixels — see
[`compile-target`'s options](../packages/nft-tracker/README.md#compiling-a-target).

`crates/wnft-format`'s `tests/real_target.rs` reads this file too. It is the
first real target both codecs see — every file in `fixtures/nft-target/` is
synthetic — so **recompiling it is a change to that test's expectations**, not a
refresh. Committed on purpose, for the same reason: a `.wnft` that changed
silently would make the demo and the Rust suite disagree about what the
repository means by "the pinball target".

### Candidate targets: `targets/tuning/`

`bench-nft.html?targetFile=tuning/<name>.wnft` loads a target from
`targets/tuning/` in place of `targets/pinball.wnft`. The directory is
git-ignored: what is in it is never committed, and a run on it is never a
session run.

One file there is written by the repository:
**`targets/tuning/unknown-chunk.wnft`**, which the bench page's checks load
(`npm run check:page`, [#120](https://github.com/webarkit/webarkit/issues/120)).
It is `targets/pinball.wnft` with one more chunk, of a type no reader knows
(`XTRA`), so it decodes to the same target, 48 patches, with one warning,
`UNKNOWN_CHUNK_SKIPPED`. That warning is what the checks look for on the worker
path. [`scripts/unknown-chunk-target.mjs`](../scripts/unknown-chunk-target.mjs)
writes it, decodes it with the codec's own reader and refuses anything else,
and checks that `pinball.wnft`'s SHA-256 is unchanged. `npm run check:page`
runs it first; on its own:

```bash
npm run build
node scripts/unknown-chunk-target.mjs
```

## Shared code: `js/pinball-shared.mjs`

Both demos need the same two pieces — `toGray` (any drawable source to the
contract's `GrayImage`) and `project` (apply a homography to a point). Kept
in one module so the two pages can't drift against each other the way the
static demo's own inline copy did before this file existed. The
per-pyramid-level matching strategy that used to live here moved into
[`@webarkit/nft-tracker`](../packages/nft-tracker) — it is tracker logic, not
page logic, and the tracker needs it too. What stayed is what touches the DOM.
The pose demo imports both pieces too.

`js/pose-draw.mjs` is the pose demo's drawing math: the projection
`π(K · (R · (x, y, z) + t))` of a target point, and the outline, box and axes
it draws of a pose, with no DOM, tested in `examples/test/pose-draw.test.mjs`
by the root `npm test`. The bench page does not import it, so it is not
served.

`js/bench-metrics.mjs` is the bench page's other module: every run metric it
reports and the text defining each, its URL parameters, and the helpers its
pyramid probe and the desktop replay share — no DOM, tested in
`examples/test/` by the root `npm test`. `scripts/compare-bench.mjs` and
`scripts/replay-clips.mjs` (a desktop pre-flight that replays the bundled
clips through the tracker; ffmpeg needed) import it too, so a comparison or a
replay means by each name what the page does. Its code lives in the
`js/bench-*.mjs` modules beside it, one per concern (#98), which it re-exports
under the names it has always exported: import from `js/bench-metrics.mjs`.
`js/bench-stall.mjs` is apart: it was never part of `bench-metrics.mjs`, and
the page does not import it, so it is neither re-exported nor served.

## Images

- `images/pinball.jpg` — the target, recovered from this repo's history (it was
  part of the NFT demo removed in `d1543e8`).
- `images/pinball-demo.jpg` — a phone photo of the printed target sitting on a
  desk, at an angle and a different scale than the reference. This is what
  drove the multi-scale detection and per-level matching in `109caaf`: at the
  photo's real-world scale, ORB simply had nothing to match against a
  single-scale reference.
- `images/fusine-frozen-lake.jpg`, `images/bluebells-flower-bed.jpg`,
  `images/stone-bell-tower.jpg` and `images/harbour-lighthouse.jpg` — four
  photographs for M15's and M16's benchmarks, under CC BY 4.0 and not the LGPL.
  No page loads them, and `harbour-lighthouse.jpg` is held out: read
  [`images/README.md`](./images/README.md) before using any of them.

The target should be the flat, frontal reference; the scene image should show it
from a different viewpoint, which is what makes the recovered homography
non-trivial.
