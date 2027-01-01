# `@webarkit/nft-tracker`

Natural-feature tracking for planar image targets, written **above** the
[`CvBackend` contract](../cv-backend-spec) — the backend is injected by the
caller, so this package runs on any implementation of it.

> **Not published to npm. Its version is the repository's release version, like every package's
> ([ADR-0002](../../docs/adr/0002-lockstep-versioning.md)).** Develop against it from the monorepo:
> `npm install` at the root symlinks the workspace packages together.

What exists today is the **target layer** — the in-memory shape of a trained
target, the codec for the `.wnft` files that store one, and
[`compile-target`](#compiling-a-target), which turns an image into such a file
— plus the tracker itself, `NftTracker`, now at **milestone M2**: a
`LOST → DETECT → TRACK` state machine
([ADR-0001](../../docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md),
[#48](https://github.com/webarkit/webarkit/issues/48)). A frame without a lock
runs M1's `detect → describe → match → estimateHomography`, then takes its
pose from `H` here, above the contract, by IPPE (M4's step 3,
[#105](https://github.com/webarkit/webarkit/issues/105); the backend's
`poseFromHomography` is no longer called); a frame with one tracks the target's patches instead,
with `predictHomography`, `buildFramePyramid`, `alignPatch` and
`robustHomography`, and runs none of detect, describe or match. A target
without patches — anything `buildTargetFromImage` builds — keeps M1's
behaviour exactly: detection on every frame. See [The tracker](#the-tracker).

## The `.wnft` codec

[`docs/specs/nft-target-format.md`](../../docs/specs/nft-target-format.md) is
the source of truth; where this README and the specification disagree, the
specification wins. This build implements **format 0.3** and **container
major 1**.

```ts
import { decode, encode } from "@webarkit/nft-tracker";

const result = decode(await (await fetch("pinball.wnft")).arrayBuffer());
if (!result.ok) {
    // result.error is a code from §6.2; result.detail says which field.
    throw new Error(`${result.error}: ${result.detail}`);
}
for (const warning of result.warnings) {
    console.warn(warning.code, warning.detail);
}
const target = result.target; // a TargetDb
```

**Neither entry point throws.** Both return a result, as ADR-0001 point 7
requires: exceptions are reserved for contract violations, never for a bad
file. A `.wnft` may come from a URL an application's user chose, so a hostile
one has to be data, not an incident.

```ts
type DecodeResult =
    | { ok: true; target: TargetDb; warnings: readonly Warning[] }
    | { ok: false; error: ErrorCode; detail: string };

type EncodeResult =
    | { ok: true; bytes: Uint8Array }
    | { ok: false; error: "INVALID_TARGET"; detail: string };
```

`encode` is the **canonical** writer of §7.3: the same target always produces
the same bytes, and it validates the target against every rule a reader
applies _before_ writing anything — so it never emits a file its own reader
would reject, and never coerces a value to make it serialisable. On failure
`detail` names the offending field path, e.g. `descriptorSets[1].params.seed`.

### Buffers and alignment

`decode` accepts a bare `ArrayBuffer` **or any view of one**:

```ts
decode(buffer); // the whole allocation
decode(new Uint8Array(buffer, 3)); // a file embedded at an unaligned offset
```

The view form is not a convenience. Arrays are read as zero-copy views into
the file wherever the alignment permits, and a file that does not start at an
8-aligned address — one embedded in a larger buffer, or in a WASM module —
puts its arrays at addresses JavaScript refuses to view. The codec detects
that and copies the affected arrays instead (§3); without the view form that
path would be unreachable.

### Resource limits

The defaults of §6.4, all overridable per call:

| Limit               | Default   |
| ------------------- | --------- |
| `maxFileBytes`      | 64 MiB    |
| `maxManifestBytes`  | 1 MiB     |
| `maxLevels`         | 32        |
| `maxKeypoints`      | 1 000 000 |
| `maxDescriptorSets` | 16        |
| `maxPatchSize`      | 64        |

```ts
decode(bytes, { limits: { maxKeypoints: 50_000 } });
```

They are checked before anything is allocated in proportion to them — the
file-size limit before a single byte is read, which is why an oversized file
reports `LIMIT_EXCEEDED` rather than `BAD_MAGIC` even when it is not a `.wnft`
at all.

### Two things this does not do

- **It does not choose a descriptor set for a backend.** §6.3's selection
  intersects an application's preference order with a backend's
  `capabilities`, and probes the runtime backend for the descriptor width.
  That belongs to the tracker, which is where the backend is. Hence the codec
  never returns `NO_USABLE_DESCRIPTORS` or warns `PRODUCER_MISMATCH`.
- **It does not implement `WKNF_multiview`.** The format side is settled
  (§5.6), but adoption is blocked on k-nearest matching in the contract
  (§11, Q3), so claiming it would promise a ratio test this package cannot
  perform. A file with that name in `extensionsRequired` is rejected with
  `UNSUPPORTED_EXTENSION` rather than half-read, and one that merely lists it
  in `extensionsUsed` is ignored with `UNKNOWN_EXTENSION_IGNORED`.

## Compiling a target

`bin/compile-target.mjs` is the offline half: an image in, a `.wnft` out. It is
`buildTargetFromImage` with `@webarkit/cv-backend-jsfeatnext`, then
`selectPatches` for the §5.7 tracking patches, then `encode`, run from a command
line instead of from a page.

> **Repo-local dev tooling, not part of the package.** `bin/` names a concrete
> backend and a JPEG decoder, and both are **dev**Dependencies — the package
> itself stays backend-free, as ADR-0001 point 2 requires, and the library's own
> `src/` imports neither. There is no `bin` field in `package.json` and nothing
> here is published; run it from the monorepo.

```bash
npm run build                                  # the script imports dist/
node packages/nft-tracker/bin/compile-target.mjs examples/images/pinball.jpg \
    -o examples/targets/pinball.wnft --physical-size 210x262.5
```

The npm script is equivalent, and takes its paths the same way:

```bash
npm run compile-target -w @webarkit/nft-tracker -- examples/images/pinball.jpg \
    -o examples/targets/pinball.wnft --physical-size 210x262.5
```

Both read relative paths as relative to **where you typed the command**, which
takes a small deliberate effort: npm runs a workspace script with the cwd set to
the package, so without it `-o examples/targets/pinball.wnft` would land in
`packages/nft-tracker/` — quietly, reporting the path you asked for. The script
resolves against npm's `INIT_CWD` instead, and falls back to the cwd when it is
unset, which is exactly the case where the cwd is already the right answer.

| Option              | Default                        | What it decides                                                                                                                                                                                                                                               |
| ------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-o`, `--out`       | _required_                     | where the `.wnft` goes                                                                                                                                                                                                                                        |
| `--levels`          | 8                              | pyramid levels searched on the reference image                                                                                                                                                                                                                |
| `--keypoints`       | `levels * 260`                 | total keypoint budget                                                                                                                                                                                                                                         |
| `--scale-step`      | `2^(1/3)`                      | size ratio between levels; must be `> 1`                                                                                                                                                                                                                      |
| `--physical-size`   | unknown                        | `<W>x<H>` in millimetres, both `> 0` (§5.3). Left out, model-plane units stay level-0 pixels (§3)                                                                                                                                                             |
| `--max-side`        | 640                            | cap on the image's longer side                                                                                                                                                                                                                                |
| `--seed`            | 0                              | RNG seed, recorded in `info.compiler` and enforced during the build                                                                                                                                                                                           |
| `--name`            | the image's base name          | `info.name`                                                                                                                                                                                                                                                   |
| `--patches`         | 48                             | tracking-patch budget; `0` compiles a detection-only target with no `patches` section. 64 until M3's tuning pass: 48 cut the tracking step 21–29% on the reference device without losing lock ([`docs/benchmarks`](../../docs/benchmarks/README.md), round 2) |
| `--patch-size`      | 16                             | patch edge `P`, at least 3                                                                                                                                                                                                                                    |
| `--patch-levels`    | 3                              | how many of the finest pyramid levels patches may come from                                                                                                                                                                                                   |
| `--patch-min-score` | 25                             | minimum Shi–Tomasi score, (grey levels / level-0 px)²                                                                                                                                                                                                         |
| `--patch-spacing`   | `0.75 * sqrt(W * H / patches)` | minimum distance between patch centres, level-0 px (62 on pinball at the default budget)                                                                                                                                                                      |

Three of those deserve a word.

**`--max-side` decides the target's coordinate space.** Keypoints are stored in
level-0 pixels, so a page that draws them over the image it loaded must cap that
image the same way. 640 is the demos' own cap, which is why it is the default.

**`--seed` changes no target _data_ today, and is not decorative.** Keep the two
apart, because the file is not the data:

- **The target data is unaffected.** No stage of the compile draws randomness,
  so the keypoints, the descriptors and the pyramid are the same at any seed.
- **The file still changes**, because the seed is recorded in `info.compiler` as
  provenance. Two compiles differing only in `--seed` therefore produce
  different bytes — same target, different manifest.

What makes the file reviewable as a diff is not that the seed is inert, it is
that everything is: fixed image, fixed options, fixed bytes, no clock
(`info.createdAt` is deliberately never written).

The seed is _enforced_ rather than merely stored: the build runs with
`Math.random` replaced by a seeded generator and the script reports the number
of draws (`0`, so far). A backend that starts drawing therefore stays
reproducible instead of quietly making every recompile a new file — and when
that day comes, the seed will be changing target data too, which is the case
this option exists for.

**Two patch options were tuned; the rest are first choices.** M3's tuning
pass moved `--patches` from 64 to 48 (round 2) and kept `--patch-size` at 16
(round 3); it did not take up `--patch-levels`, `--patch-min-score` or
`--patch-spacing`, and how patches are selected is
[#89](https://github.com/webarkit/webarkit/issues/89)'s question. Each
default's reason, and what it was measured on, is written where it is defined
in `bin/compile-target.mjs`. The score is defined in
[`src/tracking/select_patches.ts`](./src/tracking/select_patches.ts): the
smaller eigenvalue of the mean structure tensor of a window's interior, in
level-0 units so patches from different levels compete fairly. Fewer than four
qualifying patches is an error that names `--patches 0` as the way out, not a
target silently compiled without tracking.

**Selection scores every window, so the compiler caps them.** A combination of
image size, `--patch-levels` and `--patch-size` that would score more than
2^23 windows (about 250 MB and 5 s at worst) is refused before detection runs,
with the numbers and what to change: a smaller `--max-side` or fewer
`--patch-levels`. The default 640-px cap at three levels is about 0.63 M
windows. The bound is the compiler's, not `selectPatches`', because selection
runs offline on an image the developer chose; that changes when targets are
compiled in the browser from arbitrary images (M5), and the function's own
comment records it.

The level images patches are cut from are built by `buildFramePyramid`, the
function the tracker builds the live frame's pyramid with, so a stored patch
and the frame level it is aligned on were filtered alike (format spec §11,
Q11). `info.compiler.patchPyramid` names it. Files compiled before this used a
stand-in box filter and say so there. On pinball the switch replaced the one
level-1 patch with a level-0 window 0.87 px away, so all 64 patches were then
level 0. At the default budget of 48, spaced wider, one level-1 patch is back:
47 from level 0 and one from level 1.

[`examples/targets/pinball.wnft`](../../examples/targets) is one such target,
committed, and the static demo can load it instead of building its own.

## Validating a target

`bin/validate-target.mjs` is the other half of the offline tooling, and it
answers **two** questions rather than one:

- **Is the file valid?** `decode` against the specification — a §6.2 error code
  when it is not, and any §6.2 warnings when it is.
- **Can a backend use it?** §6.3 selection against a real backend's
  `capabilities`. This is the half worth having, because **a valid file can be
  unusable**: `NO_USABLE_DESCRIPTORS` is an outcome of _selection_, not of
  decoding — §8.1 exempts it by name from "one fixture per error code", because
  no file produces it on its own. If a target decodes cleanly and still never
  tracks, this is the first thing to run.

```bash
npm run build                                  # the script imports dist/
node packages/nft-tracker/bin/validate-target.mjs examples/targets/pinball.wnft
```

```
examples/targets/pinball.wnft
  decode      ok, format 0.3
  target      512x640, 8 levels, 2062 keypoints, 48 patches
  physical    210 x 262.5 mm
  set         orb/hamming/bits/256 by jsfeatnext, 2062 rows, 32 B each
  usable      yes on 'jsfeatnext' via orb/hamming/256 (probe: 32 B/descriptor, hamming)
```

The npm script is equivalent and reads relative paths the same way — relative
to where you typed the command, via `INIT_CWD`, for the reason the compile
section gives:

```bash
npm run validate-target -w @webarkit/nft-tracker -- examples/targets/pinball.wnft
```

| Option          | What it does                                                   |
| --------------- | -------------------------------------------------------------- |
| `--decode-only` | check the file against the specification only; load no backend |
| `--json`        | the same verdict, machine-readable                             |
| `-h`, `--help`  | usage                                                          |

**Exit status:** `0` every file valid and usable, `1` any file invalid or
unusable, `2` bad usage. The three are kept apart on purpose — a bad
command line is not a bad target. A backend that cannot be loaded for the
usability pass (not built yet) also exits `2`, with a message saying so and no
usage text: it is no verdict on the file either. `--decode-only` and `--help`
never load it.

Three things in the output are worth knowing:

- **`skipped`** lines are §6.3 working. A candidate that fails the
  descriptor-width probe is skipped and selection moves on to the next; a
  target whose first set is the wrong width and whose second fits is _usable_.
- **`UNKNOWN`** is not `NO`. It means no candidate could be confirmed because a
  probe would not run — a check that did not happen, reported as such rather
  than dressed up as a pass. It still exits non-zero.
- **`PRODUCER_MISMATCH`** is a warning and never changes the exit status. The
  probe checks descriptor _shape_; two backends can agree on shape and still
  compute different bits, and this is the only signal that they might (§6.3,
  ADR-0001's contract gaps).

## The tracker

```ts
import { NftTracker } from "@webarkit/nft-tracker";

const tracker = new NftTracker(cv, target, K); // backend injected, K = intrinsics
const result = tracker.process(frame, timestampMs); // frame: GrayImage
console.log(result.state, result.quality);
if (result.ok) {
    // result.H maps target level-0 pixels into the frame, row-major 3×3.
}
```

`process` does not throw on a frame it cannot use; `result.ok` narrows the
union. Besides `H`, `pose`, `numMatches`, `numInliers`, `sceneKeypoints` and,
when not `ok`, a `reason` (`"too-few-matches"`, `"no-consensus"`,
`"too-few-inliers"` or `"not-facing"` from a detection: `"too-few-inliers"`
when RANSAC accepted a fit on fewer than 5 inliers (`MIN_DETECTION_INLIERS`):
with jsfeatNext a 4-point fit, whose residual on its own points is zero by
construction ([#137](https://github.com/webarkit/webarkit/issues/137));
`"not-facing"` when it accepted one on enough inliers whose `H` does not show
the target facing the camera (`targetSide`: the target seen from behind, the
camera's plane crossing it, or a singular `H`;
[#202](https://github.com/webarkit/webarkit/issues/202)); `"no-detection"`
when `externalDetection` is on and no detection was handed in; `"unconfirmed"` when one was handed in and the tracking step
refused it — see **External detection** below; `"conditioning"` when the
conditioning signal, in its refusing state, refused a detection's homography
— see **The conditioning signal** below), every result carries:

| `state`    | Meaning                                                                                                                                 | `quality`, in `[0, 1]`                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `"DETECT"` | Pose from the detection pipeline (`detect`/`describe`/`match`)                                                                          | `numInliers / numMatches`                                                   |
| `"TRACK"`  | Pose from patch tracking: `numMatches` are the patch correspondences fitted, `numInliers` those the fit kept, `sceneKeypoints` is empty | Sum of the robust fit's weights ÷ patches passed to `alignPatch` this frame |
| `"LOST"`   | No pose (`ok: false`; `reason` says why)                                                                                                | `0`                                                                         |

**The state machine.** A frame without a lock runs detection, and a detection
that succeeds locks the tracker on its homography. A frame with a lock predicts
this frame's homography from the last two, aligns the target's patches where
the prediction puts them, fits a homography to them and judges it. A step that
fails drops the lock and says why in `trackLoss` (`"no-prediction"`,
`"too-few-patches"`, `"fit-failed"`, `"too-many-outliers"`, `"poor-fit"` or, in
the conditioning signal's refusing state only, `"conditioning"`), and
the same frame is detected again; a detection that fails is `LOST`. Before the
lock drops, a refused step whose lock had a previous pose runs once more, from
the last one (**The second try**, below). Every result also carries `tracking`, the
step's patch counts (culled, attempted, observed, lost, unconverged, rejected,
failed) and its fit's outcome (inliers, `rmsError`, `fitIterations`, and `fitConverged`, false when the fit stopped at
its iteration cap), and `timings`, when a `clock`
option is given: the tracker reads no clock of its own, and reports the
tracking step's time and its frame-pyramid share apart from detection. Three
more fields say what became of detection this frame: `needsDetection`,
`detectionUse` (`"none"`, `"internal"`, `"consumed"` or `"ignored"`) and
`detectionLatencyMs` — see **External detection** below; in the default mode,
without a handed-in detection, they read `false`, `"internal"` or `"none"`,
and `null`.

**External detection.** The detection pipeline costs about 79 ms p50 on the
reference device
([`docs/benchmarks/README.md`](../../docs/benchmarks/README.md), "Results
(2026-09-26)"), against a 33 ms frame budget, and in the default mode a frame
without a lock pays it on the thread that called `process`. The pipeline is
exported as two pure functions, so that the application can run it where it
likes — in a worker it owns — and hand the result back:

```ts
// The detection options (see Options below), the same on both sides: the
// worker detects in the tracker's place. Typed, so a misspelt key is an error.
const detectionOptions: DetectTargetOptions = { maxSceneKeypoints: 300 };

// In the worker, once: the same target, its own backend.
const setup = prepareDetection(cv, target, detectionOptions);
// In the worker, per request: a fixed-shape Detection, safe to postMessage.
const detection = detectTarget(cv, setup, frame, timestampMs);

// On the main thread.
const tracker = new NftTracker(cv, target, K, { externalDetection: true, ...detectionOptions });
const result = tracker.process(frame, timestampMs); // no lock, no detection:
// LOST, "no-detection". Ask for one — while none is in flight, which is the
// application's policy to keep: the tracker asks on every lost frame.
if (result.needsDetection && !inFlight) worker.postMessage({ frame, timestampMs });
// ... frames later, when the worker answers:
tracker.process(laterFrame, laterTimestampMs, detection); // consumed
```

A detection handed to `process` is of an earlier frame, so its homography is
not this frame's pose. When the tracker ends the frame without a lock it
**consumes** the detection: it locks on its homography and runs a tracking
step **on this same frame**, which carries the pose forward and checks it —
`"TRACK"` if the step holds, `"LOST"` with `reason: "unconfirmed"` and the
step's `trackLoss` if not (a detection three frames old on a target moving
5–10 px a frame is refused this way, on every frame of the fast return in
`test/tracker_external_detection.test.ts`). A detection-only tracker has no
patches to carry a pose forward, so it returns the detection as `"DETECT"`,
unconfirmed, as it does its own — but that `H` and `pose` are the **detected**
frame's, `detectionLatencyMs` old, not this frame's; a caller in that mode
reads the latency before drawing them. A failed detection is `"LOST"` with
the detection's reason. A detection handed in while the lock
holds through this frame's step is **ignored**, and `detectionUse` says so.
On every row `timestampMs` is this frame's, as `process` was given it;
`detectionLatencyMs` is that minus the detection's own, so 0 for a detection
of this very frame, and negative if the caller stamped the detection later
than the frame — trusted, not checked. A frame that consumed a detection
carries the **detected** frame's `sceneKeypoints`, `detectionLatencyMs` old,
so an overlay can still draw them; on every other `"TRACK"` frame they are
empty. `trackLoss` and `tracking` describe the last tracking step run this
frame: a frame that drops its lock and then confirms a consumed detection runs
two, and `timings.trackMs` sums them. A second try (below) is one more step, in
the same sum, and the two may then describe the step before it.

With `externalDetection: true` the tracker never detects itself: a frame
without a lock and without a handed-in detection is `"LOST"` with
`reason: "no-detection"`, makes no backend call, and says
`needsDetection: true`. Without the option the tracker detects itself on
such a frame, exactly as M2 did, and still consumes a detection handed in.
The tracker keeps no request state and holds no frame: how many detections
are in flight, and of which frames, is the application's policy, and the
worker is the application's (ADR-0001 point 7). Why the confirming step runs
on the consuming frame rather than the next, as the default mode's `"DETECT"`
then `"TRACK"` does: returning the stale homography as a pose would report a
pose for the wrong frame, and delay the check by one more frame of motion, on
a path where most first steps already refuse. The default mode is not changed
to do the same, because that would change its behaviour on frames with no
detection handed in — `test/tracker_external_detection.test.ts` pins that at
one frame of latency the external tracker, with the second try off, reproduces
M2's TRACK frames bit for bit, with M2's detections one frame later.

**Detection-only.** With `detectionOnly: true`, or a target that cannot be
tracked — no patches (format spec §5.7), fewer than `minTrackedPatches`, or
smaller than 3 × 3 — every frame runs detection and nothing is carried between
frames: M1, with the refusals detection gained since: a fit on fewer than 5
inliers ([#137](https://github.com/webarkit/webarkit/issues/137)), and one
whose `H` does not show the target facing the camera
([#202](https://github.com/webarkit/webarkit/issues/202)).
`tracker.detectionOnly` says which mode a tracker is in.
Targets from `buildTargetFromImage` carry no patches; `compile-target` writes
them. Combined with `externalDetection`, a detection-only tracker runs no
detection itself either: every frame needs one, and a handed-in detection is
returned as `"DETECT"`.

**The facing rule** ([#202](https://github.com/webarkit/webarkit/issues/202),
v0.7.0). `targetSide(H, grid)` classifies the side of the target a homography
shows, from `H` alone, on the target's 5 × 5 level-0 grid. Its arithmetic is in
the comment on the function, in [`src/detection.ts`](./src/detection.ts). It
returns a `TargetSide`:

| `TargetSide` | Meaning                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `"facing"`   | The target seen from the front                                                                 |
| `"reversed"` | The target seen from behind, which a visible printed target cannot be                          |
| `"mixed-w"`  | The camera's plane crosses the target: a grid point's `w` is 0 or differs in sign from another |
| `"singular"` | `det H = 0` with every `w` of one sign: the target mapped to a line or a point                 |

`detectTarget` refuses every fit that is not `"facing"`, with the reason
`"not-facing"` and the fit's own `numInliers`. A fit on fewer than 5 inliers is
refused first, with `"too-few-inliers"`.

The grid comes from the `DetectionSetup`, whose `grid` field is required: a
`Float64Array` of the 25 points as `[x0, y0, x1, y1, …]`, `targetGrid` of the
target's level-0 size. `prepareDetection` fills it, so a caller who builds a
`DetectionSetup` by hand must supply it:
`grid: targetGrid(...target.pyramid.levelSizes[0])`. `targetSide`, `TargetSide`,
`targetGrid` and `DetectionSetup` are all exported from the package's index.

**Options.** Every threshold the tracking state judges a frame by is an
option, checked at construction (a value out of its domain throws a
`RangeError` naming it). M3's tuning pass, closed in
[#93](https://github.com/webarkit/webarkit/pull/93), changed none of these
defaults. It tuned two of them and kept both: `alignMaxIterations` at 30
(round 1) and `minTrackedPatches` at 8 (round 4). Round 5, on
`alignEpsilon`, did not run. The rest were outside its scope, as its plan
says ("What this plan does not test"): `minPatchZncc`, the pyramid
(`maxFrameLevels`), the fit's options, `photometric`, and the detection
pipeline with its four options below. Its one adoption, 48 patches, is
`compile-target`'s `--patches` default, not a tracker option
([`docs/benchmarks/README.md`](../../docs/benchmarks/README.md#the-pass-2026-09-29-not-tunable-above-the-contract),
"The pass (2026-09-29): not tunable above the contract"). The fixed guards
against degeneracy are constants, not tuning thresholds: the detection's
`MIN_DETECTION_INLIERS` (5), which refuses a fit whose residual is zero by
construction ([#137](https://github.com/webarkit/webarkit/issues/137)),
the detection's facing rule (`targetSide`), which refuses a fit that does not
show the target facing the camera
([#202](https://github.com/webarkit/webarkit/issues/202)),
`alignPatch`'s floor for a singular patch, and the
numerical singularity tests in `predictHomography` and `robustHomography`
(`SINGULAR_RELATIVE_DET`, `SINGULAR_PIVOT_RATIO`). Each option is
documented, with the measurement behind it, where it is defined in
[`src/tracker.ts`](./src/tracker.ts).

The four detection options are `prepareDetection`'s as well, which the
constructor calls, and are checked there in the same way; they are defined in
[`src/detection.ts`](./src/detection.ts). An `externalDetection` tracker
checks them but never detects with them: only what the worker passes
`prepareDetection` decides its detections. So the worker passes the values
the tracker was given, or its detections are not the ones the tracker would
have made in the default mode.

| Option                                     | Default                 | What it bounds                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detectionOnly`                            | `false`                 | Never track                                                                                                                                                                                               |
| `externalDetection`                        | `false`                 | Never detect: the application hands detections to `process`                                                                                                                                               |
| `sceneLevels`                              | 1                       | Pyramid levels `detect` searches in the frame; an integer ≥ 1                                                                                                                                             |
| `maxSceneKeypoints`                        | 300                     | `detect`'s keypoint budget in the frame; an integer ≥ 1                                                                                                                                                   |
| `ratio`                                    | 0.8                     | `match`'s ratio test; in `(0, 1]`                                                                                                                                                                         |
| `ransacThreshold`                          | 4 px                    | `estimateHomography`'s inlier threshold; finite and > 0                                                                                                                                                   |
| `maxFrameLevels`                           | 4                       | Frame pyramid levels; fewer are built when the patches start on fewer (one on the camera path)                                                                                                            |
| `alignMaxIterations`, `alignEpsilon`       | 30, 0.01 px             | `alignPatch`'s cap and convergence step                                                                                                                                                                   |
| `photometric`                              | `true`                  | Gain and bias estimated per patch                                                                                                                                                                         |
| `tukeyC`, `fitMaxIterations`, `fitEpsilon` | 4 px, 20, 1e-6 px       | `robustHomography`'s cutoff, cap and tolerance                                                                                                                                                            |
| `minTrackedPatches`                        | 8                       | Fewest correspondences, and fewest inliers, a frame may fit; up to 12 correspondences the inlier bound refuses before `maxOutlierShare` would, at 13–14 both refuse at the same count                     |
| `maxOutlierShare`                          | 0.45                    | Share of correspondences the fit may weigh 0: #64's breakdown                                                                                                                                             |
| `maxFitRms`                                | 0.6 px                  | The fit's weighted RMS residual                                                                                                                                                                           |
| `minPatchZncc`                             | 0.6                     | A converged patch's correlation with its window                                                                                                                                                           |
| `conditioning`                             | `{ mode: "off" }`       | The conditioning signal's state: `"off"`, `"report"`, or `"refuse"` with `maxDScale` and `maxDOrth`, both required, numbers ≥ 0, `Infinity` for no bound; a threshold in another state is refused (below) |
| `poseFilter`                               | `{ mode: "off" }`       | One Euro filtering of `pose`: `"off"`, or `"one-euro"` with `rotation`, `translation` (`{ minCutOff, beta }`) and `dCutOff`; an omitted one takes its derived value (below)                               |
| `poseGuard`                                | `{ mode: "off" }`       | The closed form below a tilt threshold: `"off"`, or `"closed-form-below"` with `thresholdDeg` in `[0, 180]`, 10 when omitted; no claim that 10° suits a real camera (below)                               |
| `secondTry`                                | `{ mode: "last-pose" }` | A second try from the last pose when the step of a lock with a previous pose is refused: `"last-pose"`, or `"off"`, which drops the lock at once (below)                                                  |
| `clock`                                    | none                    | `() => ms`, for `timings`                                                                                                                                                                                 |
| `rngFor`                                   | none                    | `({ timestampMs }) => rng`, called once per detection the tracker runs itself: the generator RANSAC draws from, passed on as `RansacOptions.rng`; `undefined` leaves the draw to the backend (below)      |

**Seeding RANSAC.** The one random choice in the pipeline is RANSAC's
minimal-sample draw inside `estimateHomography`. `detectTarget` takes an
optional fifth argument, `rng`, a uniform source in [0, 1), and passes it to
the estimate as the contract's `RansacOptions.rng`
([#24](https://github.com/webarkit/webarkit/issues/24),
[#188](https://github.com/webarkit/webarkit/issues/188)); absent, the
options are what they were before, with no `rng` key. The tracker's `rngFor`
supplies that argument for the detections it runs itself, and returning the
same generator every time seeds a whole run. A detection handed to `process`
was seeded, or not, by whoever ran `detectTarget`. A backend that does not
declare `capabilities.deterministicRansac` ignores the option, as the contract
allows, and the tracker does not check the flag: a caller that relies on the
draws checks it first
([#137](https://github.com/webarkit/webarkit/issues/137), "Usage rule,
2026-10-15").

**The conditioning signal** ([#104](https://github.com/webarkit/webarkit/issues/104),
M4's step 2). Two quantities read on a fit's homography under `K` before the
pose step, with `b1` and `b2` the first two columns of `K⁻¹H`:
`d_scale = ‖b1‖ / ‖b2‖ − 1` and `d_orth = b1·b2 / (‖b1‖ ‖b2‖)`, both 0 for a
plane seen by a pinhole camera. The `conditioning` option has three states.
**Off**, the default: nothing is computed, and the pose path is the one the
measurement campaign's baseline reads, which is why the default is forced
rather than preferred. **Reporting** (`{ mode: "report" }`): every result with
a pose carries `conditioning: { ok: true, dScale, dOrth }`, the two numbers
kept apart and never combined, as M4's milestone requires ("exposed
separately with no combined quantity and no default threshold"); the
derivation of record
([`docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md`](../../docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md),
"Two separate thresholds") says of #90's sweep that the two "differ in which
gross fits they catch" and that which form is registered is not decided
there; nothing is refused. **Refusing**
(`{ mode: "refuse", maxDScale, maxDOrth }`): a fit whose `|d_scale|` or
`|d_orth|` exceeds its threshold, or whose reading cannot be taken, gets no
pose — a detection ends `"LOST"` with `reason: "conditioning"` and the
reading, a tracking step drops its lock with `trackLoss: "conditioning"`, its
reading in `trackLossConditioning`, and the frame is detected again. Both
thresholds are the caller's and both are required, numbers `≥ 0`
(`Infinity` leaves that quantity unbounded): **no default threshold exists
and M4 registers none**, because the same derivation found no single value
that separates right fits from gross wrong fits pooled over the sweep's two
views; a refusing state without them is a `RangeError` at construction, not a
tracker that passes everything, and so is a threshold given in another
state. The
signal's acceptance is `test/pose/conditioning_sweep.test.ts`: on #90's sweep
no right fit of either target is refused and each of the eight gross wrong
fits of M2's 64 patches is, read per view at the view's own floors, with
every figure checked against the derivation's.

**The pose filter** ([#106](https://github.com/webarkit/webarkit/issues/106),
M5). One Euro filtering (Casiez, Roussel and Vogel, CHI 2012) of each
result's `pose`, the rotation in its tangent space: the rotation's step is
`ω = log(R̂ₖ₋₁ᵀ Rₖ)`, filtered as a 3-vector and applied as
`R̂ₖ = R̂ₖ₋₁ · exp(ω̂)`, so the output is always a rotation; the translation
is filtered per component by its own layer. **Off by default**
(`{ mode: "off" }`): `pose` is `poseSelection.pose`, as without the filter.
**On** (`{ mode: "one-euro", rotation, translation, dCutOff }`): `pose` is
filtered, and `poseSelection.pose` stays the selected, unfiltered pose; `H`,
the state and every other field are unchanged, since the filter runs after the
tracker and feeds nothing back.

- **Units.** Cutoffs are in Hz; `timestampMs` is read as **milliseconds**, the
  period being the difference of two frames' timestamps divided by 1000. No
  clock is read, so the output is a function of the frames and their
  timestamps alone. With the filter on, a `timestampMs` that is not finite
  is a `RangeError` from `process`, thrown before the frame is processed: a
  contract violation, not a reset. A cutoff that overflows (extreme finite
  parameters, or a period that overflows) makes the filter follow its input
  on that frame. Two increasing finite timestamps whose period underflows to
  0, about 1e-320 ms apart, are not guarded, and give a `NaN` pose on that
  frame.
- **Parameters.** Each layer takes `{ minCutOff, beta }`, `minCutOff` finite
  and > 0, `beta` finite and ≥ 0 (per rad/s for the rotation, per model
  unit/s for the translation); `dCutOff` is shared. An omitted parameter takes
  the registered derived value, exported as its `DEFAULT_POSE_FILTER_`
  constant: rotation 1 Hz and `beta` 10, translation 1 Hz and `beta` 0.1,
  `dCutOff` 1 Hz. They were derived on #197's probe
  ([its record](../../docs/benchmarks/2026-10-29-106-stage1-pose-filter-probe.md))
  by the rule the
  [registration](../../docs/benchmarks/2026-10-29-106-stage3-registration.md)
  states, with how close each sits to the bound that selected it. A parameter
  given with the filter off is a `RangeError`, as a threshold is for
  `conditioning`, and so is a key the option does not read, in `poseFilter`
  or in its `rotation` or `translation`, named with the key it may have
  meant: `rotation: { minCutoff: 3 }` is refused as not a known key, with
  "did you mean minCutOff?".
- **Usage.**

    ```ts
    // The registered derived values, every parameter omitted.
    const tracker = new NftTracker(cv, target, K, { poseFilter: { mode: "one-euro" } });

    // Or explicit: the cutoffs in Hz, timestampMs in milliseconds.
    const tuned = new NftTracker(cv, target, K, {
        poseFilter: {
            mode: "one-euro",
            rotation: { minCutOff: 1, beta: 10 },
            translation: { minCutOff: 1, beta: 0.1 },
            dCutOff: 1,
        },
    });

    const result = tracker.process(frame, performance.now());
    if (result.ok) {
        result.pose; // filtered
        result.poseSelection.pose; // the selected pose, unfiltered
    }
    ```

- **The reset rule.** The filter resets, and the frame's pose passes through
  unfiltered, on a result that is not `"TRACK"` — a `"DETECT"` frame does not
  seed it, the next `"TRACK"` does — on `pose.good === false`, and on a
  timestamp that does not exceed the previous frame's, whatever that frame
  was. The frame after a reset seeds the filter with its own pose. The state
  lives on the tracker: a new tracker starts unseeded.
- **Known limitations.** `α` is per component of `ω`, as the One Euro library
  applies it per index, so the rotation's filtering is not invariant to the
  frame's orientation; the derivative state is kept in the previous
  estimate's body frame, accepted as a second-order effect at the measured
  speeds. **No rotation lag bound** is registered: no committed sequence has a
  rigid path with rotation, so the bounded-lag criteria cover translation
  only. **No device claim**: no exported value of the bench page is a
  function of the pose, so the filter is measured on synthetic sequences only.
  The filter's step is not in `timings`.

**The pose guard** ([#133](https://github.com/webarkit/webarkit/issues/133),
registered in
[`docs/benchmarks/2026-11-06-228-133-stage3-registration.md`](../../docs/benchmarks/2026-11-06-228-133-stage3-registration.md)).
On the characterisation's table, which renders and estimates with one `K`,
IPPE first reads no worse than the closed form at the grid's 10°; below a
threshold the guard gives the frame the closed form. **Off by default** (`{ mode: "off" }`): nothing is
computed, and no result carries a `poseGuard` key. **On**
(`{ mode: "closed-form-below", thresholdDeg }`, an omitted threshold taking
`DEFAULT_POSE_GUARD_THRESHOLD_DEG`, 10): each frame reads its tilt, the angle
between the plane's normal and the optical axis, from `closedFormPose` on its
own `H` through the tracker's `K`. Below the threshold `pose` is that closed
form, on `"TRACK"` and `"DETECT"` alike; at the threshold and above it `pose`
is the selection, its own fallbacks included. A closed form with `good: false`
has no tilt, and the frame keeps its selection. At 0 no frame is guarded.

- **The scope.** The threshold was derived from a construction that renders
  and estimates with the same `K`, and it moves under a focal-length mismatch:
  in opposite directions on the two readings measured, and no true focal
  length tried leaves it at 10° on either. A tilt read through an assumed `K`
  is not one true tilt. **No claim is made that 10° suits any real camera**,
  which is why it is a parameter. Adopting the guard, and choosing its
  threshold for a calibrated camera, wait for
  [#109](https://github.com/webarkit/webarkit/issues/109).
- **The result.** `poseSelection` is untouched, so IPPE's selection remains on
  every result. With the guard on, an `ok` result carries
  `poseGuard: { tiltDeg, guarded }`, `tiltDeg` being `null` where the closed
  form has no tilt. `fallbackFrames` counts a frame once when it is guarded or
  its selection fell back, and each result's `poseGuard` says when it was the
  guard.
- **With the filter.** The filter reads `pose`, which is then the guarded
  pose; nothing in the filter changes. That the two compose so is checked; no
  figure of the composition has been measured.
- **Refused**, each a `RangeError` at construction: an unknown mode, a key the
  option does not read, by name, with the key it may have meant when one is
  near, a threshold on
  `{ mode: "off" }`, and a threshold that is not finite or lies outside
  `[0, 180]`.
- **Not reachable from the bench page,** which has no option for it, as it has
  none for the filter. The stateless mode has no tracker, and the detection
  worker computes no pose, so neither changes.

**The second try** ([#320](https://github.com/webarkit/webarkit/issues/320)).
A step predicts this frame's homography from the last two. When the target
brakes or turns, the prediction overshoots and the step is refused, although the
target may still be close to where it was last seen. So when a held step, one
whose lock has a previous pose beside the last, is refused, it runs once more on
the same frame, from the last pose and with the same options, before the lock
drops. **On by default** (`{ mode: "last-pose" }`), since
[#321](https://github.com/webarkit/webarkit/issues/321); `{ mode: "off" }` turns
it off.

- **Accepted,** the second try's result is the frame's: `"TRACK"`, `trackLoss`
  `null`, `tracking` its counts, and the lock goes on with its velocity.
- **Refused,** by the step or by `conditioning` after it, the frame goes on as
  with the option off: the lock drops, and a detection follows, or a handed-in one
  is consumed. When the second step itself is refused, `trackLoss` and `tracking`
  are the first step's. When the step accepts and `conditioning` refuses it,
  `trackLoss` is `"conditioning"` and `tracking` is the second try's.
- **It never follows** an accepted step, a lock's first step, the step that
  confirms a handed-in detection, or a refusal by `conditioning`. A second try
  the step accepts is read by `conditioning` like any accepted step.
- **The result.** Every result carries `secondTry`, unless the option is off: `null`
  when none ran, `{ kept: true, loss: null }` when the frame's result is the
  second try's, and `{ kept: false, loss }` when it is not, `loss` being the
  step's reason, or `"conditioning"`, which then is `trackLoss` too, `tracking`
  being the second try's. On a frame that then confirmed a handed-in
  detection, `trackLoss` and `tracking` are the confirming step's, as with the
  option off, and `secondTry` still says why the second try was refused.
- **A tracker that only detects** holds no lock and never tries again. The default
  puts `secondTry: null` on its results and changes nothing else in them.
- **Its time** is one more step's, and is in `trackMs`, `pyramidMs`, `alignMs`
  and `fitMs`, kept or not.
- **At construction** an unknown mode, and a key the option does not read, are
  each refused by name with a `RangeError`.
- **What a tablet showed**
  ([its record](../../docs/benchmarks/2026-12-29-321-m18-tablet-session.md)): over
  three clips, 52% fewer interruptions of the tracking a minute than with the
  option off, from 16% to 91% fewer by clip, counted once both runs of a pair
  tracked: before the first lock the option does nothing. No second try that was
  kept gave a wrong pose, 5 px or more from a SIFT estimate of the frame, on 70
  different frames of the clips: the farthest was 1.40 px from it. On a frame that
  tries twice, the two steps took 23 to 30 ms more than one step, between the
  medians. **The limits:** one target, one tablet, one day, recorded video and not
  the camera; the gain is large on the two clips on which the idea was first seen,
  and small on the third; and a faster device was not measured.
- **The desktop checks before it**
  ([#319](https://github.com/webarkit/webarkit/issues/319),
  [their record](../../docs/benchmarks/2026-12-25-319-m18-second-try.md)), with a
  tablet's pace modelled: 37.5% fewer interruptions a minute at the slower of two
  paces, and almost no gain at the faster, where two readings got slightly worse.
  The first check, on the clips already in the repository, ended with a no by its
  own rule; the second, on new footage, held.
- **To turn it off,** pass `secondTry: { mode: "off" }`:

    ```ts
    const tracker = new NftTracker(cv, target, K, { secondTry: { mode: "off" } });
    ```

    A refused step then drops the lock at once, and no result carries the key:
    the tracker as it was before the option. That is the choice when the time of a
    single frame matters more than keeping the lock: a second try that is refused
    adds its step to the frame, before the detection. One that is kept spares the
    frame that detection, where the tracker detects itself.

The figures from here to the end of **Known limitations** are of the tracker with
the second try off, as they were measured.

**What it survives**, measured on synthetic frames of the camera path (the
pinball target at 0.45 in 270 × 360; `test/tracking/track_frame.test.ts`,
`test/tracker_state_machine.test.ts`): one tracking step recovers the pose,
within 0.5 px RMS at the patch centres, from a prediction up to 4 px, 3.5° of
roll or 5% of scale off on every render measured, and refuses a prediction
further off in translation rather than accept a wrong pose. A sequence holds
through a sudden velocity change of 4 px per frame, with every tracked frame
within 0.1 px; a slow hand-held wander tracks every frame after the first, to
a median of 0.079 px.

**Known limitations.**

- **Detection costs what it costs, wherever it runs.** The pipeline is about
  79 ms p50 on the reference device
  ([`docs/benchmarks/README.md`](../../docs/benchmarks/README.md), "Results
  (2026-09-26)"), and in the default mode a frame without a lock still blocks
  for it. External detection (above) lets the application move that off the
  thread; only the application can, since the package owns no worker
  (ADR-0001 point 7). A worker demo in `examples/` is the follow-up; the
  worker path is exercised here by synchronous tests, and by
  `structuredClone`.
- **A lock starts with no velocity.** The first prediction after a detection
  is the detection itself, so a target moving faster than about 4 px per frame
  is detected again on every frame until it slows.
- **A sudden rotation or change of scale can be tracked wrong for a frame or two.**
  From 4° of roll, or past 8% of scale, between two frames — on a step with
  no velocity to predict it, such as a lock's first, or a second try, which
  starts from the last pose — one step may accept a
  pose 0.55–1.6 px off (4–5° of roll; −4° already, on both views), up to
  9.4 px off (a target shrinking 8–11%) or 3.65 px off (growing 9%, one
  view), returned as `"TRACK"` with a quality of 0.12–0.20 (measured on 5
  renders × 2 views; the tests pin one render, whose worst is 9.19 px, in
  `test/tracking/track_frame.test.ts`). After the scale
  and roll changes measured, the next step came within 0.9 px or refused,
  and the one after within 0.25 px or re-detected. Right fits on as few
  patches also reach a quality of 0.20, so quality flags such a pose without
  separating it. Which rule should is
  [#92](https://github.com/webarkit/webarkit/issues/92)'s question, which M3's
  tuning pass sent onward (round 3) and M4's conditioning signal
  ([#104](https://github.com/webarkit/webarkit/issues/104)) is weighed against
  (`DEFAULT_MAX_FIT_RMS` in `src/tracker.ts` has the measurements).
- **A target leaving the frame** is tracked on the few patches still in view
  until too few are left; those last frames extrapolate, up to 1.2 px RMS off
  over the patch centres and 2.5 px at the target's far end.
- **Detection on a partly visible target can succeed far off.** That is M1's
  pipeline, unchanged: on the leave-and-return sequence, a target half out of
  the frame was detected `ok` 10–300 px RMS off, and once 61,615 px off
  (measured in review, not pinned). On that sequence tracking carried none of
  these poses: the next step refused every lock they seeded
  (`tracker_state_machine.test.ts`). The `"DETECT"` result itself is
  returned.
- **Patch levels** are a lever M3's tuning pass did not try: 47 of
  `examples/targets/pinball.wnft`'s 48 patches are level 0 and one is level 1,
  and on the camera path, where the target is seen at about half level 0's
  scale, every one of them is sharper than the frame it is aligned in, which
  narrows the basin.

### The M2 tracking state

The functions a tracking-state frame is built from are defined in
[`src/tracking/types.ts`](./src/tracking/types.ts) and exported, so that the
three M2 implementation branches of
[#48](https://github.com/webarkit/webarkit/issues/48) worked against one fixed
contract; `NftTracker` puts them together per frame. Each records its own
decisions where it is defined: for
`buildFramePyramid` the filter and the Q11 assumption, for `alignPatch` the
warp, what it estimates, the coarse-to-fine schedule, the convergence test and
the cap; for `robustHomography` the initialisation, the scale of Tukey's
weights, the iteration cap, the convergence test, what counts as singular and
why, and its measured outlier breakdown; and for `predictHomography` what
velocity means for a homography, and the first frames after a lock.

| Export              | What it does                                                                                                                                | Status          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `selectPatches`     | Compile time: the target's pyramid → the §5.7 `patches` table; `compile-target` writes it                                                   | **implemented** |
| `buildFramePyramid` | A grey pyramid of the frame (and of the target, at compile time)                                                                            | **implemented** |
| `alignPatch`        | Aligns one patch in the frame by IC-LK → a `PatchObservation`                                                                               | **implemented** |
| `robustHomography`  | IRLS with Tukey's biweight over the patch correspondences → `H` and per-patch weights. Deterministic: starts from the prediction, no RANSAC | **implemented** |
| `predictHomography` | Constant-velocity prediction of the next frame's `H`: the last frame-to-frame motion, applied once more                                     | **implemented** |
| `levelScale`        | `s_l`, a pyramid level's scale, computed the way the backend computes it                                                                    | **implemented** |

The rules every implementation keeps are stated once, in that file's header:
§3 coordinates, pure and deterministic with no RNG, explicit failures instead
of `NaN`, and a cap on every loop that iterates to convergence. The types
themselves (`FramePyramid`, `PatchObservation`, `TrackingState`, and each
function's options, result and failure union) are exported alongside.

**`buildFramePyramid`** resamples each level from the previous one with a box
of width `r = s_{l−1} / s_l` over a bilinear reconstruction, centred where
decision D2 puts a level's pixels, so linear intensity is reproduced exactly
and no level's content is shifted. At step 2 that is the `[1, 2, 1] / 4`
decimation. The format does not say which filter produced a target's level
images (open question Q11); the tracker assumes a target's patches were cut
from levels this same function built, which `compile-target` does (above).
Even then, a patch is usually read on a shallower frame level than
its own, so the two differ in blur: that shows in the estimated gain and the
residual, hardly in position (a median of 0.016–0.042 px across patch levels
0 to 5; level 0, the sharpest, has the longest tail, 0.28 px at the 95th
percentile). The reasoning is in
[`frame_pyramid.ts`](./src/tracking/frame_pyramid.ts).

**`alignPatch`** places the patch's stored pixels where the prediction puts
them and aligns a translation — plus gain and bias with `photometric` — by
inverse-compositional Lucas–Kanade, starting on the frame level whose pixels
match the patch's and refining on the finest. Rotation, scale and
perspective come from the prediction. Each design choice, and the
measurement behind it, is in [`align_patch.ts`](./src/tracking/align_patch.ts);
the suites `test/tracking/align_patch_*.test.ts` re-measure them. In short,
for 8 × 8 pinball patches whose level matches the frame's scale:

|                                                 | Measured                                                                                                                                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean warps (frontal, rotated 30°, tilted)      | median 0.022 px, worst 0.063 px                                                                                                                                                               |
| Sensor noise σ = 4 / 8 grey levels, plus blur   | median 0.070 / 0.082 px                                                                                                                                                                       |
| Converging from a prediction 3 / 4 / 8 px off   | 97% / 89% / 37% (twice as far for a patch seen at twice its scale)                                                                                                                            |
| Prediction's rotation off by 10° / scale by 10% | 94% / 100% converge                                                                                                                                                                           |
| Gain 0.6–1.3, bias ±40, compensated             | as clean, and 96% converge from 3 px off; uncompensated, errors grow 14× to over 2000× (2.2× for a change pivoting at the patches' mean grey level)                                           |
| A wrong convergence, beyond the basin           | level-3 patches: told by `residual / gain`, at least 6.1 grey levels against at most 3.8 for a right one (on a half-contrast print); level-0 patches, sharper than the frame: the two overlap |

Their cost, in Node on a development machine, is measured by
`scripts/bench-tracking.mjs` (`npm run build` first): at the 270×360
camera-path frame, a four-level `∛2` pyramid takes about 1.8 ms, and a
matched patch about 15 µs at 8 × 8 or 36 µs at `compile-target`'s 16 × 16.
How that translates to the reference device, where M2's 64 such patches and
the pyramid together overran the tracker's ~10 ms, is recorded with its
caveats in [`docs/benchmarks/README.md`](../../docs/benchmarks/README.md),
with the tuning pass that lowered the default to 48. The tracker builds only
the pyramid levels its patches start on, and on the camera path pinball's
start on level 0 — the frame itself, nothing computed; the one level-1 patch
too, being seen below its own scale — so there the patches are the cost:
seen at about half their scale they take more iterations, about 64 µs each at
16 × 16 in Node. An on-device measurement of
a tracking frame is #48's next step.

## Conformance

The suites in `test/target/format/` implement §8.2, §8.3 and §8.4 against the
committed corpus in [`fixtures/nft-target/`](../../fixtures/nft-target). §8.2
item 4, cross-implementation conformance, is a documented skip **here** — this
suite cannot run `cargo` — and is implemented from the other side, in
[`crates/wnft-format`](../../crates/wnft-format)'s `tests/writer.rs` over the
whole corpus and `tests/real_target.rs` over the compiled pinball target.

`test/wnft_roundtrip.test.ts` closes the loop the format exists for: a real
image through `buildTargetFromImage`, `encode`, `decode` and into `NftTracker`,
asserted to return the _same_ numbers as the tracker driven straight from the
in-memory target. A file in between has to be invisible.

```bash
npm run build      # the fixture generator and compile-target import dist/
npm test
npm run fixtures   # regenerate the corpus; it must produce no diff
```

## Licence

LGPL-3.0-or-later, with the linking exception carried in every source file.
