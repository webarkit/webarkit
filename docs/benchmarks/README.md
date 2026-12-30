# Benchmarks

Raw exports from [`examples/bench-nft.html`](../../examples/bench-nft.html), kept
so a number quoted in an ADR or an issue can be traced back to the exact frames
it came from, not just to the summary someone typed by hand.

## 2026-09-19 — ADR-0001 action item 6 baseline

[ADR-0001](../adr/0001-nft-tracker-ts-reference-above-cvbackend.md) action item
6 asks to "pick the reference device; record baseline numbers for the
stateless demo." This is that recording.

**Reference device:** a Samsung-class Android tablet, model `Tab_9_WiFi`
(confirmed via `adb devices -l`; referred to elsewhere in this repo's history
as "tab 9"). The page ran **on the tablet's own Chrome**, reached over USB via
`adb reverse` (no shared Wi-Fi network was available at capture time) —
confirmed by `userAgent`: `Mozilla/5.0 (Linux; Android 10; K) ...
Chrome/153.0.0.0`.

This distinction matters enough to spell out because it went wrong once
already during capture: an earlier pair of exports carried the same
`"Tab 9 Wifi"` device label but were actually run in a desktop Chrome on a
laptop, with the bundled clip merely *sourced from* footage recorded on the
tablet — the label described where the video came from, not what executed
`detect`/`describe`/`match`. Chrome's desktop `userAgent` on the laptop run
(`Windows NT 10.0; Win64; x64`) was the tell, not the label. Those two exports
are kept below as `2026-09-19-laptop-*`, explicitly relabeled, because the gap
between them and the real on-device numbers is itself informative — see
"Why the laptop numbers are kept" below.

**Mode:** `stateless` (not `NftTracker`) — item 6's own wording. M1 of
ADR-0001 claims the two report the same numbers; that claim is the subject of
the parity discussion in [`examples/README.md`](../../examples/README.md)'s
`bench-nft.html` section ("Comparing the two modes on the same footage"),
not this baseline.

**Source:** bundled clip `pinball-bench.mp4` (wall, frontal), `startAtSeconds:
0`, default 120-frame window. The clip looped partway through the window
(`mediaTimeSeconds` drops back near 0 around frame 76 of 120) — expected for
an ~12 s clip filling a 120-frame window on hardware this much slower than
the laptop, and not a data quality issue: each frame is still an independent,
correctly-timed sample.

| stage (p50 / p95 / max, ms) | **on-device tablet** (`Tab_9_WiFi`) | laptop (see below) |
|---|---|---|
| acquire | 18.9 / 28.3 / 29.0 | 7.2 / 9.0 / 14.9 |
| gray | 1.5 / 1.7 / 5.2 | 0.5 / 0.7 / 1.0 |
| detect | 5.3 / 7.6 / 8.4 | 2.2 / 3.1 / 3.6 |
| describe | 10.2 / 10.8 / 17.6 | 2.9 / 3.8 / 7.9 |
| match | 62.7 / 65.1 / 84.8 | 15.7 / 20.6 / 26.2 |
| estimateHomography | 2.1 / 4.0 / 7.4 | 0.6 / 1.1 / 2.1 |
| poseFromHomography | 0.1 / 0.1 / 0.2 | 0 / 0.1 / 0.1 |
| **total** | **101.1 / 113.0 / 135.9** | **29.5 / 36.0 / 46.0** |

Raw file: `2026-09-19-tab9-ondevice-stateless-pinball-bench.json`.

### Reading these numbers against ADR-0001 point 5 and the real-time budget

Point 5's actual trigger thresholds — JS↔WASM boundary overhead over 10% of
frame budget at p95 (> 3.3 ms), or tracker-side compute over 8 ms at p95 —
are **not evaluable from this baseline**: there is no WASM backend yet (the
boundary cost is zero because there is no boundary), and M1 has no tracking
state distinct from detection (that is what M2 adds). This baseline exists so
that once both of those exist, item 7's "measured against the previous one on
the same recorded sequences" has a concrete previous one to measure against.

What IS worth flagging now, and is considerably more serious than a laptop
run suggested: the ADR's own stated real-time budget — 33 ms per frame at
30 fps on mid-range mobile, shared with camera acquisition and rendering (see
"Forces at play") — is exceeded **at p50, not just p95**, by a factor of
roughly 3× on the actual reference device (101.1 ms median against a 33 ms
budget). `match` alone (62.7 ms p50) is nearly twice the entire budget. This
is the current M1 stateless pipeline, before any tracking-state cost from M2
is added on top. Whatever M2's savings turn out to be (no detection at all on
tracking-state frames), closing a 3× gap on `match` and `describe` together
is a materially different problem than the laptop numbers implied, and this
is now the number to measure any of that against — not the 33 ms figure taken
on faith, and not the laptop's 36 ms p95 that looked merely "close."

### On-device, the harder clip: `pinball-bench-table.mp4`

Same device, same session, same `stateless` mode, `startAtSeconds: 0` — the
oblique table clip instead of the frontal wall clip. Not itself an ADR-0001
baseline (item 6 only asks for one), but the first apples-to-apples
comparison of both bundled clips **on the reference device**, which the
laptop-only table-clip run below could not give.

| stage (p50 / p95 / max, ms) | wall (`pinball-bench.mp4`) | **table (`pinball-bench-table.mp4`)** |
|---|---|---|
| acquire | 18.9 / 28.3 / 29.0 | 37.0 / 40.3 / 47.0 |
| gray | 1.5 / 1.7 / 5.2 | 0.9 / 1.0 / 5.4 |
| detect | 5.3 / 7.6 / 8.4 | 4.5 / 7.2 / 23.6 |
| describe | 10.2 / 10.8 / 17.6 | 10.1 / 10.7 / 18.1 |
| match | 62.7 / 65.1 / 84.8 | 64.1 / 69.4 / 89.0 |
| estimateHomography | 2.1 / 4.0 / 7.4 | 1.6 / 3.1 / 3.8 |
| poseFromHomography | 0.1 / 0.1 / 0.2 | 0.1 / 0.2 / 0.4 |
| **total** | **101.1 / 113.0 / 135.9** | **119.3 / 126.3 / 155.4** |

Raw file: `2026-09-19-tab9-ondevice-stateless-pinball-bench-table.json`
(101-frame window, not the usual 120 — the run was stopped before the window
filled; every recorded frame is still a valid, independently-timed sample).

`acquire` roughly doubles (the table clip's native 1080×1920 frame is larger
to draw and read back than the wall clip's 1280×720, before either is
downscaled for processing — the same effect the laptop comparison showed,
just starting from a much higher on-device floor). `match` and `describe`
barely move, which argues those costs are dominated by the fixed
`maxKeypoints`/ratio-test budget rather than by scene content. Net effect:
`total` p50 is **119.3 ms — roughly 3.6× the 33 ms budget**, the worst
number recorded so far. Whether a future scene-detection change (multi-level
live-frame search, the webcam demo's own documented "known limitation")
narrows or widens this gap between the two clips is now checkable against
this table, not just against the wall clip alone.

### What this implies for M2

Two facts fall out of the breakdown above without needing a new measurement:

- `match` alone is 62.7 ms p50 on the wall clip — nearly twice the entire
  33 ms budget by itself, before `describe` (10.2 ms) or `acquire` (18.9 ms)
  are even counted.
- `match` and `describe` barely move between the wall clip and the oblique
  one (62.7→64.1 ms, 10.2→10.1 ms) while `acquire` roughly doubles
  (18.9→37.0 ms) with the native frame size. The matching cost tracks the
  fixed `maxKeypoints`/ratio-test budget, not scene content.

What that implies, stated as what the numbers show rather than as an M2
design decision (that planning belongs to M2 itself, not here):

- This baseline's `total` is the re-acquisition cost — the worst case, for a
  frame with nothing carried over. A tracking-state frame (M2) runs none of
  `detect`/`describe`/`match`, so M2's number will not be "this baseline
  minus a constant"; it is a different, currently-unmeasured pipeline.
- `maxKeypoints` (300, fixed today) is the parameter directly behind the
  largest single cost, which this data says makes it worth tuning rather
  than leaving as a constant.
- `acquire` tracks the source's native frame size, not the processing size
  it is downscaled to — so it is addressed by downscaling *before*
  acquisition (constraining what the camera or decoder delivers), not after
  it the way this benchmark's own `PROC_WIDTH`/`PROC_HEIGHT` box does today.
- *Added 2026-09-24, from the rear-camera runs ("Webcam: `acquire` without a
  video decoder" below):* on the real camera path, `acquire` is **23 ms p50**.
  Once tracking removes `match`, `describe` and `detect` from tracking-state
  frames, 23 ms of the 33 ms budget is already spent acquiring the frame.
  That leaves **about 10 ms** for the tracker itself. It is tighter than the
  roughly 14 ms that this baseline's wall-clip `acquire` (18.9 ms) appeared
  to leave. And it means ADR-0001 point 5's 8 ms p95 threshold for
  tracker-side compute is close to all the room there is.

### A second on-device sample: Oppo A72

Not the ADR-0001 reference device (that stays `Tab_9_WiFi`; picking one is
what item 6 asked for, and this doesn't change it) — a second real phone,
run the same way, to check whether the budget overrun above is specific to
one tablet or a broader pattern. Same clip, same mode, same method: on the
phone's own Chrome, reached over USB via `adb reverse`, confirmed by
`userAgent`: `Mozilla/5.0 (Linux; Android 10; K) ... Chrome/152.0.0.0
Mobile Safari/537.36`. Wall clip (`pinball-bench.mp4`), `stateless`,
`startAtSeconds: 0`, 110-frame window (stopped before the usual 120 filled;
every recorded frame is still valid).

| stage (p50 / p95 / max, ms) | `Tab_9_WiFi` | **Oppo A72** |
|---|---|---|
| acquire | 18.9 / 28.3 / 29.0 | 22.7 / 34.1 / 52.6 |
| gray | 1.5 / 1.7 / 5.2 | 2.1 / 4.0 / 24.4 |
| detect | 5.3 / 7.6 / 8.4 | 7.1 / 13.6 / 40.3 |
| describe | 10.2 / 10.8 / 17.6 | 11.6 / 17.1 / 20.9 |
| match | 62.7 / 65.1 / 84.8 | 71.9 / 80.0 / 102.8 |
| estimateHomography | 2.1 / 4.0 / 7.4 | 2.1 / 6.5 / 45.0 |
| poseFromHomography | 0.1 / 0.1 / 0.2 | 0.1 / 0.2 / 1.5 |
| **total** | **101.1 / 113.0 / 135.9** | **117.4 / 145.2 / 217.2** |

Raw file: `2026-09-19-oppo-a72-ondevice-stateless-pinball-bench.json`.

Two things stand out. First, the Oppo A72 is slower on **every** stage, not
just the expected ones — consistent with weaker hardware (Snapdragon 665, a
budget-tier chip) rather than a fluke in one measurement. `total` p50 is
117.4 ms, roughly **3.6× the 33 ms budget** — the same order as the
oblique-clip result above, but on the *easy* frontal clip this time. Second,
the spread is much wider relative to the median than `Tab_9_WiFi` showed:
`detect` max (40.3 ms) is 5.7× its own p50, and `estimateHomography` max
(45.0 ms) is 21× its own p50 — both far outside what `Tab_9_WiFi` showed
for the same stages (1.6× and 3.5× respectively). A single run can't say
whether that is thermal throttling, background-app interference, or this
device simply being noisier; it is recorded here as an open question, not
an explanation. One thing narrows it slightly: thermal throttling usually
lifts all stages together and progressively, which this doesn't show — the
spread is concentrated in `detect` and `estimateHomography`, not uniform. A
likelier candidate for `estimateHomography`'s 21× tail is RANSAC hitting its
iteration cap on frames with few or poor matches, where long tails are
inherent to the algorithm rather than a device anomaly. Checkable without a
new measurement, by correlating the slow frames against the `numMatches`/
`numInliers` already in the export — recorded here as a hypothesis, not a
finding.

Read together with the tablet's two runs, this is the answer to "is the
budget overrun specific to one device": no — a second, independent
mid-range Android phone exceeds it by a comparable or larger margin, on the
easier of the two clips.

### Why the laptop numbers are kept

`2026-09-19-laptop-stateless-pinball-bench.json` (wall clip) and
`2026-09-19-laptop-stateless-pinball-bench-table.json` (table clip, oblique)
were captured in a desktop Chrome on a laptop, not on `Tab_9_WiFi`. They are
**not** the ADR-0001 reference-device baseline and must not be cited as such.
They are kept because the gap between them and the on-device numbers above —
roughly 3-4× slower per stage on the real device, `match` and `describe`
widening the most — is itself a useful, cheap-to-obtain sanity check: a
future change that looks like an improvement on a desktop run but doesn't
move the on-device number is not the improvement it appears to be. Treat
"laptop" as a fast, convenient smoke-test tier, and `Tab_9_WiFi`, run
on-device, as the only one item 5's thresholds can ever be evaluated against.

## 2026-09-24 — `maxKeypoints` sweep (M2: patch tracking)

A measurement plan, written down **before** any of its runs, so the result
can be read against what was predicted rather than explained after the
fact. The plan below is left as it was written. The runs were made the same
day, and their results are in [Results](#results) at the end of this section.
No numbers in the plan itself are measurements unless they say so.

### The hypothesis

From "What this implies for M2" above: `match` cost tracks the scene
keypoint budget (`maxKeypoints`, 300 today), not scene content. The
mechanism behind it is the backend's `match`, a brute-force k=2 nearest-neighbour
search followed by Lowe's ratio test. `matchPerLevel` runs it once per target
level, so a frame costs about (scene keypoints) × (target descriptors)
Hamming distances, and the target side is fixed for the whole run. If the
hypothesis holds, `match` p50 is close to proportional to the number of scene
keypoints and nearly independent of what the frame shows.

The precise form is that `match` tracks `numSceneKeypoints`, what `detect`
returned. The budget only controls that when it *binds*, i.e. when the frame
has more corners than the budget. `bench-nft.html` now records both (the
run's `maxKeypoints` and each frame's `numSceneKeypoints`), because without
the second one a slow frame on a corner-poor scene cannot be told apart from
a slow frame on a full budget.

**A caveat on the evidence the hypothesis came from.** The wall and table
clips' near-identical `match` (62.7 vs 64.1 ms) was read as "the budget
dominates". A corner count taken since then (below) shows that on the wall
clip a budget of 300 binds on only about half the frames. That run's median
frame had around 280 scene keypoints, not 300. That is still consistent with
the hypothesis, but the comparison could not have separated "tracks the
budget" from "tracks whatever `detect` returned". The sweep below can.

### Pre-flight: where the budget binds, per clip

This is a count, not a timing: `maxKeypoints=100000` (so effectively no cap),
`stateless`, a 400-frame window covering each clip's full loop, headless
desktop Chrome on a Windows desktop PC — **not** on `Tab_9_WiFi`. `detect` is
deterministic on identical pixels, but the tablet's `drawImage` downscale can
differ from the desktop's by a pixel's worth of filtering, so treat these as
approximate. The on-device export's `numSceneKeypoints` is the authority. No
timing from that desktop run is quoted anywhere in this plan.

| clip | processed at | corners found per frame (min / p5 / p50 / max) | frames where 300 binds |
|---|---|---|---|
| `pinball-bench.mp4` (wall, moving) | 480×270 | 134 / 144 / 282 / 951 | 46% |
| `pinball-bench-table.mp4` (table, oblique) | 203×360 | 355 / 371 / 548 / 1217 | 100% |
| `pinball-static.mp4` (wall, fixed camera) | 203×360 | 1210 / 1231 / 1262 / 1313 | 100% |

### The runs

- **Device:** `Tab_9_WiFi`, the ADR-0001 reference device, run **on the
  device's own Chrome** over `adb reverse`, exactly as the 2026-09-19
  baseline was. Check `userAgent` in each export for `Android`: the laptop
  mix-up recorded above is the failure this guards against. Device label
  `Tab_9_WiFi`.
- **Mode:** `stateless` (same as the baseline). **Window:** 120 frames.
  **start at:** 0.
- **Clips:**
  - `pinball-static.mp4` is the primary. The content is identical on every
    frame and the budget binds on every frame at every value below, so the
    budget is the only thing that varies.
  - `pinball-bench-table.mp4` is the content control. It is processed at the
    same 203×360, and the budget also binds on every frame (≥355 corners),
    but the scene is different.
  - Not the wall clip: it does not fill a 300 or 200 budget on about half of
    its frames, and not a 150 budget on about one in ten.
- **Values:** `maxKeypoints` = 300 (default and anchor), 200, 150, 100.
- **Order:** static 300 → 100 → 200 → 150, then table 300 → 100 → 200 → 150,
  then **static 300 again**. Nine runs. The order is shuffled so that thermal
  drift over the session doesn't line up with the budget. The final repeat
  is the check for drift.
- **Between runs:** load the page fresh with the value in the URL
  (`bench-nft.html?maxKeypoints=150`), so every run starts from a cold page
  the way the baseline did. Leave about two minutes idle between runs, with
  the same charging state throughout.
- **Raw files:**
  `YYYY-MM-DD-tab9-ondevice-stateless-<static|table>-mk<N>.json`, and the
  repeat as `...-static-mk300-repeat.json`.

### Validity checks (before reading any timing)

1. `numSceneKeypoints === maxKeypoints` on at least 95% of a run's frames. A
   run that fails this is not evidence either way: the budget did not bind.
2. The repeat static-300 run's `match` p50 is within ±10% of the first
   static-300 run. Otherwise the session drifted (thermal throttling or
   background load) and the sweep is **inconclusive**, not falsified. Rerun
   with longer idle gaps.

### What each run should show if the hypothesis holds

The prediction is proportional, anchored on the one on-device run where 300
is known to have bound on every frame: the table clip's `match` p50 of
64.1 ms, which is ≈ 0.214 ms per scene keypoint. `describe` computes one
descriptor per keypoint, so it should scale the same way, from its 10.1 ms
anchor.

| `maxKeypoints` | `match` p50, predicted (both clips) | `describe` p50, predicted |
|---|---|---|
| 300 | ≈ 64 ms | ≈ 10.1 ms |
| 200 | ≈ 43 ms | ≈ 6.7 ms |
| 150 | ≈ 32 ms | ≈ 5.1 ms |
| 100 | ≈ 21 ms | ≈ 3.4 ms |

In concrete terms, the hypothesis **holds** if both of these do:

- **Proportional:** on each clip, `match` p50 ÷ `maxKeypoints` stays within
  ±15% of its mean across the four values. A straight-line fit through the
  four points then has an intercept of a few ms, not tens of ms.
- **Content-independent:** at the same budget, the static and table clips'
  `match` p50 are within ±10% of each other. This holds even though their
  scenes differ, and even though `detect` does not match between them (the
  static clip has more than twice as many corners to find and sort, so its
  `detect` should cost more; the hypothesis says nothing about `detect`).

`acquire` and `gray` should not move with the budget. `detect` should move
only slightly: FAST and the score sort run over every corner found, whatever
the budget. Only the orientation computed for each *kept* keypoint scales
with the budget.

### What would falsify it

- **A large fixed cost:** `match` p50 at 100 is **≥ 50%** of its value at 300
  on either clip. Proportional scaling predicts 33%. Reaching 50% needs a
  fixed component of at least about a quarter of the 300-keypoint cost, which
  is per-call or per-level overhead that no budget reduces. The budget would
  then be a weaker lever than it looks.
- **A content effect:** at the same binding budget, the static and table
  clips' `match` p50 differ by **more than 20%**. Something other than the
  keypoint count would then be driving the cost. The candidates are the
  ratio-test and per-level merge work, which scale with how many matches
  survive rather than with how many keypoints were searched.
- **Non-monotonic results:** a lower budget costs more than a higher one on
  the same clip, beyond the drift the repeat run shows.

Results between the "holds" and "falsified" thresholds (for example, a 12–20%
difference between clips) are to be reported as inconclusive, not rounded
toward either side.

### Recorded alongside, not part of the test

Lowering the budget is only useful if tracking survives it. For each run,
also note the lock rate (`ok` frames out of all frames) and the `numInliers`
p50. The static clip is expected to lock at every budget and so says little
about this. The table clip is the harder scene and the one where a lower
budget could start costing locks. That trade-off is an M2 design question,
and this sweep only supplies its inputs.

### Results

Run on 2026-09-24 on `Tab_9_WiFi`, in the tablet's own Chrome (`userAgent`:
`Mozilla/5.0 (Linux; Android 10; K) ... Chrome/153.0.0.0`), over USB. The
page was served from a desktop PC and reached through `adb reverse`.

**How the runs were made.** A script started the nine sweep runs through the
DevTools protocol, which the tablet's Chrome exposes over USB on
`localabstract:chrome_devtools_remote`. For each run the script:

- loaded the page fresh with `?maxKeypoints=N`;
- set the controls exactly as "The runs" lists them and pressed Start;
- stopped the run once the 120-frame window was full;
- saved the page's own export unchanged, i.e. the file "Download JSON" would
  have produced.

While a run was going, the script read one text field from the page every
2 s. Between runs the tab sat on an idle page for 120 s. That page held a
screen wake lock, because the tablet's screen turns off after 30 s and
Chrome pauses video when it does.

**One deviation from the plan:** the static-150 run failed twice at page
start-up, before any timed code ran. It was retried at the end of the session
(after the repeat), not in its planned slot.

**The manual runs.** Five runs were started by hand before the sweep:
`...-static-mk300-manual-1.json` to `...-manual-5.json`. They were all made
in one page load (Start/Stop repeated without a reload), with the device label
typed as `Tab9 wifi`. They are the evidence for repeatability, and the check
that starting runs by script doesn't change the numbers:

- The manual runs' `match` p50 is 64.8, 64.1, 63.3, 63.4 and 63.4 ms.
- The script's static-300 runs gave 63.9 ms and 64.3 ms.
- `manual-1` is the only run stopped early (73 frames), and it holds the
  largest single `match` time in the set (171.0 ms).

The server used for the manual runs did not support HTTP range requests, so
the video stalled briefly at every loop. A stall makes a window take longer
to fill, but it adds no frames:
`requestVideoFrameCallback` only fires on a frame actually presented. The
sweep was served with range support.

**Validity checks: all pass.**

- All nine sweep runs report an Android `userAgent`, `stateless` mode, start
  at 0 and 120 frames.
- `numSceneKeypoints === maxKeypoints` on **100%** of frames in every run,
  not just the required 95%.
- The repeat static-300 run's `match` p50 is 64.3 ms against 63.9 ms, a drift
  of **+0.6%**. The limit was ±10%.

| clip | `maxKeypoints` | match p50 (p95) | describe | detect | acquire | total | locked |
|---|---|---|---|---|---|---|---|
| static | 300 | **63.9** (68.6) | 10.1 | 7.2 | 35.9 | 120.2 | 120/120 |
| static | 200 | **43.1** (47.5) | 6.9 | 6.8 | 36.4 | 95.8 | 120/120 |
| static | 150 | **32.3** (37.2) | 5.2 | 6.6 | 36.0 | 82.6 | 120/120 |
| static | 100 | **21.8** (27.2) | 3.6 | 6.4 | 36.2 | 70.4 | 120/120 |
| static | 300 (repeat) | 64.3 (68.5) | 10.1 | 7.2 | 36.2 | 120.7 | 120/120 |
| table | 300 | **63.9** (68.7) | 10.1 | 4.7 | 40.1 | 122.5 | 113/120 |
| table | 200 | **43.0** (47.7) | 6.8 | 4.3 | 40.0 | 97.0 | 108/120 |
| table | 150 | **32.6** (38.1) | 5.2 | 4.0 | 39.9 | 85.3 | 97/120 |
| table | 100 | **21.8** (27.3) | 3.6 | 3.9 | 39.1 | 71.4 | 96/120 |

All timings are p50 in ms unless marked. Raw files:
`2026-09-24-tab9-ondevice-stateless-<static|table>-mk<N>.json`,
`...-static-mk300-repeat.json`, and `...-static-mk300-manual-<1-5>.json`.

**Against the plan's criteria, the hypothesis holds:**

- **Proportional.** `match` p50 ÷ `maxKeypoints` is 0.2130–0.2180 ms on
  both clips. That is within **±1.3%** of its mean, against the ±15%
  threshold. Fitting a straight line through the four points gives
  `match ≈ 0.8 ms + 0.211 ms × N` (static) and `0.9 ms + 0.210 ms × N`
  (table). The fixed part is under 1 ms.
- **Content-independent.** At every value, the static and table clips'
  `match` p50 agree within **0.9%** (threshold ±10%). This holds even though
  their `detect` differs by 2–3 ms: the static clip has more than twice as
  many corners to find.
- **The falsification test.** `match` at 100 is **34.1%** of its value at
  300 on both clips. Proportional scaling predicted 33%; the plan counted
  ≥ 50% as falsifying.
- **The predicted values.** The plan predicted about 64 / 43 / 32 / 21 ms for
  `match` and 10.1 / 6.7 / 5.1 / 3.4 ms for `describe`. Every measured value
  is within about 1 ms of those.
- **Against the 2026-09-19 baseline.** The table clip at 300 gave 63.9 ms
  here and 64.1 ms five days earlier.

**What the numbers show beyond the hypothesis.** These are facts for M2 to
design from, not decisions:

- On this device, `match` costs about **0.21 ms per scene keypoint**. The
  scene doesn't matter, and there is no meaningful fixed cost. The budget is a
  linear dial on the largest stage.
- **Lowering the budget alone does not reach the 33 ms frame budget.** At 100,
  `total` is still 70–71 ms. `acquire` (36–40 ms) does not move with the
  budget, and below about 170 keypoints it is larger than `match`. Past that
  point, the next saving is in acquisition, not matching (see the
  `acquire` bullet under "What this implies for M2").
- **Tracking pays for a lower budget on the hard scene:**
  - The table clip locks on 113 → 108 → 97 → 96 frames out of 120 for
    300 → 200 → 150 → 100. The losses are almost all `too-few-matches`, and
    inliers p50 falls from 34 to 17.
  - The static clip locks on every frame at every value, while its inliers
    fall from 93 to 34.

  Halving `match` time from 300 to 150 costs the oblique scene about one lock
  in seven.

**Limits of this result:** one run per value (the manual runs and the repeat
put run-to-run noise at about ±1–2%), and one device.

### Open question: why does a portrait source cost twice as much to acquire?

> **Tested later the same day:** orientation is **not** the cause. See
> "Separating the portrait `acquire` gap" below. The question as asked here
> is kept unchanged.

This is recorded as a question, not a finding. It matters because `acquire`
is now the largest stage below about 170 keypoints (see Results). The
answer decides the fix: a different acquisition path, or a different
processing box.

**The observation.** `acquire` times `new OffscreenCanvas`, `getContext`,
`drawImage(video)` (the downscale) and `getImageData` (the readback), in
`examples/js/pinball-shared.mjs`'s `toGrayTimed`. On `Tab_9_WiFi` its p50 is:

| clip | native frame | pixels | fps | processing box | `acquire` p50 | `gray` p50 |
|---|---|---|---|---|---|---|
| wall, `pinball-bench.mp4` (2026-09-19) | 1280×720, landscape | 921,600 | 24.9 | 480×270 (129,600 px) | 18.9 | 1.5 |
| static, `pinball-static.mp4` (sweep) | 720×1280, portrait | 921,600 | 30 | 203×360 (73,080 px) | 35.9–36.4 | 0.9 |
| table, `pinball-bench-table.mp4` (sweep) | 1080×1920, portrait | 2,073,600 | 30 | 203×360 (73,080 px) | 39.1–40.1 | 0.9 |

The wall and static clips have the same pixel count, yet the static one costs
about twice as much to acquire. It also produces *fewer* output pixels, so
it should be cheaper to read back, not dearer. Earlier sections explain
`acquire` as tracking native frame size (the table-clip section, and the
`acquire` bullet under "What this implies for M2"). That explains neither
this 2× gap nor the table clip: it has 2.25× the static clip's pixels and
costs only about 10% more.

The stage after the readback behaves as expected. `gray` runs on the output
pixels and scales with the processing box (0.9 ÷ 1.5 ≈ 0.56 ÷ 1), so the gap
is inside `acquire`.

**What differs between the wall and static clips, none of it tested yet:**

- **Orientation:** portrait versus landscape frame layout, through the
  decoder and `drawImage`.
- **Frame rate:** 30 fps versus 24.9 fps. That is more decoding per second
  competing with the main thread, and a different
  `requestVideoFrameCallback` cadence.
- **Downscale ratio:** 0.28 versus 0.375, which may take a different scaling
  path.
- **Session:** the two were measured five days apart. On its own this seems
  an unlikely explanation for 2×, because the table clip measured 37.0 ms on
  2026-09-19 and 39.1–40.1 ms here (a 6–8% drift). It is still a confound.

The manual static-300 runs are left out of this comparison. Their `acquire`
is much noisier (30.8–47.1 ms p50), and they were served without HTTP range
support, which stalled the video at every loop.

**What would separate these.** Each is a single run on `Tab_9_WiFi`, none
of them made yet:

1. The static footage re-encoded as a landscape frame: the same pixels,
   frame rate and content, only the orientation changed.
2. The wall footage re-encoded at 30 fps: the same orientation, only the
   frame rate changed.
3. The wall clip rerun in the same session as (1) and (2), to remove the
   five-day gap.

The first two would be test media, not bundled clips, unless they turn out
to be worth keeping (see AGENTS.md's "Test assets").

## 2026-09-24 — Separating the portrait `acquire` gap

> **Lower priority since the webcam runs** (next section): the footage
> question this section ends on is still open. But it only matters on the
> file path. The camera path decodes no video, and it is the path a tracker
> actually runs on. Don't spend another session on it before the
> camera-path work.

These runs address the open question above: why a portrait source costs about
twice as much to acquire. The plan and its decision rules were written
**before** any of the runs. Results follow at the end of this section.

### What varies, and what is held fixed

There are three candidate causes: orientation, output pixel count (the
processing box), and frame rate. Plus the five-day gap between sessions. The
bundled wall and static clips differ in all of them at once. So these runs
use four **test re-encodes**, made with one identical command so that encoder
settings are not a fifth difference:

```bash
ENC="-an -c:v libx264 -preset medium -crf 28 -movflags +faststart"
ffmpeg -i pinball-static.mp4                  $ENC static-portrait.mp4   # 720x1280, 30 fps
ffmpeg -i pinball-static.mp4 -vf transpose=1  $ENC static-landscape.mp4  # 1280x720, 30 fps
ffmpeg -i pinball-bench.mp4                   $ENC wall-native-fps.mp4   # 1280x720, 24.9 fps
ffmpeg -i pinball-bench.mp4  -vf fps=30       $ENC wall-30fps.mp4        # 1280x720, 30 fps
```

The commands used ffmpeg 9.0.2 and ran from `examples/videos/`. Their
outputs are test media and are **not** committed; the commands above
regenerate them from the committed clips. The static pair are the same
footage transposed: same pixels, frame rate and bitrate class. The wall pair
differ only in frame rate.

`bench-nft.html` now takes the processing box as a run parameter (a
`?procWidth=` / `?procHeight=` control, default 480×360; the export records it
as `processingBox`). That lets orientation and output pixel count vary
independently on the static footage:

| | output ≈ 73,000 px | output ≈ 130,000 px |
|---|---|---|
| **portrait** (`static-portrait`) | box 480×360 → 203×360 | box 480×480 → 270×480 |
| **landscape** (`static-landscape`) | box 360×360 → 360×203 | box 480×360 → 480×270 |

### The runs

Same device and method as the sweep above: `Tab_9_WiFi`, the tablet's own
Chrome, the automated driver, `stateless`, 120 frames, start at 0,
`maxKeypoints` 300. Only `acquire` is under test. The box also changes what
`detect`/`describe` search, so the other stages are not compared across
boxes. Run in this order, with 120 s idle between runs:

1. `pinball-static.mp4` (bundled), default box: the anchor, to reproduce the
   sweep's 35.9–36.4 ms.
2. `pinball-bench.mp4` (bundled), default box: the session control, against
   the 2026-09-19 value of 18.9 ms.
3. `static-portrait`, default box: the re-encode control, against run 1.
4. `static-landscape`, default box (480×360), processed at 480×270.
5. `static-portrait`, box 480×480, processed at 270×480.
6. `static-landscape`, box 360×360, processed at 360×203.
7. `wall-native-fps`, default box.
8. `wall-30fps`, default box.
9. `pinball-static.mp4` (bundled), default box: the drift check, against
   run 1.

### Decision rules (on `acquire` p50)

A factor **explains** the gap if it changes `acquire` by a ratio of **≥ 1.5**
(the gap under question is about 1.9×). It has **no effect** if the ratio is
within **±15%** (0.87–1.15). Anything in between is **inconclusive** and is
reported as such.

Validity comes first:

- Run 9 must be within ±10% of run 1. If not, the session drifted.
- Run 3 must be within ±15% of run 1. If not, re-encoding alone changes
  `acquire`, and runs 4–8 cannot be read against the bundled clips (only
  against each other).

Then each factor:

- **Session:** run 2 vs 18.9 ms. If run 2 is ≥ 1.5× 18.9 ms (about 28 ms or
  more), the five-day gap, not the clip, explains the 2026-09-19 figure. The
  question then changes to "what changed on the device", and the factors
  below say nothing about it.
- **Orientation**, at equal output pixels: run 3 vs run 6 (≈73,000 px) and
  run 5 vs run 4 (≈130,000 px). Portrait ÷ landscape ≥ 1.5 at **both** sizes
  means orientation explains it, which points at the acquisition path, not
  the box.
- **Output pixels (the box)**, at fixed orientation: run 5 vs run 3
  (portrait) and run 4 vs run 6 (landscape). A ratio ≥ 1.5 means the box
  explains it (130,000 ÷ 73,000 ≈ 1.8, so a cost fully proportional to output
  pixels would show about 1.8).
- **Frame rate:** run 8 vs run 7. A ratio ≥ 1.5 means frame rate explains it.

These are not exclusive, and more than one factor may pass. If none does,
the gap is unexplained by these three and stays an open question.

### Results

The runs were made on 2026-09-24 on `Tab_9_WiFi`, all nine by the automated
driver. All report an Android `userAgent` and 120 frames. **One deviation:**
the anchor run (1) failed twice at page start-up, before any timed code ran
(the same stall the sweep saw). It was rerun last, after run 9, so the drift
check compares run 9 with a run made after it rather than before it.

| run | clip | native | box | processed at | `acquire` p50 (p5 / p95) |
|---|---|---|---|---|---|
| 1 | `pinball-static.mp4` | 720×1280 | 480×360 | 203×360 | **35.8** (33.0 / 38.0) |
| 2 | `pinball-bench.mp4` | 1280×720 | 480×360 | 480×270 | **17.9** (16.5 / 24.5) |
| 3 | `static-portrait` | 720×1280 | 480×360 | 203×360 | **36.1** (33.7 / 38.2) |
| 4 | `static-landscape` | 1280×720 | 480×360 | 480×270 | **38.3** (35.2 / 41.2) |
| 5 | `static-portrait` | 720×1280 | 480×480 | 270×480 | **43.3** (41.4 / 45.5) |
| 6 | `static-landscape` | 1280×720 | 360×360 | 360×203 | **31.8** (27.5 / 33.7) |
| 7 | `wall-native-fps` (24.9 fps) | 1280×720 | 480×360 | 480×270 | **18.3** (16.6 / 24.5) |
| 8 | `wall-30fps` | 1280×720 | 480×360 | 480×270 | **25.8** (22.8 / 27.7) |
| 9 | `pinball-static.mp4` | 720×1280 | 480×360 | 203×360 | **36.2** (32.9 / 38.3) |

Raw files: `2026-09-24-tab9-ondevice-acquire-<NN>-<run>.json`.

**Validity checks: both pass.**

- Drift: run 9 ÷ run 1 = **1.011** (limit ±10%).
- Re-encode control: run 3 ÷ run 1 = **1.008** (limit ±15%). So runs 4–8 can
  be read against the bundled clips.

**Each factor, by the decision rules:**

| factor | comparison | ratio | verdict |
|---|---|---|---|
| session | run 2 ÷ 18.9 ms (2026-09-19) | 0.947 | no effect |
| orientation, ≈73,000 px | run 3 ÷ run 6 | 1.135 | no effect |
| orientation, ≈130,000 px | run 5 ÷ run 4 | 1.131 | no effect |
| output pixels, portrait | run 5 ÷ run 3 | 1.199 | inconclusive |
| output pixels, landscape | run 4 ÷ run 6 | 1.204 | inconclusive |
| frame rate | run 8 ÷ run 7 | 1.410 | inconclusive |

**What this answers.**

- **Orientation does not explain the gap.** The question's premise that
  "portrait sources cost twice as much" is wrong. The same footage costs
  about the same portrait or landscape: 13% more when portrait, at both
  output sizes. That is within the no-effect band, though near its edge.
- **The five-day gap does not explain it either.** The wall clip reproduces
  its 2026-09-19 value.
- **The processing box is not proportional.** 1.78× the output pixels costs
  only about 1.20× the `acquire` time, on both orientations. A smaller box
  saves `acquire` time, but much less than proportionally.
- **Frame rate matters, but not enough on its own.** 20% more decoded frames
  per second cost 41% more `acquire` time, which suggests decoding competes
  with the main thread. That is below the 1.5× threshold.

**What is left: the footage.** This part was observed after the fact and was
not in the plan. At an identical format (1280×720, 30 fps, same encoder
command, same box), the static footage (run 4, 38.3 ms) still costs **1.48×**
the wall footage (run 8, 25.8 ms). Together with frame rate, that accounts
for the whole original gap: run 4 ÷ run 7 = 2.09×. So the gap follows the
footage, not its orientation.

The frame structures are alike: each re-encode has one I-frame and mostly
B-frames (static: 265 B / 96 P; wall at 30 fps: 254 B / 103 P). Bitrates are
alike too (≈560 vs ≈690 kb/s, the static one *lower*). Neither explains it.

**This is the question that replaces the one above:** what about the static
footage makes each frame dearer to draw and read back? It is not answered
here.

**It is not pipeline cost.** Runs 4 and 8 differ in `total` p50 as well
(about 128 vs 109 ms), and a longer tick could mean more frames decoded in
the background between two reads. The `maxKeypoints` sweep above already
rules that out. On the static clip, `total` p50 falls 120.2 → 95.8 → 82.6 →
70.4 ms across the four budgets while `acquire` stays at 35.9 / 36.4 /
36.0 / 36.2 ms. The table clip shows the same pattern (122.5 → 71.4 ms
against 40.1 / 40.0 / 39.9 / 39.1 ms). The tick length nearly halves and
`acquire` does not move. So the footage effect does not come through the
pipeline's cost per frame.

That makes it more interesting, not less. The two footages are asked for
frames just as often. What differs is what the decoder does for each frame.

**This is in tension with the frame-rate result.** A higher frame rate and
a longer tick both mean more decoding between two reads. Yet the first
raised `acquire` by 1.41× while the second left it unchanged. The frame-rate
result is the one to target next, because it is the one that moved.

`wall-30fps` was made with `-vf fps=30`, which adds one duplicate for about
every five original frames (298 → 359 frames). So that clip differs from `wall-native-fps` in its frame content as
well as in how often frames arrive. Setting `video.playbackRate` on a
single file would change the decode rate alone, with no re-encode and no
duplicated frames.

**For M2:**

- The fix is not "avoid portrait sources".
- A smaller processing box helps, but less than its pixel count suggests.
- A lower frame rate from the camera or decoder may help (1.41× measured
  here). Until the tension above is resolved, that is a lead, not a
  mechanism. The `acquire` bullet under "What this implies for M2" suggests
  lowering decode resolution on other grounds.

## 2026-09-24 — Webcam: `acquire` without a video decoder

Two runs on the tablet's **rear camera**, the first runs in this directory
whose source is a camera rather than a file. Both are from `Tab_9_WiFi`, in
the same session, seven minutes apart (exported 15:39:50 and 15:47:39 UTC).
They were started by hand on the tablet, not by the automated driver.

**Device label correction.** `...-webcam-1.json` has an empty `deviceLabel`,
because the field had not been filled in yet. `...-webcam-2.json` reads
`Tab9 wifi`. Both are `Tab_9_WiFi`: the `userAgent` is the tablet's
(`Android 10; K ... Chrome/153.0.0.0`), and so is the camera, recorded by
the page as `"camera 0, facing back"`. As with the relabelled laptop exports
above, the raw files are left as exported and the correction lives here.

**What makes these different from every run so far:** no video decoder is
involved. The camera opened the stream at **360×480**, which was downscaled
into the 480×360 processing box to **270×360**. It ran at 30 fps
(`frameRate` in the export's new `camera` field, and `facingMode`
`environment` confirms the rear camera). The runs used `maxKeypoints` 300,
`stateless` mode and 120 frames.

| stage (p50, ms) | webcam 1 | webcam 2 |
|---|---|---|
| acquire | **23.0** (p95 28.0) | **23.0** (p95 28.3) |
| gray | 1.2 | 1.2 |
| detect | 7.1 | 7.6 |
| describe | 10.3 | 10.3 |
| match | 64.0 | 64.0 |
| estimateHomography | 1.8 | 2.0 |
| **total** | **109.0** | **109.7** |

Both runs locked on 120/120 frames, with `numSceneKeypoints` at 300 on every
frame. `acquire` shows no warm-up drift: its p50 over the first and last 30
frames is 23.1 vs 23.0 ms (run 1) and 23.0 vs 23.0 ms (run 2). `match` and
`describe` land on the sweep's 300-keypoint values (63.9 and 10.1 ms), as
the sweep's result predicts for any scene that fills the budget.

Raw files: `2026-09-24-tab9-ondevice-stateless-webcam-1.json` and `-2.json`.

**What they answer:**

- **Roughly 13 ms of the static clip's `acquire` was the file path.** The
  static clip measured 35.8 ms; the camera measures 23.0 ms. The file path
  means decoding, plus drawing from a larger source frame (921,600 against
  172,800 pixels). The acquire-gap runs make the source size the weaker of
  the two: at an identical 1280×720 format, the two footages still differed
  by 2×.
- **The remaining 23 ms is real.** It is paid on a source that is already
  small, with no decoder in the path, and while *writing more* output pixels
  than the static clip (97,200 against 73,080). That points at the
  `getImageData` readback rather than the `drawImage` downscale. **This has
  not been tested**; it is where to look first.
- **The footage question from the acquire-gap runs stays open, but is now
  low value.** The camera path does not decode video at all, so whatever
  makes one file's frames dearer to decode than another's does not reach a
  tracker running on a camera. Don't spend another session on it before the
  camera-path work.

**Their limit.** Unlike the bundled clips, these runs cannot be reproduced.
Framing, exposure and focus differ from one session to the next, and the
scene is whatever was in front of the camera. They estimate the real cost of
acquisition on this device, and they must **not** be used to compare
tracker versions. That comparison belongs on the bundled clips.

**Their consequence for M2**, also recorded under "What this implies for
M2" above:

- Once tracking removes `match`, `describe` and `detect` from tracking-state
  frames, 23 ms of the 33 ms budget is already spent on acquisition.
- That leaves about **10 ms** for the tracker itself, tighter than the
  roughly 14 ms the 2026-09-19 wall-clip `acquire` (18.9 ms) appeared to
  leave.
- ADR-0001 point 5's **8 ms p95** threshold for tracker-side compute is
  therefore close to all the room there is.

## 2026-09-24 — M2: frame pyramid and patch alignment, off-device

> Not an on-device measurement. These numbers come from Node on the
> development container, and are translated to the reference device by a
> proxy stated below. They exist because ADR-0001 point 3 names the frame
> pyramid as the first step to move into the backend if tracker-side cost is
> too high, and that decision needs a number before `bench-nft.html` has a
> tracking mode to measure it where it counts (#48, "Evaluation").

**Method.** `packages/nft-tracker/scripts/bench-tracking.mjs` (run after
`npm run build`), three runs: Node v22.22.2, linux/x64, "Intel Xeon
Processor @ 2.80GHz" in a VM; p50 over 300 runs after 50 warm-up runs, on
deterministic synthetic frames. `.nvmrc` pins Node v24.18.0, which this
container does not have; the allocation cost described below is V8's, so it
may differ on the pinned version. The implementation is the one on branch
`feat/nft-tracker-align-patch`: `buildFramePyramid`'s box-over-triangle
filter at step `∛2`, and `alignPatch` with `P = 8` and `P = 16`
(`compile-target`'s default), `epsilon` 0.01 px, from predictions 1.8 px off.

**The proxy to the device.** The script also times the RGBA → grey loop
that `bench-nft` records as `gray`, on the camera path's 270×360 frame. On
the reference device that stage measured **1.2 ms** p50 (the rear-camera
runs above); here it measured 0.29–0.39 ms over six runs the same day (the
table's three and three earlier ones), so device ≈ here × 3.1–4.1 (the
ratio moved between runs by that much). Both are plain
loops over typed arrays, but that is all they share: the device column is
an estimate, not a measurement. One known way it misleads: in this Node
build, allocating a typed array over 64 bytes costs about 2 µs, which
dominated `alignPatch` until its allocations were consolidated
(bit-identically); the grey loop allocates once and cannot see that cost.

| 270×360, step `∛2` | here p50 (3 runs) | device estimate |
|---|---|---|
| `buildFramePyramid`, 2 levels (1 computed) | 0.87–0.90 ms | 2.7–3.7 ms |
| 3 levels | 1.44–1.46 ms | 4.5–6.0 ms |
| 4 levels | 1.80–1.83 ms | 5.6–7.5 ms |
| 5 levels | 2.05–2.07 ms | 6.4–8.5 ms |
| 6 levels | 2.20–2.23 ms | 6.8–9.1 ms |
| `alignPatch`, `P = 8`, matched (≈ 4 iterations) | 13.7–16.3 µs | 42–67 µs |
| … with gain and bias (≈ 5 iterations) | 15.4–15.5 µs | 48–64 µs |
| … seen at twice its scale | 122–126 µs | 378–518 µs |
| `alignPatch`, `P = 16`, matched (≈ 3 iterations) | 35.3–36.0 µs | 109–148 µs |
| … with gain and bias (≈ 4 iterations) | 42.8–43.4 µs | 133–178 µs |
| … seen at twice its scale | 403–410 µs | 1.25–1.68 ms |

Other frame sizes, three runs: a four-level pyramid of 480×270 took
2.36–2.37 ms here, of 640×480 5.53–5.57 ms.

**Against the ~10 ms the camera path leaves for the tracker** ("What this
implies for M2" above):

- A four-level `∛2` frame pyramid alone is estimated at **5.6–7.5 ms** on
  the reference device: most of the budget, before a single patch is
  aligned. Each level costs about 60% of the one before it (it has 63% of
  the pixels), so the first computed level is half of a four-level
  pyramid's cost: building only the levels a tracker's patches use is worth
  doing, but even one level is about 3 ms.
- `compile-target`'s default, **64 patches of 16 × 16**, matched to the
  frame's scale: 2.3 ms here, estimated at **7.0–9.4 ms** on the device,
  and 8.5–11.4 ms with gain and bias. A patch costs about 2.5 times more at
  `P = 16` than at `P = 8`: four times the pixels, fewer iterations.
  Magnified patches cost 8 to 11 times more each (their footprints read 49
  frame samples per patch pixel at `σ = 2`), so a tracker should align few
  of them.
- Together that is 13–17 ms (14–19 with gain and bias): over the ~10 ms,
  and over the 8 ms p95 threshold of ADR-0001 point 5, before the robust
  homography, the pose, or any other step. At these defaults the patches
  cost as much as the pyramid.

**What this does and does not settle.** It supports trying point 3's first
move — the frame pyramid as an optional backend method — but does not by
itself trigger it: the thresholds are defined on the reference device, and
an on-device run of the tracking state replaces this estimate. It also
shows that moving the pyramid would not be enough on its own at
`compile-target`'s defaults: the patch budget (how many, how large, and at
which scale they are matched) is the other half. The TypeScript
implementation has had one pass of optimisation (unrolled four-tap passes,
3.08 → 1.87 ms here for four levels, bit-identical); integer arithmetic is
the obvious next pass if the pyramid stays in TypeScript.

## 2026-09-25 — M2: the tracking state on the reference device

A measurement plan, written down **before** any of its runs, as the
`maxKeypoints` sweep's was. The runs are made by hand after the page's
tracking mode is merged; their results go in a Results section at the end of
this one, and the plan itself stays as written.

This is #48's first "Evaluation" item. `bench-nft.html` now has a
**tracking** mode, beside **stateless** and **detection-only**, and reports
the figure ADR-0001 point 5 decides on — tracker-side TypeScript compute in
the tracking state — as a number of its own.

### What a run reports

- **The target.** Tracking needs patches, so every run in this plan uses
  `examples/targets/pinball.wnft` (64 patches of 16 × 16, all from level 0),
  loaded from the file — the stateless runs too, so the comparison is between
  modes, not between targets. The export records it, with the file's SHA-256.
- **Per frame:** the `state`; the tracker's `trackerTimings` (`trackMs`,
  `pyramidMs`, `alignMs`, `fitMs`, as `src/tracker.ts` defines them); its
  `tracking` counts (`fitIterations`, `fitConverged`, `inliers`, `observed`,
  `culled`, …); its `quality`; and the target's four `corners`, reprojected
  into the frame.
- **Per run** (`runSummary`, and the page's "Run summary" panel): TRACK
  share; re-acquisitions; a lock's first steps and how many were confirmed, a
  held lock's steps and how many were lost; **`trackStepMs`** — `trackMs` on
  TRACK frames, point 5's figure; `pyramidMs`, frame levels, capped fits; and
  the corners' `jitterPx` and `spreadPx`.

Each is defined once, in `examples/js/bench-metrics.mjs`; every export carries
the definitions and their `metricsVersion`. `scripts/compare-bench.mjs` puts
two exports of one clip side by side, on the media times both posed — the one
table the tracked and stateless numbers are compared in.

**Two numbers for "jitter", and why.** Taken literally — the corners'
standard deviation over the run, `spreadPx` — jitter on `pinball-static.mp4`
mostly measures the clip: its framing drifts, the target's top corners moving
about 3.7 px over the 12 s and about 3 px back at each loop, and detection and
tracking agree on the drift. So the number tested here is `jitterPx`: the
corners' standard deviation about their own straight-line motion within each
one-second window of media time, pooled with n − 2 degrees of freedom per
window. It equals the SD for a target still in the image, does not count
motion that is straight over a second, and does not depend on how many frames
a run processed per second — which matters, because a tracker's error is
correlated from frame to frame, and a frame-to-frame measure would have
flattered a faster run (or a smoothing filter) by that alone. `spreadPx` is
reported beside it, untested.

### Pre-flight: a desktop replay

Not an on-device measurement. `node scripts/replay-clips.mjs` runs each
bundled clip's frames — decoded and scaled by ffmpeg to the page's processing
size, not by the browser — through `NftTracker` with `pinball.wnft`, two
loops, on the desktop PC this plan was written on (Intel i7-9700, Node 24,
Windows). Besides "every frame", **device schedules** model a device that
processes only the frames it is free for: after a frame at media time *t*,
the next is the first at or after *t* + busy, where busy is the clip's own
acquire + gray p50 on `Tab_9_WiFi` (above), plus 83.2 ms on a frame that
detected (the rear-camera runs' detect, describe, match and
estimateHomography), plus a tracking step of 15 or 25 ms on a frame that ran
one. The model leaves out the page's own work per frame (the overlay and the
stats panel, after `total`), the video callback's latency and JIT warm-up, so
it brackets the device rather than predicting it to the frame.

Every number in this section comes from three runs of that script, committed
as printed in [`2026-09-25-desktop-replay.md`](./2026-09-25-desktop-replay.md).
The runs differ by RANSAC's draws in the detections and by this machine's
timing noise, so the table gives ranges over the three.

| clip, processed at | tracking, schedule | TRACK share | first steps confirmed | held-lock steps lost (+ at loop wraps) | `trackStepMs` p50 / p95, desktop | capped fits |
|---|---|---|---|---|---|---|
| static, 203×360 | every frame | 99.9% | 1 / 1 | 0 / 724 (+0) | 4.0–4.4 / 5.6–6.7 | 0 |
| | device, 15 or 25 ms | 99.7% | 1 / 1 | 0 / 361 (+0) | 3.8–4.2 / 5.6–6.6 | 0 |
| wall, 480×270 | every frame | 69.1–69.5% | 4–5 / 132–133 | 2–3 / 411–413 (+1) | 6.3–6.8 / 8.6–10.2 | 0 |
| | device, 15 ms | 81.7–83.5% | 4–5 / 58–63 | 2–3 / 355–373 (+1) | 6.3–6.6 / 8.6–9.2 | 0–1 |
| | device, 25 ms | 57.7–61.8% | 12–18 / 68–76 | 10–18 / 124–136 (+0–1) | 7.1–7.5 / 9.4–10.5 | 3–4 of 133–144 |
| table, 203×360 | every frame | 78.7–81.3% | 2–3 / 87–104 | 0–1 / 419–433 (+1) | 5.0–5.3 / 7.1–7.8 | 0–1 |
| | device, 15 or 25 ms | 79.6–84.3% | 5–7 / 31–39 | 3–5 / 163–182 (+1) | 5.6–6.4 / 7.8–9.5 | 0–2 |

Also from the replay:

- **Frame levels:** 1 on every TRACK frame of every clip and schedule;
  alignment is 97–99% of `trackStepMs`.
- **The static clip holds its lock through its loops:** no re-acquisition,
  and no lock lost, at the wrap, on any schedule.
- **On the moving clips, a lock is almost never lost once held; it is a
  detection the first step cannot confirm.** Nearly every lock loss is a
  lock's first step, with 0–1 patches observed and 19–29 of the 64 culled at
  p50: a detection of a target partly out of view, or of the wrong place,
  which the step refuses rather than tracks. Held locks lose at most 1% of
  their steps on the wall clip while the schedule keeps up with it (every
  frame, 15 ms) and 0–3% on the table clip; on the wall clip's 25 ms
  schedule, where each processed step spans two frames, 7–15%. Each moving
  clip also loses a held lock at its loop wrap, where the clip itself jumps;
  those are counted apart (`lostAtLoopWrap`).
- **Jitter, static clip, aligned on common frames:** every frame, `jitterPx`
  0.131 tracked against 0.44–0.50 detection-only (÷ 3.4–3.8); device
  schedules, 0.153–0.158 against 0.42–0.54 (÷ 2.7–3.5). `spreadPx` 0.89–0.90
  against 1.02–1.08. Every detection on the static clip was right in all
  three runs; on the table clip they were not (a `spreadPx` in the thousands
  of px, from detections far off), which is why jitter is read on the static
  clip only.
- **Quality:** the lowest TRACK quality per run was 0.34–0.37 on the static
  clip, 0.11–0.14 on the wall clip and 0.15–0.29 on the table clip; TRACK
  frames at 0.20 or below: 0, 4–9 and 0–3.
- **Fits:** at most 4 of 133 reached the iteration cap (3.0%, the wall clip's
  25 ms schedule); iterations were 3 at p50 on the static and table clips and
  4 on the wall clip.

### The runs

**Every run:** `maxKeypoints` 300, processing box 480×360, window 300 frames
(at least one loop of every clip in every mode), start at 0, target
`targets/pinball.wnft`. Load the page fresh for each run with its parameters
in the URL, press Start, and let it run **at least 50 frames past the window
filling** (the window shows `300 / 300`; wait a further ~5 s) before Stop and
Download, so the window holds no cold-JIT frames. About two minutes idle
between runs, the same charging state throughout.

**`Tab_9_WiFi`** (the reference device; its own Chrome over `adb reverse`;
device label `Tab_9_WiFi`), in this order:

| # | source | mode | URL parameters |
|---|---|---|---|
| 1 | static | tracking | `?mode=tracking&window=300&clip=pinball-static.mp4` |
| 2 | static | stateless | `?mode=stateless&target=wnft&window=300&clip=pinball-static.mp4` |
| 3 | wall | tracking | `?mode=tracking&window=300&clip=pinball-bench.mp4` |
| 4 | wall | stateless | `?mode=stateless&target=wnft&window=300&clip=pinball-bench.mp4` |
| 5 | table | tracking | `?mode=tracking&window=300&clip=pinball-bench-table.mp4` |
| 6 | table | stateless | `?mode=stateless&target=wnft&window=300&clip=pinball-bench-table.mp4` |
| 7 | static | tracking (repeat of 1) | as 1 |
| 8 | wall | tracking (repeat of 3) | as 3 |
| 9 | table | tracking (repeat of 5) | as 5 |
| 10 | rear camera | tracking | `?mode=tracking&window=300&camera=rear` — the printed target in view, hand-held |
| 11 | — | pyramid probe | no parameters; press "Time frame pyramid" |

**Oppo A72** (a second sample, not the reference device: point 5 is not
evaluated on it), by hand: runs 1–6 and 11.

**File names:** `YYYY-MM-DD-<tab9|oppo-a72>-ondevice-<tracking|stateless>-<static|wall|table>.json`,
`…-repeat.json` for 7–9, `…-tracking-camera.json` for 10,
`…-pyramid-probe.json` for 11. An export of 300 frames is about 0.45 MB;
whether every Oppo export is committed, or its summary, is decided with the
results. The stateless reference for the camera path stays the 2026-09-24
rear-camera runs (109.0 and 109.7 ms `total` p50, `acquire` 23.0 ms).

After the runs, the denominator of the proxy check (prediction 1) is taken on
the desktop from each tracking export:
`node scripts/replay-clips.mjs --sequence <export.json>` replays exactly the
frames it processed.

### Validity checks (before reading any number)

1. `userAgent` contains `Android`; the device label is as planned.
2. Each export's `mode` is the planned one; its `target.file` is
   `targets/pinball.wnft`, and `target.sha256` is the same in every export.
3. Tracking runs: `tracker.detectionOnly === false`.
4. 300 frames; `ticks − 300 ≥ 50` (no cold-JIT frame in the window). File
   runs: `runSummary.loopWraps ≥ 1` (the window saw the whole clip).
5. Repeats (7–9 against 1, 3, 5): `trackStepMs` p50 within ±10%, TRACK share
   within ±10 points — else the session drifted and that result is
   **inconclusive**, not falsified. (On the wall clip, TRACK share can also
   cross the regime boundary of prediction 4 between two runs; that is read as
   inconclusive too.)
6. `clockResolutionMs` recorded (0.1 ms expected): a timing under it reads 0
   or 0.1.
7. Static-clip runs (1, 2, 7): `spreadPx` ≤ 2 px (replay 0.89–1.08). Above
   that, some pose in the window is wrong, and prediction 3 is not read until
   it is found: `jitterPx` pools every posed frame.

### What each should show, and what would falsify it

Results between "holds" and "falsified" are reported as **inconclusive**, not
rounded toward either side.

**1. Tracker-side compute against 8 ms, and against the ~10 ms the camera
path leaves after `acquire`.** Replay `trackStepMs` p50, desktop, over its
schedules and runs: static 3.8–4.4 ms, wall 6.3–7.5, table 5.0–6.4 — alignment
97–99% of it. The desktop-to-device proxy (the `gray` loop in
`bench-tracking.mjs`) measured 3.4–3.8× on this machine over three runs, and
3.1–4.1× in #63's container. If it holds, the device's `trackStepMs` p50 is
about **12–18 ms** on the static clip, **20–31 ms** on the wall clip and
**15–26 ms** on the table clip, and p95 above each. The camera path aligns the
same 64 patches, below their scale, on a 270×360 frame: expect it near the
static clip. So:

- **Point 5, decided on the recorded clips** (it is defined "over a recorded
  test sequence"). **Holds:** `trackStepMs` p95 > 8 ms on all three clips —
  point 5's tracker-side condition is then met on the reference device; by
  point 5 that triggers nothing yet (point 3 comes first, and the step to move
  is patch alignment, not the pyramid: see 2). **Falsified:** p95 ≤ 8 ms on
  the static clip, where the tracker holds its lock throughout.
- **The ~10 ms, on the camera run** (the path it is defined on). **Holds:** the
  camera run's `trackStepMs` p50 > 33 − `acquire` p50 − `gray` p50 of that
  same run (about 10 ms). **Falsified:** ≤ it. Hand-held and not reproducible,
  so this verdict is about the camera path, and the static clip's
  `trackStepMs` corroborates it. Expected TRACK-frame `total` p50 on the
  camera run: 23 + 1.2 + `trackStepMs` + the pose ≈ 36–42 ms, over the 33 ms
  frame.
- **The proxy, on the same frames.** For each tracking export, device p50 ÷
  `--sequence` replay p50 (median of three). **Holds:** 3.1–4.1 on each clip.
  **Wrong:** below 2.5 or above 5.0. Between: inconclusive.

**2. `pyramidMs` against #63's 5.6–7.5 ms.** #63 estimated a four-level ∛2
pyramid of 270×360 at 5.6–7.5 ms on the reference device, by the proxy above.
The tracker does not build that pyramid here: `frameLevelsFor` (#66) builds
only the levels the patches start on, and `pinball.wnft`'s patches are all
level 0 and are seen below their own scale on every clip and on the camera
path, so they start on frame level 0 — the frame itself, nothing computed.
The replay: frame levels 1 on every TRACK frame, `pyramidMs` 0.00–0.01 ms.

- **Prediction:** `tracking.frameLevels` = 1 on ≥ 99% of TRACK frames and
  `pyramidMs` p95 ≤ 0.1 ms (one clock step), on every run. **Falsified:**
  frame levels > 1 on more than 1% of TRACK frames (the target seen at more
  than about 1.12× its level-0 scale).
- So the run's `pyramidMs` does not test #63's estimate; the **pyramid probe**
  (run 11) does: `buildFramePyramid` on the device, by #63's method, at #63's
  sizes. #63's device estimates for 270×360 at 2 / 3 / 4 / 5 / 6 levels:
  2.7–3.7 / 4.5–6.0 / **5.6–7.5** / 6.4–8.5 / 6.8–9.1 ms; this machine's three
  runs of `bench-tracking.mjs` today, by its own 3.4–3.8× proxy: 2.9–3.2 /
  5.0–5.4 / 6.1–6.8 / 7.6–7.9 / 7.6–8.3 ms. **Holds** (the proxy was right):
  the device's four-level 270×360 p50 within 5.6–7.5 ms. **Wrong:** below 4.5
  or above 9.4 ms (25% beyond either end). Otherwise inconclusive.
- Either way, on these paths the pyramid costs nothing today; point 3's first
  candidate would save nothing here until patches from deeper levels make the
  tracker build more.

**3. Jitter on the static clip, tracked against stateless.** Runs 1 and 2,
read through `scripts/compare-bench.mjs` on the media times both posed. The
replay under device schedules gave `jitterPx` 0.153–0.158 tracked against
0.42–0.54 (÷ 2.7–3.5); every frame, 0.131 against 0.44–0.50 (÷ 3.4–3.8).
Read only once validity check 7 holds: `jitterPx` pools every posed frame,
DETECT and TRACK alike, so one wrong stateless detection could make the
ratio hold for the wrong reason.

- **Holds:** stateless ÷ tracking `jitterPx` ≥ 2. **Falsified:** < 1.3
  (the tracker not measurably steadier). Between: inconclusive.
- Tracking's `jitterPx` itself (expected 0.10–0.20 px) and the ratio are the
  numbers M3 (IPPE and the One Euro filter) and M4 compare against. Both are
  reported, whatever the verdict.
- `spreadPx` is reported for both (expected 0.8–1.1 px, within about 20% of
  each other) and **not tested**: on this clip it is the footage's drift.

**4. Lock share on the three clips, and what #66's bounds predict for
handheld footage.** #66 pins that one tracking step recovers the pose from a
prediction up to 4 px, 3.5° of roll or 5% of scale off, and that from 4° of
roll or past 8% of scale — on a step with no velocity to predict it, such as
a lock's first — it may accept a wrong pose (up to 9.19 px off on the pinned
render) that does not persist past a frame or two. The prediction is
constant-velocity, so a *held* lock must survive the change of the target's
motion between two processed frames; a *first* step must survive all of the
motion since the detection, over the whole detection tick (about 120 ms, 3–4
frames at 30 fps), plus the detection's own error. For hand-held footage that
predicts:

- **held locks rarely fail:** a hand's roll and scale change between two
  processed frames stay far inside 3.5° and 5%, and its change of velocity
  mostly inside 4 px — until the device skips frames, which widens every step;
- **first steps are the fragile ones,** and a detection the step cannot
  confirm is refused, not tracked wrong;
- so **TRACK share is set by how much of a clip holds a confirmable
  detection**, and by whether the device keeps up with the frame rate.

The replay agrees (the pre-flight above). Predicted on `Tab_9_WiFi`, per run:

| clip | TRACK share | held-lock steps lost | first steps confirmed |
|---|---|---|---|
| static | ≥ 95% | 0–1 (`lost`; `lostAtLoopWrap` apart) | every one |
| wall | 70–85% if a TRACK tick keeps up with the clip (`acquire` + `gray` + `trackStepMs` p50 < 40 ms at 24.9 fps); 50–65% if it does not | ≤ 5% of held steps if it keeps up; ≤ 20% if not (`lost`; `lostAtLoopWrap` apart) | ≤ 30% |
| table | 70–90% (at 41 ms `acquire`, a TRACK tick never keeps up with 30 fps) | ≤ 5% | ≤ 30% |

- **Falsified:** on the static clip, TRACK share < 90%, more than 1 held-lock
  step `lost`, or a first step refused; on a moving clip, held-lock losses
  above twice the bound in its column, first steps confirmed above 50%, or
  TRACK share more than 10 points outside its range. Between a bound and its
  falsifier (first steps confirmed 30–50%, TRACK share within 10 points of the
  range): inconclusive.
- **Wrong poses** from rotation or scale cannot be seen without ground truth;
  `lowQualityTrackFrames` (quality ≤ 0.20) is recorded as the watch number
  (replay: 0 / 4–9 / 0–3). The camera run's TRACK share is reported, not
  tested.

**5. Fit health.** In the replay, 0–4 fits per run reached the iteration cap
— at most 3.0% (4 of 133), on the wall clip's 25 ms schedule — and iterations
were 3–4 at p50. **Prediction:** capped fits ≤ 4% of `fits.n` on every run. Above 5% on
any run: not a falsification, a finding for the tuning pass (#66 measured 1 in
484 on synthetic frames).

**6. The Oppo A72.** Not the reference device; point 5 is not evaluated on
it. On 2026-09-19 its stateless `total` p50 was 1.16× `Tab_9_WiFi`'s, and its
stages 1.0–1.4× at p50 — the `gray` loop, the tracker proxy, 1.40×. **Expected**
(reported, not tested): `trackStepMs` p50 1.2–1.7× Tab9's on each clip; a
slower tick skips more frames, so TRACK share on the moving clips at or below
Tab9's; jitter on the static clip within the same bands as prediction 3.

### What this plan does not test

- **Whether a TRACK pose is right.** There is no ground truth on these clips;
  the tracker's accuracy is pinned on synthetic frames in
  `packages/nft-tracker`'s tests.
- **Tuning.** Every threshold stays at its provisional default; these runs
  supply the tuning pass's inputs (#48), not its decisions.

### Results (2026-09-26)

Run on 2026-09-26: 11 runs on `Tab_9_WiFi` (11:38–12:13 UTC), then 7 on the
Oppo A72 (12:18–12:36 UTC). Each ran in the device's own Chrome
(`Chrome/153.0.0.0`, `Android 10; K`; the phone's `userAgent` adds `Mobile`),
reached over USB through `adb reverse`. The exports are committed as saved,
as `2026-09-26-<tab9|oppo-a72>-ondevice-<mode>-<clip>.json`, beside
`…-pyramid-probe.json` for each device, the tablet's three
`…-tracking-<clip>-repeat.json` (runs 7–9) and its `…-tracking-camera.json`.

**How the runs were made, and where that departs from the plan:**

- **Before the merge, not after.** They ran from #67's head (`f036cbb`),
  just before #67 merged, so the code under test is what #67 merged.
- **By script, not by hand.** A script drove each device's Chrome over the
  DevTools protocol, as the `maxKeypoints` sweep's did. For each run it:
  - opened the page fresh, with the run's URL parameters from the table
    above;
  - pressed Start;
  - waited for the window to fill, then for at least 50 more frames (timed
    from the page's own fps; 59–130 in practice);
  - pressed Stop and saved the page's export unchanged.

  Between runs the tab sat for 120 s on an idle page holding a screen wake
  lock. The Oppo was driven the same way, with its owner's agreement.
- **The camera run (10)** was started by the script and held by hand, with
  the printed target in view throughout. It ran last on `Tab_9_WiFi`, after
  the pyramid probe (11), where the plan puts it before.
- **The server** was a Node static server with range support, on port 8093
  because 8080 was taken. The Python server used for the earlier sweeps reset
  connections on larger files, which is the likeliest cause of the start-up
  stalls recorded there.
- Every run succeeded at its first attempt.

**Validity checks: all pass.**

1. Every export's `userAgent` contains `Android`, and its device label is the
   planned one.
2. Every run export's mode is the planned one. Its target is
   `targets/pinball.wnft`, with the same SHA-256 in all 16 (`4af6a7fb…`). The
   two pyramid-probe exports carry no mode, target or frames.
3. Every tracking run records `tracker.detectionOnly: false`.
4. Each run export has 300 frames, and `ticks − 300` is 59–130, so no window
   holds a cold-JIT frame. Every file run saw 1–5 loop wraps.
5. The `Tab_9_WiFi` repeats moved `trackStepMs` p50 by +0.8% (static), −3.4%
   (wall) and +2.8% (table), and TRACK share by 0.0, −3.3 and −1.7 points.
   All are within ±10% and ±10 points.
6. `clockResolutionMs` is 0.1 on both devices.
7. Static-clip `spreadPx` is 0.88–1.04 px, under 2 px, so no pose on the
   static clip is grossly wrong, and prediction 3 can be read.

**`Tab_9_WiFi`, per run** (ms at p50 unless marked; `total` over every frame,
then over TRACK frames alone):

| run | TRACK share | re-acquisitions (at wraps) | first steps confirmed | held-lock steps lost (at wraps) | `trackStepMs` p50 / p95 | capped / fits | `acquire` | `total` (TRACK frames) | `jitterPx` | `spreadPx` |
|---|---|---|---|---|---|---|---|---|---|---|
| tracking, static | 100.0% | 0 (0) | 0 / 0 | 0 / 299 (0) | 12.2 / 20.4 | 0 / 300 | 36.6 | 50.2 (50.2) | 0.156 | 0.883 |
| tracking, static, repeat | 100.0% | 0 (0) | 0 / 0 | 0 / 299 (0) | 12.3 / 20.5 | 0 / 300 | 37.0 | 50.8 (50.8) | 0.158 | 0.884 |
| tracking, wall | 54.7% | 106 (3) | 18 / 110 | 15 / 164 (3) | 20.4 / 25.0 | 4 / 180 | 21.9 | 51.4 (44.8) | — | — |
| tracking, wall, repeat | 51.3% | 118 (3) | 19 / 121 | 19 / 154 (1) | 19.7 / 25.2 | 7 / 178 | 22.4 | 55.1 (44.2) | — | — |
| tracking, table | 77.7% | 51 (3) | 12 / 54 | 9 / 232 (3) | 17.8 / 24.2 | 6 / 247 | 40.8 | 61.5 (59.4) | — | — |
| tracking, table, repeat | 76.0% | 49 (3) | 10 / 51 | 8 / 228 (3) | 18.3 / 25.6 | 9 / 240 | 41.9 | 63.1 (61.3) | — | — |
| tracking, rear camera | 100.0% | 0 (0) | 0 / 0 | 0 / 299 (0) | 14.2 / 21.3 | 0 / 300 | 24.0 | 41.2 (41.2) | 2.464 | 17.086 |
| stateless, static | — | — | — | — | — | — | 38.3 | 121.0 | 0.476 | 1.036 |
| stateless, wall | — | — | — | — | — | — | 22.4 | 104.4 | — | — |
| stateless, table | — | — | — | — | — | — | 43.6 | 125.5 | — | — |

Jitter and spread are read on the static clip only. On the moving clips the
target moves, and some detections are wrong. The camera run was hand-held,
so its spread is the hand's motion. On every tracking run, on both devices:

- the frame pyramid built one level on every TRACK frame, and `pyramidMs`
  p95 was 0.1 ms;
- patch alignment was 94–98% of `trackStepMs` (`alignMs` p50 ÷
  `trackStepMs` p50);
- the fit took 0.3–0.4 ms at p50 on `Tab_9_WiFi`, and 0.3–0.5 ms on the
  Oppo.

**Against the plan's predictions:**

1. **Point 5: holds.** `trackStepMs` p95 was 20.4 / 25.0 / 24.2 ms on the
   static / wall / table clips (repeats 20.5 / 25.2 / 25.6), 2.6–3.2× the
   8 ms threshold. Its p50 was 12.2–12.3 / 19.7–20.4 / 17.8–18.3 ms, against
   the expected 12–18 / 20–31 / 15–26; the wall repeat's 19.7 is just under
   its range, and the verdict rests on p95. ADR-0001 point 5's tracker-side
   condition is therefore met on the reference device. By point 5 that
   triggers nothing yet: point 3 comes first. The step to move is patch
   alignment, not the pyramid (see 2).
   - **The ~10 ms, on the camera run: holds.** 33 − `acquire` 24.0 −
     `gray` 1.3 leaves 7.7 ms, and the tracking step alone took 14.2 ms p50
     (21.3 p95). A TRACK frame's `total` p50 was 41.2 ms, over the 33 ms
     frame (predicted 36–42).
   - **The proxy, on the same frames: inconclusive, at the edge of "holds".**
     The ratio is device p50 ÷ `--sequence` replay p50, the median of three
     replays each time:

     | clip | ratio, first export | ratio, repeat export |
     |---|---|---|
     | wall | 2.98 | 2.99 |
     | table | 3.01 | 3.02 |
     | static | 2.47, then 3.13 and 3.09 on reruns | 3.16, then 3.27 and 3.06 |

     Wall and table are just under the band, so inconclusive. The first
     static replay gave 2.47, under 2.5, which would read as "wrong". But
     its own p95 (10.69 ms, against 4.7–5.1 ms in the static clip's five
     other replays) shows this desktop was disturbed during it, and its two
     reruns gave 3.13 and 3.09. All ten replays are in
     [`2026-09-26-tab9-proxy-replays.md`](./2026-09-26-tab9-proxy-replays.md).
     So the device runs the tracking step 3.0–3.3× slower than this
     desktop. That straddles the low end of #63's 3.1–4.1× (six of the nine
     undisturbed replays fall just under it), and is under the 3.4–3.8× this
     desktop's own `gray`-loop proxy gave. The proxy was not wrong, but it
     slightly overestimated the device's cost.
2. **`pyramidMs`: holds.** One level was built on all 1,679 TRACK frames of
   the seven tracking runs, and `pyramidMs` p95 was 0.1 ms, one clock step.
   - The probe measured #63's estimate directly. At 270×360 and 2 / 3 / 4 /
     5 / 6 levels it gave 3.1 / 5.1 / 6.4 / 7.2 / 7.8 ms, each inside #63's
     2.7–3.7 / 4.5–6.0 / 5.6–7.5 / 6.4–8.5 / 6.8–9.1.
   - **The four-level figure, 6.4 ms, is inside 5.6–7.5: #63's proxy was
     right for the pyramid.**
   - The other sizes: 480×270 gave 4.1 / 6.6 / 8.3 / 9.4 / 10.1 ms, and
     640×480 gave 9.4 / 15.3 / 19.1 / 21.6 / 23.2 ms.
   - On these paths the pyramid costs nothing. Moving it into the backend
     would save nothing until patches from deeper levels make the tracker
     build more.
3. **Jitter: holds.** On the static clip, over 161 media times both runs
   posed, `jitterPx` was 0.149 px tracked against 0.440 px stateless:
   **2.95× steadier**, where holding needs 2. `spreadPx` was 0.907 against
   1.024, which is the clip's drift and is not tested. Tracking's 0.149 px
   and the ratio 2.95 are the numbers M3 and M4 compare against.
4. **Lock share: holds on all three clips.**
   - **static:** 100% on both runs, and no held lock lost (0 of 299). Each
     window began after the first lock (117 frames of warm-up), so it holds
     no first step to refuse.
   - **wall:** a TRACK tick costs about 43.9 ms (`acquire` 21.9 + `gray`
     1.6 + step 20.4). That does not keep up with the clip's 40.1 ms, so the
     50–65% band applies:
     - TRACK share 54.7% and 51.3%;
     - held locks lost 9.1% and 12.3% of steps, under the 20% bound;
     - first steps confirmed 16.4% and 15.7%, under 30%.
   - **table:**
     - TRACK share 77.7% and 76.0%, inside 70–90%;
     - held locks lost 3.9% and 3.5%, under 5%;
     - first steps confirmed 22.2% and 19.6%.

   As predicted, a held lock rarely fails, and lock share on the moving clips
   is set by the detections the first step refuses: 78–84% of first steps are
   refused. Each loop wrap on a moving clip costs a held lock or a
   re-detection, counted apart.
   - `lowQualityTrackFrames` (quality ≤ 0.20) was 0 on the static clip, 10
     and 5 on the wall clip, and 3 and 6 on the table clip.
   - The camera run (reported, not tested) was in TRACK for all 300 frames,
     hand-held.
5. **Fit health: as predicted.** Capped fits were 0–3.9% of fits on every
   `Tab_9_WiFi` run (static 0 / 0, wall 2.2 / 3.9, table 2.4 / 3.8, camera
   0%), under 4%.
6. **The Oppo A72** (reported, not tested):

   | run | TRACK share | `trackStepMs` p50 / p95 | `acquire` | `total` (TRACK frames) | `jitterPx` |
   |---|---|---|---|---|---|
   | tracking, static | 100.0% | 14.8 / 37.0 | 31.4 | 49.0 (49.0) | 0.153 |
   | tracking, wall | 52.3% | 27.6 / 40.1 | 23.4 | 71.9 (53.2) | — |
   | tracking, table | 71.3% | 24.6 / 38.3 | 37.2 | 67.3 (62.8) | — |
   | stateless, static | — | — | 32.2 | 129.5 | 0.518 |
   | stateless, wall | — | — | 23.4 | 118.8 | — |
   | stateless, table | — | — | 42.9 | 143.8 | — |

   - **`trackStepMs` p50** was 1.20–1.21× the tablet's on the static clip,
     1.35–1.40× on the wall clip and 1.34–1.38× on the table clip, inside the
     expected 1.2–1.7×. Its p95 tail is longer: 37–40 ms, 1.5–1.8× the
     tablet's.
   - **TRACK share** was within the tablet's range on the wall clip (52.3%
     against 51.3–54.7%) and below it on the table clip (71.3% against
     76.0–77.7%). Its slower TRACK frames (53–63 ms) skip more of the clip:
     on the table clip, held locks lost 8.9% of their steps, against the
     tablet's 3.5–3.9%.
   - **Jitter** on the static clip was 0.153 px tracked against 0.460 px, over
     151 common media times: 3.00× steadier, inside prediction 3's bands.
   - **The pyramid probe's** four levels of 270×360 took 7.4 ms, 1.16× the
     tablet's.
   - **Capped fits** were 4.6% of fits on both moving clips: above item 5's
     4%, but under the 5% at which it would be a finding.

**What the numbers show beyond the predictions.** These are facts for the
tuning pass and M3 to work from, not decisions:

- **Tracking roughly halves the cost of a frame, but still misses 33 ms.** On
  `Tab_9_WiFi` a TRACK frame costs 44–61 ms on the file clips, against
  104–126 ms stateless, and 41 ms on the camera path. `acquire` alone is
  22–42 ms on the files and 24 ms on the camera.
- **The tracking step is almost all patch alignment:** 64 level-0 patches of
  16 × 16, seen below their own scale, take 12–20 ms p50 on `Tab_9_WiFi`
  depending on the clip (15–28 ms on the Oppo). The pyramid is free here, and
  the fit costs 0.3–0.5 ms.
- **Re-detection dominates the wall clip.** On the tablet it is 65–69% of the
  wall clip's frame time, and about 40% of the table clip's, from 22–24% of
  its frames (on the Oppo, 67% and 50%). A 300-frame window held
  49–118 re-acquisitions on the tablet (75–123 on the Oppo). Most were refused
  at the first step, and each cost a full detection: a frame that ran one,
  `acquire`, `gray` and any failed tracking step included, took 126.8 ms p50
  in `total` on the tablet (154.0 p95; 421 frames) and 146.6 ms on the Oppo;
  the detection pipeline alone (the tracker's `detectMs`, detect through
  pose) took 79.2 ms p50 on the tablet (87.8 p95) and 90.3 ms on the Oppo.
  The pipeline's cost is the one that asynchronous detection (M3), and
  confirming a detection before its first step, would take off the frame.

**Limits of this result:**

- one session per device;
- the repeats moved `trackStepMs` p50 by 0.8–3.4% and TRACK share by up to
  3.3 points, but other figures moved more: up to 7% for a timing (the wall
  clip's whole-run `total` p50) and 11% for the wall clip's re-acquisitions;
- the camera run cannot be reproduced;
- the Oppo is not the reference device;
- the proxy check rests on this desktop's timing, and one of its ten replays
  was disturbed.

All 18 exports are committed (about 6.2 MB). The Oppo's are the evidence for
item 6.

## 2026-09-28 — M3: the tuning pass

A measurement plan, written down **before** any of its rounds, as the M2
plan above was. The rounds run with @kalwalt and the reference device present,
one parameter per round; each round's decision is taken when its numbers are
in, and its results go in a Results section at the end of this one. The plan
itself stays as written. **No default changes in this plan**: it proposes the
values to try and the rule that ends each round; the decision is per round.

**Closed 2026-09-29: not tunable above the contract.** One default changed
— 48 tracking patches, round 2 — and rounds 1, 4 and 3 found no other
margin the plan's rules can take; round 5 did not run. The pass's result,
as a whole, closes its Results:
[The pass](#the-pass-2026-09-29-not-tunable-above-the-contract).

The inputs are the 2026-09-26 results above: the tracking step
(`trackStepMs`) is 2.6–3.2× ADR-0001 point 5's 8 ms at p95 on `Tab_9_WiFi`,
patch alignment is 94–98% of it, and the lock losses that dominate the moving
clips are `too-few-patches` on a lock's first step. The pass tunes the
tracking step's cost without giving up what M2 measured it buys: lock share
and jitter.

### What is compiled, and what is an option

Checked in `packages/nft-tracker/bin/compile-target.mjs` and
`src/tracking/select_patches.ts`. A round on a compiled quantity builds a
**candidate target**; a round on an option overrides it at run time.

| quantity | where | today |
|---|---|---|
| patch count `Q` (`--patches`) | compiled: `selectPatches`' `maxPatches` | 64 |
| patch size `P` (`--patch-size`) | compiled: `selectPatches`' `patchSize`; the tracker reads it from the file | 16 |
| patch spacing (`--patch-spacing`) | compiled; **its default is derived from `Q`**: `round(0.75 · √(W·H / Q))` | 54 px |
| patch levels, minimum score (`--patch-levels`, `--patch-min-score`) | compiled | 3, 25 |
| `minTrackedPatches` | tracker option; also the constructor's floor on `Q` (a target with fewer patches runs detection-only) | 8 |
| `alignMaxIterations`, `alignEpsilon`, `photometric` | tracker options | 30, 0.01, on |
| `maxFitRms`, `maxOutlierShare`, `tukeyC`, fit iterations | tracker options | 0.6, 0.45, 4, 20 |
| `minPatchZncc` | tracker option — **not tuned in this pass** (below) | 0.6 |

Patch size is not fixed anywhere else: `selectPatches` takes any `P ≥ 3`,
the decoder's default limit is 64 (§6.4), and `alignPatch` reads `P` from the
table. Two consequences for the rounds:

- **A count round moves the spacing too.** Compiled with the default rule,
  `Q = 48` is spaced 62 px and `Q = 32` 76 px, so fewer patches also means
  patches spread wider over the target. That is what a changed compiler
  default would ship, so it is the round's main arm; a control arm at the
  same `Q` with `--patch-spacing 54` separates "fewer" from "wider" on the
  desktop.
- **A size round leaves the spacing alone** (the rule does not read `P`), and
  keeps the minimum score's meaning: the score is a mean over the window, not
  a sum.

Candidates are compiled into `examples/targets/tuning/`, which is
git-ignored, never committed and served to the page as
`?targetFile=tuning/<name>.wnft`. Named `p<Q>-s<P>[-sp<spacing>].wnft`, from
the documented command with the round's flags added:

```bash
node packages/nft-tracker/bin/compile-target.mjs examples/images/pinball.jpg \
    -o examples/targets/tuning/p32-s16.wnft --physical-size 210x262.5 --patches 32
```

Compiled with no flag added, that command reproduces
`examples/targets/pinball.wnft` byte for byte (SHA-256 `4af6a7fb…`, checked
2026-09-28). `examples/targets/pinball.wnft` is untouched until a candidate
is adopted, and adopting one is its own commit, which also updates the
asserted counts in `crates/wnft-format/tests/real_target.rs` (root AGENTS.md).

### The harness

**Desktop, before the device.** `scripts/replay-clips.mjs` now takes a
candidate and overrides, and seeds its RANSAC draws:

```bash
npm run build
node scripts/replay-clips.mjs --target examples/targets/tuning/p32-s16.wnft \
    --options alignMaxIterations:15 --seed 1 --tracking-only
```

It prints the table it printed for the M2 plan, with one more schedule —
**device, scaled step**, whose tracking step costs this configuration's own
desktop `trackStepMs` p50 × 3.15 (the device ÷ desktop ratio 2026-09-26
measured, 3.0–3.3), so a cheaper step skips fewer frames, as it would on the
tablet. Then a second table, from `scripts/tuning-probe.mjs`, which re-runs
every tracking step of the every-frame run beside the tracker, **stops the
script if the two ever disagree** in a count, an outcome or a homography, and
reports what no export carries: the cost per attempted patch, each patch's
alignment iterations, the correlation (ZNCC) of each converged alignment, and
what the `too-few-patches` losses had left.

A converged patch is **right** when the homography the frame accepted puts
its centre within 1 px of where it aligned. That is agreement with the
accepted fit, not with ground truth, which these clips do not have; on the
static clip, where every pose is right, the two coincide. On a TRACK frame
every attempted patch lies on the target, so a right patch with a low ZNCC is
a correct patch read through blur, not a patch on background.

Iterations, correlations and counts are functions of the pixels, not of the
machine's speed: the desktop measures them as the tablet would, up to
ffmpeg's decoding against the browser's. Only timing, and lock share through
it, needs the device. So each round runs its whole grid on the desktop first,
and the device runs only the configurations the desktop did not eliminate.

**On the device.** `bench-nft.html` takes the candidate and the overrides:

```
?mode=tracking&window=300&clip=pinball-bench.mp4&targetFile=tuning/p32-s16.wnft&tracker=alignMaxIterations:15
```

The export records both: `target.file` and `target.sha256`, and the tracker's
options with the overrides applied. A `?targetFile=` outside
`targets/tuning/`, or a `?tracker=` the page cannot read, refuses Start
rather than running the defaults under a URL that names a candidate.

### The desktop baseline

Three runs of the harness on today's target (`pinball.wnft`, the tracker's
defaults) with `--seed 1`, `2` and `3`, on the desktop the M2 plan was
written on (Intel i7-9700, Node 24, Windows), committed as printed in
[`2026-09-28-desktop-tuning-baseline.md`](./2026-09-28-desktop-tuning-baseline.md).
Ranges are over the three seeds; "scaled" is the device, scaled step
schedule.

| clip | TRACK share, every frame / scaled | held-lock steps lost, every frame / scaled | first steps confirmed, every frame / scaled | `trackStepMs` p50 / p95, every frame | µs per attempted patch, p50 |
|---|---|---|---|---|---|
| static, 203×360 | 99.9% / 99.7% | 0 of 724 / 0 of 361 | 1 of 1 / 1 of 1 | 3.87–4.11 / 5.37–7.00 | 59–63 |
| wall, 480×270 | 69.5% / 57.5–60.4% | 2 of 413 / 14–18 of 122–131 | 4 of 125–137 / 15–18 of 75–83 | 6.35–6.73 / 8.59–9.79 | 97–104 |
| table, 203×360 | 79.8–80.7% / 80.2–83.2% | 0 of 425–430 / 4–5 of 165–177 | 2 of 91–97 / 6–7 of 35–39 | 4.84–4.99 / 6.57–6.84 | 76–78 |

- **Static jitter**, aligned on common media times: every frame 0.131 px
  tracked, ratio 3.45–3.71; device schedules 0.157–0.158 px, ratio
  2.86–3.17. The tablet's were 0.149 px and 2.95.
- **The scaled schedule's step** came out at 12.2–12.9 / 20.0–21.2 /
  15.3–15.7 ms (static / wall / table), against the tablet's measured
  12.2–12.3 / 19.7–20.4 / 17.8–18.3: right on two clips, 13% low on the
  table clip.
- **Under a seed, every count repeats exactly.** Compiling the default
  candidate into `tuning/` and running it through `--target` with seed 1
  reproduced seed 1's TRACK shares, losses, confirmations and jitter to the
  last digit. Timings do not: `trackStepMs` p50 moved up to 6% between runs.
  So on the desktop a count is compared seed for seed, and a timing only by
  more than 10%.
- **Lock losses:** `too-few-patches` is 116–129 of 123–136 on the wall clip
  and 88–95 of 90–96 on the table clip (every frame), nearly all on a lock's
  first step, with 0–1 patches observed at p50 and 18–28 of 64 culled.

### What every round is judged on

Stated once; every round reports all of it, per clip, against a baseline run
**in the same session** (on the device, the plan's baseline runs are part of
each round's session, never borrowed from 2026-09-26).

**Reported:** `trackStepMs` p50 / p95; TRACK share; held-lock steps lost;
first steps confirmed; lock losses by reason; on the static clip only,
`jitterPx` tracked, aligned against the stateless run on common media times
(`scripts/compare-bench.mjs`), and the ratio. On the desktop also the probe's
table.

**A configuration is not better because it is faster.** There is no ground
truth on these clips, so:

- **Worse**, whatever else improves, if on any moving clip TRACK share falls
  more than 5 points below the session's baseline, held-lock losses rise more
  than 2 points of held steps, or first steps confirmed fall more than 5
  points; or if on the static clip TRACK share falls under 95%, a held lock is
  lost, or `jitterPx` rises more than 5% over the session's baseline (0.149 px
  and a ratio of 2.95 on 2026-09-26; the tablet's two repeats then differed
  by 1.3%).
- **Better** only if it is not worse, and `trackStepMs` p50 falls by at least
  10% on every clip — three times the 3.4% the 2026-09-26 repeats moved it.
- Between the two: **no change**. A round that ends with no change keeps the
  default.

On the desktop the same rules apply against the desktop baseline, with the
seed band (above) in place of the device's repeat band: a difference inside
the three seeds' range is not a difference.

**A device run can confirm an adoption; it cannot rescue a configuration the
ground truth rejected.** Correctness can be judged only where the truth is
known — the tracker's synthetic sequences and its single-step perturbation
sweep — and the tablet measures time and lock, neither of which redeems a
wrong pose. So a configuration those refuse does not go to the device,
however it would time there. (Amended at round 4's close, which ended without
a device session on this ground.)

**`minPatchZncc` is not a knob here.** Lowering it would win back patches,
and it is the move that reopens #66's 232 px wrong pose: twelve patches
"converged" on flat background, agreeing with a wrong prediction. If a
round's only way forward is lowering it, the round reports "not tunable
here" and ends.

### The rounds

In this order, which differs from the brief's in one place and says why.

**Round 1 — the alignment iteration cap, `alignMaxIterations`: 30 → 25 → 20.**

The brief put this last, as not binding: iterations 3–4 at p50 and 0–4% of
fits at the cap. Those are the **robust fit's** figures (`fitIterations`,
`fits.capped`). The alignment's are in no export; the probe measured them:

| clip | iterations p50 / p95 / max | patches at the cap | their share of all iterations | right alignments: iterations p50 / p95 / p99 |
|---|---|---|---|---|
| static | 6 / 30 / 30 | 5.4% | 19.7% | 5 / 15 / 20 |
| wall | 18 / 30 / 60 | 33.3–33.5% | 52.5–52.8% | 12 / 26 / 29 |
| table | 11 / 30 / 60 | 20.0–21.0% | 40.7–42.2% | 9 / 23 / 29 |

The cap is per frame level; 60 is two levels, on failed first steps whose
wrong detection saw the target larger. So the cap binds: on the wall clip a
third of the patches run to it, and they spend half the clip's iterations.

**But right alignments are slow too,** and the probe prices a lower cap
before anything runs, as the share of right alignments that needed more than
`k` iterations and would be cut short:

| clip | more than 8 | 10 | 15 | 20 |
|---|---|---|---|---|
| static | 19.8% | 12.6% | 4.9% | 0.7% |
| wall | 71.3% | 58.0% | 31.7% | 15.9% |
| table | 54.6% | 40.6% | 18.7% | 8.5% |

At 20, the wall clip would lose 16% of its right alignments. So the values
are **30 → 25 → 20**, not lower, and the expected outcome is honestly "no
change or 25". The finding under it is not a knob: a right alignment takes
12 iterations at p50 on the wall clip against 5 on the static clip — the
cost is in how slowly alignment converges on moving footage, not in where it
is stopped. It is recorded for after this pass (see "What this plan does not
test").

It still comes first: it is the cheapest round — an option, no recompile, no
change to the patch geometry rounds 2 and 3 settle — it is likely to close on
the desktop, and if it does change the cost, every later round is read
against the new one.

- **Should improve:** `alignMs` and `trackStepMs`, most on the moving clips,
  where the unconverged patches are. An unconverged patch is refused whatever
  its last estimate, so a lower cap ends it sooner at no cost to the fit.
- **Must not get worse:** the right alignments a lower cap would cut short.
  The probe prices them before anything runs: the share of right alignments
  that needed more than `k` iterations (table above). A patch cut short is
  refused (unconverged), not placed wrong, so the risk is lost patches, then
  lost locks — first steps above all, whose predictions are furthest off.
- **Ends:** at the lowest cap that is not worse (above), provided the desktop
  shows it saving at least 10% of `alignMs` on the wall clip; if 25 saves
  less, nothing is bought and the round ends at 30 without a device run. On
  the device: the baseline and the chosen cap, three clips.

**Round 2 — patch count `Q`: 64 → 48 → 32, at `P = 16`.**

- **Should improve:** cost, close to linearly in the patches attempted. On the
  static clip every patch is attempted (64 at p50), so cost should fall to
  about ¾ and ½.
- **Must not get worse:** `too-few-patches`. Fewer patches means fewer
  survive the cull: the failed first steps cull 25–28 of 64 at p50 today. Read
  held-lock losses above all, and `observed` on the failed steps; and the fit,
  which with fewer correspondences separates right from wrong fits less well
  (#66 measured right fits with at least 12 inliers, and wrong ones the rules
  accepted with 8–13).
- **Arms:** the compiler's default spacing (62 and 76 px) is the candidate;
  `p32-s16-sp54` is the desktop control. A fourth arm, `p64-s16-ms50`, keeps
  64 patches and raises the minimum patch score from 25 to 50 — fewer
  low-texture patches at the same count — since the gate refuses 8–10% of
  right alignments on the moving clips, and a `too-few-patches` loss is in
  part correct patches the gate discarded. Reported per configuration:
  `right` and `right refused` beside the timings.
- **Ends:** at the smallest `Q` that is not worse. The first `Q` that is worse
  ends the round at the one before it.

**Round 3 — patch size `P`: 16 → 12 → 8, at round 2's `Q`.**

- **Should improve:** cost, with the window's area — but not all of a patch's
  cost is per pixel, so it is measured, not assumed.
- **Must not get worse:** distinctiveness. A smaller window's correlation is
  noisier, and **the gate already refuses right alignments at `P = 16`**:
  the right alignments' ZNCC is 0.90 at p50 on the static clip and 0.84–0.85
  on the moving clips (p5 0.66 / 0.52–0.53), and the gate refuses 3.5% of them
  on the static clip, 8.4% on the wall clip and 10.1–10.2% on the table clip.
  Watch the right alignments' ZNCC p5 and the share the gate refuses: those
  turn correct patches into rejects without anything looking broken. And the
  basin: a smaller window has less to align with, so watch the unconverged
  share and first steps confirmed.
- **Ends:** at the smallest `P` that is not worse, and whose share of right
  alignments refused by the gate rises no more than 2 points over `P = 16`'s
  on any clip. If a size fails only on that share, the answer is "not
  tunable here" (above), not a lower gate.

**Amended at round 4's close (2026-09-29), on @kalwalt's decision: round 3
is judged on ground truth first, and reports coverage.** It runs at the
adopted 48 patches (62 px), after the round-4 PR has landed with the
ground-truth tests on the shipped target, and before any device session:

- **Ground truth, per size**, as round 4 measured it
  ([`2026-09-29-desktop-tuning-r4.md`](./2026-09-29-desktop-tuning-r4.md)):
  the perturbation sweep's right and wrong fits over five renders, and the
  camera-path sequences' pose errors. **A size is rejected on ground truth**
  if the sweep accepts any wrong fit (the shipped 16 × 16 accepts none of
  1,370), or if on the sequences a TRACK pose's error on the part in view
  exceeds 1.25 times the shipped configuration's worst (0.36 px RMS, 0.72 px
  at a point). Rejected there, it does not go to the device (above).
- **Coverage, not only in-view accuracy, is reported for every size:** the
  error over the whole target beside the error in view, on the
  leave-and-return frames that fit few patches (the shipped configuration's
  worst: 3.4 px RMS, 8.2 px at the far point), and the patch set's spread,
  as the cells of an 8 × 8 grid over the target that hold a patch centre. A
  size whose whole-target error rises more than 1.25 times over the shipped
  configuration's is reported as losing coverage, and the round's result says
  so, whatever else it does.

**Amended before round 3 ran (2026-09-29), on @kalwalt's decision: the sizes
are 12, 16 and 24, at the adopted 48 patches and their default spacing
(62 px).** The round is "patch size", not "smaller patches": the failure
that dominates is patches not surviving a step, and a larger patch is more
distinctive and may converge from further off, so 24 may win on lock even
while each patch costs more. **The prediction, written before any of it
ran**, against the 16 × 16 baseline as rounds 2 and 4 measured it:

| 48 patches of 16 × 16 | static | wall | table |
|---|---|---|---|
| desktop µs per attempted patch, p50 (round 4's session) | 64–72 | 101–113 | 82–90 |
| right alignments' ZNCC, p50 / p5 | 0.93 / 0.61 | 0.88 / 0.57 | 0.87 / 0.53 |
| right alignments the gate refuses | 4.4% | 6.1% | 7.4% |
| attempted patches ending unconverged | 9.5% | 35% | 25% |
| tablet `trackStepMs` p50 / p95 (round 2) | 9.6 / 15.4 ms | 14.8 / 18.9 ms | 13.6 / 19.8 ms |

On ground truth (round 4): 788 right fits and no wrong one in the sweep;
leave-and-return extrapolating to 3.4 px RMS over the whole target (8.2 px
at the far point) with the part in view within 0.36 px; the velocity steps
tracked up to 4 px/frame and re-detected from 5. The alignment's basin,
measured per patch on the M2 fixture: 84% of alignments converge from 2 px
off, 68% from 3 (`src/tracker.ts`).

**12 × 12, smaller — expected faster, less robust, and rejected.**

- **Cost:** the area is 0.56 times 16's, but not all of a patch's cost is
  per pixel — validation, the warp's allocation, the alignment system and
  the result are paid per patch — and a patch with less gradient information
  converges more slowly. Expected: 0.6–0.75 times the cost per patch, the
  step 25–40% cheaper; on the tablet its p95 would still be about 9–15 ms,
  above point 5's 8 ms.
- **Distinctiveness:** a 12-px window spans less intensity range for the
  same residual per pixel, so the ZNCC of right alignments falls. Expected:
  its median 0.02–0.05 lower, its p5 further under the gate, and the gate's
  share of right alignments refused up 2–6 points — past the round's
  2-point bound on at least one clip.
- **Basin:** less texture per window, and more windows whose texture runs
  one way (the aperture problem): a narrower basin. Expected: fewer right
  fits in the sweep, more alignments ending unconverged or singular, fewer
  first steps confirmed.
- **Ground truth:** the risk that matters most — less distinctive patches
  agreeing on a wrong place. Expected: at least one wrong fit in the sweep,
  which alone rejects it.
- **Coverage:** smaller windows are culled later as a target leaves the
  frame, so more patches stay in view on the last frames, each less precise.
  Expected: whole-target error within ±25% of 16's.

**24 × 24, larger — expected more robust frame for frame, much slower, and
not adoptable.**

- **Cost:** 2.25 times the area; 1.8–2.3 times the cost per patch, the per
  patch overhead diluting and fewer iterations if the basin widens. Expected:
  the step 80–125% dearer; on the tablet a p95 of about 28–45 ms, above M2's
  64 patches of 16.
- **Distinctiveness:** the ZNCC of right alignments up, and the gate's
  refusals down, to about 2–4% on the moving clips.
- **Basin:** wider in translation, a larger window holding more
  low-frequency structure. Expected: more right fits in the sweep, the
  velocity-5 sequence tracked where 16 re-detects, fewer unconverged on the
  wall clip, more first steps confirmed. Against it: only a translation is
  estimated, and a mis-predicted roll or scale distorts a larger window
  more (at 6° of roll, about 0.6 px at a 24-px window's edge on the camera
  path, against 0.4 at 16), so the sweep's roll and scale predictions may
  recover less.
- **Coverage:** larger windows are culled sooner as a target leaves, so
  fewer patches stay in view on the last frames, each more precise.
  Expected: the lock dropped a frame or two earlier on leave-and-return; the
  whole-target error within ±25%.
- **On the tablet:** a step twice as long skips more frames — round 1's
  scaled-schedule trap in the other direction — so gains frame for frame are
  expected to turn into losses of lock on the device.

**Which is expected: neither is adopted.** 12 is expected to be faster by
about a third and rejected on ground truth or on the gate's refusals; 24 to
hold the lock better frame for frame and on ground truth, at about twice the
cost. And under this plan's rule a configuration is better only if its step
falls at least 10% on every clip ("What every round is judged on"), so **24
cannot be adopted however it performs** — recorded before the results, so
the rule is not bent after them. Whether a lock win at a higher cost should
count is an amendment to decide before any device session, not after. If
neither size is adoptable, the tuning pass closes as "not tunable above the
contract".

**Also reported per size:** the patch set itself (levels, and the cells of
an 8 × 8 grid over the target that hold a patch centre); the alignment's
basin per patch — the share of alignments converging, and converging within
0.5 px, from 1, 2, 3, 4 and 6 px off in 16 directions, on the ground truth's
views and renders, with the M2 fixture beside it to check the method against
`src/tracker.ts`'s 84% and 68%; and coverage as amended at round 4's close.

**Round 4 — `minTrackedPatches`: 8 → 6, and 10, at rounds 2 and 3's
target.**

The threshold that emits `too-few-patches`. A robustness knob, not a cost
one, and it depends on `Q`, so it comes after round 2. The probe says how
much it can win before anything runs: a lower threshold can only save a loss
whose surviving correspondences (or, past that rule, inliers) are at least 4
and under the threshold.

At `Q = 64` today: 6–8 of the wall clip's 116–129 `too-few-patches` losses
could be won back (5–7%), and 9–11 of the table clip's 88–95 (9.5–12.5%). The
rest had 0–1 patches observed at p50 (6–7 at most): a detection the first
step cannot confirm, which no threshold of 4 or more can accept. The table
clip straddles the 10% below, so today the round would run on the desktop.

- **Should improve (6):** those losses, at most. **Must not get worse:** the
  wrong fits it admits — the reason the value is 8 (#66: wrong fits accepted
  with 8–13 inliers, right ones with at least 12). **10** is the other
  direction: fewer wrong fits, more refused first steps.
- **Ends on the desktop,** without a device run, if at round 2's `Q` the
  winnable losses are under 10% of `too-few-patches` on both moving clips:
  there is then nothing for the threshold to win, and 8 stays.

**Amended before round 4 ran (2026-09-29), on @kalwalt's decision: round 4
runs before round 3, and is defined as follows.** Round 2 found that 32
patches failed only because a median of 7 survived a hard step against a
fixed minimum of 8: a threshold rejecting a configuration worth −50% of the
step, twice what round 2 adopted. Patch size waits behind that.

- **Values: 8 → 7 → 6, one notch at a time.** 10 is dropped. If 7 already
  shows a correctness signal, the round stops at 7 and reports it.
- **Targets: the adopted 48 patches, and round 2's rejected 32** (76 px).
  The second is the point of the round: if 32 failed only on the threshold,
  32 with a lower one is the −50% configuration; if it still fails, round 2's
  rejection was about something else, and that is learned too.
- **Judged on correctness first, then on time.** Every earlier round traded
  time against lock; this one trades lock against pose correctness: a fit to
  fewer correspondences is worse conditioned, the condition #66's 232 px
  wrong-but-finite pose appeared in. So a configuration that is faster and
  keeps the lock is still rejected if the static clip's `jitterPx` worsens
  outside the bracketing baselines' range, or if `spreadPx` on any clip shows
  the gross-pose signature (far above the clip's own drift). Where truth is
  known — the tracker's synthetic sequences and its single-step perturbation
  sweep — every accepted pose is measured against it. On the clips, a pose
  the lower minimum admits is compared with the pose the minimum-8 run gave
  on the same frame.
- **Reported per configuration and clip:** the distribution of how many
  patches (inliers) the accepted fits were built from, not only its median —
  a minimum that is almost never reached is not one reached constantly —
  with `right` and `right refused`, beside the plan's usual figures.
- The desktop stopping rule above is superseded by this definition: the
  round's point is now the 32-patch target, whose winnable losses it does
  not measure.
- The pass's own stopping rule is unchanged: if rounds 4 and 3 find nothing
  faster without losing lock or steadiness, the pass closes as "not tunable
  above the contract" — a result, not a failure.

**Round 5 — the alignment tolerance, `alignEpsilon`: 0.01 → 0.03 → 0.1 px.**

A converged patch costs fewer iterations under a looser tolerance, and is
placed less precisely. **Should improve:** cost, after round 1. **Must not
get worse:** jitter on the static clip, which is where alignment precision
shows. **Ends:** at the loosest value whose static `jitterPx` rises less than
5% and saves at least 10% of `alignMs`; else 0.01 stays. Expected to end
on the desktop.

### A device session

For each round, after its desktop grid, on `Tab_9_WiFi`, as the 2026-09-26
runs were made (a script over the DevTools protocol, the page's own export,
120 s idle between runs), `tracking` mode, on the three clips, with one
`stateless` run on the static clip for the jitter ratio. Validity checks as
2026-09-26's 1–7, with check 2 reading the candidate's file and SHA-256.

**Interleaved, from round 2 on.** Per clip the order is baseline, candidate,
baseline, candidate, …, baseline: every candidate run is **bracketed** by the
two baseline runs taken just before and just after it, and is compared
against both. A difference counts as real only when it has the same sign
against both brackets and is past the rule's bound against each; otherwise it
is **no change**. Drift across the session — the tablet warming, the clip's
acquire cost moving — then cancels by design instead of being absorbed by a
margin. Jitter is read on the static clip only, as before.

Why the rule changed. Round 1 ran each configuration once and repeated one
baseline at the end. Its two static baselines were the session's first and
last runs, 19 minutes apart, and the later was less steady: `jitterPx`
0.148 → 0.155 over the window, 0.142 → 0.153 aligned against the stateless
run (exported 12:32:14 and 12:51:05). That is drift's signature, though the
compute did not slow: `trackStepMs` p50 was 12.1 ms both times and `acquire`
fell, 41.4 → 39.2 ms. Two runs cannot tell drift from noise, and a band
spanned by two observations understates the spread either way; bracketing
holds under both. A session is inconclusive if two consecutive baselines of
one clip differ in `trackStepMs` p50 by more than 10%.

**File names:** `YYYY-MM-DD-tab9-tuning-r<N>-<config>-<clip>.json`, `<config>`
being `baseline`, `p32-s16`, `iter15`, and so on. **Device exports are
committed whenever a written conclusion cites them, adopted or not**: a
verdict of "no change" rests on its runs as much as an adoption does, and
the tablet runs need the device, adb and a session, so they are the one part
of a round that cannot be redone from the repository. **Desktop replays are
not committed**, because they reproduce from it. (Amended after round 1,
which had first left its exports out under a rule that kept only the runs a
change was adopted on.)

**How exports are stored (decided at round 4's close).** Exports are
committed as plain JSON: `git diff` and GitHub's viewer read it, and opening
an export in the browser has been useful more than once. The directory's
size is judged by what a clone pays — its size stored in git history — not
by its size on disk, which mostly says that JSON compresses well: at round 4
it was 18.6 MB on disk and 3.5 MB stored (3.1 MB of it the exports), in a
9.4 MB packed repository.
Each round's PR reports both; the trigger is the stored size, measured on
the round's own branch — `HEAD`, not `dev` — so the exports it adds count
in the PR that adds them:

```bash
git rev-list --objects HEAD -- docs/benchmarks \
  | awk 'NF == 2 && $2 ~ /^docs\/benchmarks\// { print $1 }' \
  | git cat-file --batch-check='%(objecttype) %(objectsize:disk)' \
  | awk '$1 == "blob" { s += $2 } END { printf "%.1f MB stored\n", s / 1e6 }'
```

**New exports stay plain JSON, and at about 50 MB stored the maintainer
decides again.** Moving them out of this repository is one of the choices
then. History keeps every earlier version, so neither converting old exports
nor deleting them reclaims anything.

(Corrected on 2026-12-30, by the maintainer. The rule was that past about
20 MB stored new exports switch to gzip, as "about 9 times smaller". On disk
they are smaller, but not in git, which already compresses the exports
against each other: M9's sixteen table and wall exports take 2.86 MB stored
as plain JSON and 3.17 as `.json.gz`
([the measure and the ruling of 2026-12-28](2026-12-27-321-registration.md)).
The 50 MB is the maintainer's choice, made with this correction. The
directory was at 20.14 MB before M18's tablet session, and is at 33.86 with
[its exports and readings](2026-12-29-321-m18-tablet-session.md).)

### What adopting a result means

- **A tracker option** (rounds 1, 4, 5): the default in `src/tracker.ts`, its
  documentation, the tests pinned on it, and a `CHANGELOG.md` line under
  `[Unreleased]`.
- **The baseline moves with every adoption.** Recompiling
  `examples/targets/pinball.wnft` changes the target every measurement runs
  on, and its SHA-256 with it, so figures from before and after an adoption
  are not directly comparable. From round 2's adoption on, M3's numbers are
  read against the 48-patch target (SHA-256 `9e8eb486…`), not against
  2026-09-26's 64-patch figures (`4af6a7fb…`) or rounds 1 and 2's baselines.
  An M2 export can still be replayed on the target it ran on: `git show
  <commit>:examples/targets/pinball.wnft` to a file, then
  `scripts/replay-clips.mjs --target <that file> --sequence <export>`, whose
  SHA-256 check refuses any other. (Amended at round 2's adoption.)
- **A compiled quantity** (rounds 2, 3): `compile-target`'s default, the
  recompiled `examples/targets/pinball.wnft` with
  `crates/wnft-format/tests/real_target.rs` updated in the same commit, the
  tests pinned on the old target, and a `CHANGELOG.md` line. A `.wnft` from
  the old default keeps working: `Q` and `P` are data, not format.
- Each adoption is its own commit, with its round's result written here.

### What this plan does not test

- **Whether a TRACK pose is right.** No ground truth on these clips; "right"
  above is agreement with the accepted fit.
- **ADR-0001 point 5.** A tuned step under 8 ms at p95 would change the
  measurement point 5's first condition reads, not the ADR; recording that is
  a decision about the ADR, taken apart from this pass. And it would say
  nothing about point 3, which no tuning of the TypeScript path tests
  ([`docs/design/2026-09-27-cv-backend-align-patches.md`](../design/2026-09-27-cv-backend-align-patches.md) §2.1).
- **`minPatchZncc`**, the pyramid, the fit's options and the detection
  pipeline: out of scope, by the measurements above. `photometric` too: the
  gate reads the least-squares gain, which only photometric alignment has.
- **Why right alignments converge slowly on moving footage** (round 1's
  table): 12 iterations at p50 on the wall clip against 5 on the static clip.
  Candidates are the patches' sharpness against the frame (all level 0, seen
  at about half scale: the tracker's own notes) and the two-phase photometric
  convergence. That is a change to `alignPatch`, not a value to tune, and
  belongs after this pass.

### Results

#### Round 1 — `alignMaxIterations` (2026-09-28): no change, the cap stays 30

**Desktop** (three seeds, interleaved with the baseline; per seed in
[`2026-09-28-desktop-tuning-r1.md`](./2026-09-28-desktop-tuning-r1.md)):

| cap | `alignMs` p50 against 30: static / wall / table | wall, every frame: TRACK share, held-lock steps lost | wall, scaled schedule: TRACK share | static `jitterPx`, scaled schedule |
|---|---|---|---|---|
| 30 | 3.70–3.90 / 6.18–6.38 / 4.76–4.85 ms | 69.5%, 2 of 413 | 57.5–60.4% | 0.139–0.140 px |
| 25 | −3% / −7% / −3% | 67.4–68.0%, 4 of 401–404 | 78.8–79.4% | 0.139 px |
| 20 | −4% / −15% / −10% | 65.4–65.9%, 9 of 389–392 | 78.8–79.3% | 0.143–0.144 px |

- Neither cap was worse by the plan's rules. On the same frames, 20 cost the
  wall clip about 4 points of TRACK share and 1.8 points of held-lock steps,
  both inside their bounds. It also left 19% fewer right alignments on the
  wall clip (14,580–14,649, against 18,127–18,131): those it stops at 20
  iterations end unconverged, the price the probe named in advance.
- 25 saved 7% of `alignMs` on the wall clip, under the 10% the round needed;
  20 saved 15%, so 20 went to the device.
- The scaled schedule's TRACK share on the wall clip rose to 79% under both
  caps: the model's cheaper step fit inside the clip's 40.2 ms frame. That
  rested on the model's 20.4 ms of `acquire` + `gray`.
- **The scaled-schedule trap: that 60% → 79% is not a quality result.** A
  cheaper step skips fewer frames, so each motion between two processed
  frames is smaller and a lock survives longer; a configuration that tracks
  *worse* frame for frame can still post a higher TRACK share there. Tracking
  quality is read on the **every-frame** columns ("ef"), where both
  configurations see the same frames — and there a cap of 20 was slightly
  worse (TRACK share 69.5% → 65.4–65.9%, held-lock steps lost 2 → 9). The
  scaled schedule answers a different question, whether a cheaper step keeps
  up with the clip, and only the device settles that: here it did not (below).

**On `Tab_9_WiFi`** (eight runs, every one at its first attempt). The
round adopted nothing, and its exports are committed because this verdict
rests on them, as `2026-09-28-tab9-tuning-r1-<run>.json`:

- `baseline-static`, `baseline-wall`, `baseline-table`: tracking,
  `pinball.wnft`, the tracker's defaults (cap 30);
- `iter20-static`, `iter20-wall`, `iter20-table`: the same, with
  `?tracker=alignMaxIterations:20`;
- `stateless-static`: the stateless pipeline on the static clip, for the
  jitter ratio;
- `baseline-static-repeat`: the session's last run, the drift check.

| clip | `trackStepMs` p50 / p95, 30 → 20 | TRACK share | held-lock steps lost | first steps confirmed | lock losses, 30 → 20 |
|---|---|---|---|---|---|
| static | 12.1 / 22.1 → 11.7 / 20.7 (−3.3%) | 100% → 100% | 0 of 299 → 0 of 299 | — | none |
| wall | 20.5 / 25.1 → 17.1 / 19.8 (−16.6%) | 48% → 47% | 15 of 145 → 15 of 141 | 17 of 119 → 18 of 123 | too-few-patches 93 → 110, poor-fit 9 → 5, fit-failed 8 → 1, no-prediction 8 → 7, too-many-outliers 1 → 0 |
| table | 18.4 / 25.9 → 16.4 / 24.3 (−10.9%) | 76% → 77% | 12 of 227 → 10 of 229 | 14 of 59 → 13 of 58 | too-few-patches 41 → 49, poor-fit 19 → 9 |

- **Validity:** all 1–7 hold. Every export is Android and `Tab_9_WiFi`, 300
  frames with 63–139 ticks beyond them, 1–3 loop wraps, a clock of 0.1 ms,
  the target's SHA-256 `4af6a7fb…`, and the cap the run planned. The static
  baseline's repeat, the session's last run, gave the same `trackStepMs` p50,
  12.1 ms, and `spreadPx` was 0.87–0.99 px on every static run.
- **Static jitter**, aligned against the stateless run: 0.142 px tracked at
  30 (÷ 3.00), 0.137 at 20 (÷ 3.18), and 0.153 at 30 again on the repeat
  (÷ 2.69).
- **Not worse:** on every clip every figure stayed inside its bound; on the
  table clip every lock figure improved slightly.
- **Not better:** the step fell 16.6% and 10.9% on the moving clips, but 3.3%
  on the static clip, where only 5% of patches reach the cap. The plan asks
  for 10% on every clip, so the verdict is **no change**, as the plan
  predicted.
- **The regime did not cross on the device.** `acquire` on the wall clip was
  25.2–25.8 ms today (21.9 on 2026-09-26, 20.4 in the model), so even the
  17.1 ms step left a TRACK tick at about 44 ms, over the clip's 40.2 ms
  frame, and TRACK share stayed at 47–48%.

**What the round shows for the rest of the pass:**

- **The cap is a real lever on the moving clips,** 11–17% of the step,
  whose price the probe named in advance: right alignments cut short. The
  plan's every-clip rule declines it because the static clip cannot pay it
  back. Whether a saving confined to moving footage should count is a
  question about the rule, not the measurement, and it is not reopened here.
- **The jitter bound is inside the session's own noise.** The two static
  baselines of this session differed by 7% in aligned `jitterPx` (0.142 and
  0.153), against the 1.3% the plan took from 2026-09-26. A 5% bound would
  have called the baseline worse than itself. Every later round's jitter
  verdict needs a bound set against this session-to-session spread, before
  it is read.

#### Round 2 — patch count (2026-09-29): 48 patches pass, 32 do not

**Desktop** (five targets, three seeds, interleaved; per seed in
[`2026-09-29-desktop-tuning-r2.md`](./2026-09-29-desktop-tuning-r2.md)),
read on the every-frame columns, against today's 64 patches:

| target | step p50, static / wall / table | wall: TRACK share, held-lock steps lost | static `jitterPx` | right alignments the gate refused, static / wall / table |
|---|---|---|---|---|
| 64, 54 px (today) | 4.3–4.6 / 6.6–7.6 / 5.5–6.3 ms | 69.5%, 2 of 413 | 0.131 | 3.5% / 8.4% / 10.1% |
| 48, 62 px | −11 to −24% / −30% / −30% | 67.6–68.1%, 6 of 402–405 | 0.131 | 4.4% / 6.1% / 7.4% |
| 32, 76 px | −50% / −50% / −50% | 66.9–67.3%, 4–5 of 398–400 | 0.135–0.136 | 9.8% / 10.7% / 15.8% |
| 32, 54 px (control) | −45% / −48% / −44% | **59.9–60.6%, 17 of 356–360** | 0.129–0.130 | 3.8% / 9.1% / 12.0% |
| 62, 54 px, min score 50 | no change | 69.5%, 2 of 413 | 0.132 | 3.6% / 8.6% / 10.4% |

- **The spread keeps the lock, not the number.** At 32 patches, the
  control's 54 px spacing lost 9 points of wall-clip TRACK share and four
  times the held locks; spread to 76 px, 32 patches held nearly as well as
  64. The candidates are the compiler's default spacing for their count.
- **At 32 the gate refuses almost three times the share of right alignments
  on the static clip** (9.8%, against 3.5% at 64 and 3.8% for the 54 px
  control). At a fixed count, wider spacing does choose lower-scoring
  patches: the 32 at 76 px have a minimum Shi–Tomasi score of 101 and a
  median of 406, the control's 297 and 694. **But the score does not predict
  the refusals across configurations** — today's 64 have the lowest scores
  of all (minimum 45, median 297) and the fewest refusals — so "wide spacing
  reaches weaker texture" is not an established mechanism for them. On the
  static clip, the one compared on the same frames, the refusal share has no
  clean trend with count either: 3.5% at 64, 3.6% at 62, 4.8% at 48 and 3.8%
  at 32, all at 54 px.
- **A minimum score of 50 changes nothing**: two patches drop out. That arm
  did not bind, so it did not test what it was meant to; the next paragraph
  does.

**A minimum score is the patch budget, at a fixed spacing.** `selectPatches`
chooses greedily in descending score order, skipping a window too close to
one already chosen, so its choices come in descending score. A budget stops
that sequence after `Q` patches; a minimum score stops it where the scores
fall under the threshold. Both keep a prefix of the same sequence: the
min-score-50 target is today's first 62 patches, and the 54 px control
today's first 32. Checked directly: `--patch-min-score 129.48260498046875`
(today's 48th score) and `--patches 48 --patch-spacing 54` compile identical
patch tables, pixel for pixel. So the score threshold reaches no lever the
count does not: dropping the weakest patches is dropping the last ones
chosen, and it loses their coverage just as a smaller budget does. The
binding threshold, run against the adopted 48 in one session (three seeds):

| 48 patches, chosen by | step p50, static / wall / table | wall: TRACK share, held-lock steps lost | right alignments the gate refused, static / wall / table |
|---|---|---|---|
| budget, spread at 62 px | 3.1–3.3 / 4.6–4.8 / 3.6–3.9 ms | 67.6–68.1%, 6 of 402–405 | 4.4% / 6.1% / 7.4% |
| minimum score 129.48, at 54 px | 3.1–3.2 / 4.8–5.2 / 4.0–4.2 ms | 65.9–66.8%, 9–10 of 392–397 | 4.8% / 8.7% / 10.7% |

It buys no time over the adopted 48, holds the wall clip slightly worse —
against today's 64 its held-lock losses rise 1.8–2.0 points, at the plan's
2-point bound — and the gate refuses at least as large a share of its right
alignments as at 64. Higher scores did not make patches correlate better with
the frame. The arm ends on the desktop. Raising patch quality without losing
coverage would take a different selection rule, such as the best patch per
cell of a grid above a quality floor: a change to `selectPatches`, not a
value to tune.

**On `Tab_9_WiFi`** (16 runs, bracketed as the plan now requires; per clip:
baseline, 48, baseline, 32, baseline; one stateless static run). Committed as
`2026-09-29-tab9-tuning-r2-<run>.json`, since this verdict rests on them. The
session stopped once, 18 minutes in, when the tablet locked itself; the
static clip's six runs were complete, the driver was stopped before the wall
runs could fail again, and it resumed at the first wall run after the tablet
was unlocked, so every clip's block of runs is contiguous.

| clip | baselines' step p50 | 48 patches: step p50, against the two brackets | 32 patches: step p50, against the two brackets |
|---|---|---|---|
| static | 12.2 / 12.2 / 12.1 ms | 9.6 ms (−21.3%, −21.3%) | 6.1 ms (−50.0%, −49.6%) |
| wall | 20.9 / 20.3 / 19.6 ms | 14.8 ms (−29.2%, −27.1%) | 9.5 ms (−53.2%, −51.5%) |
| table | 18.0 / 18.3 / 18.0 ms | 13.6 ms (−24.4%, −25.7%) | 8.7 ms (−52.5%, −51.7%) |

| clip | 48 patches, against the two brackets | 32 patches, against the two brackets |
|---|---|---|
| static | TRACK 100%, 0 held locks lost; `jitterPx` 0.144 against 0.160 and 0.167 (−10.0%, −13.8%), ratio 3.48 | TRACK 100%, 0 lost; `jitterPx` 0.157 against 0.167 and 0.164 (−6.0%, −4.3%), ratio 3.08 |
| wall | TRACK 56.7% (+8.7, +7.0 pts); held lost 7.6% (−4.9, −3.8 pts); first confirmed 13.2% (−3.5, −2.6 pts) | TRACK 45.0% (−4.7, −3.7 pts); **held lost 17.8% (+6.3, +6.1 pts)**; first confirmed 18.5% (+2.7, +4.2 pts) |
| table | TRACK 78.3% (+10.3, +2.7 pts); held lost 3.4% (−4.4, −1.4 pts); first confirmed 22.9% (−1.1, −2.1 pts) | TRACK 77.7% (+2.0, +7.0 pts); held lost 3.0% (−1.9, −3.1 pts); first confirmed 18.9% (−6.1, −3.7 pts) |

- **Validity:** every export is Android and `Tab_9_WiFi`, 300 frames, the
  planned target by file and SHA-256 (`9e8eb486…` for 48, `97874170…` for
  32, `4af6a7fb…` for the baseline). Consecutive baselines of each clip
  differ in step p50 by 0.0–3.4%, under the 10% that would make the session
  inconclusive; `acquire` held within 2 ms per clip.
- **48 patches: better.** Faster by 21–29% against both brackets on every
  clip, and not worse on any rule. Static jitter fell against both brackets.
- **32 patches: worse.** Twice as fast, but on the wall clip held-lock losses
  rose by more than 2 points of held steps against both brackets (17.8%
  against 11.5% and 11.7%). The table clip's first steps confirmed fell 6.1
  and 3.7 points, past 5 against one bracket only, so not counted.
- **Why 32 fails, from its losses, not from texture.** Of the 26 held steps
  32 lost on the wall clip (loop wraps included), 24 were `too-few-patches`,
  every one with the whole target in view — 0 patches culled on all 24 — and a median
  of 7 patches surviving alignment and the gate, one under
  `minTrackedPatches` (8). The three baselines lost 18–20, of which 8–13 were
  `too-few-patches`, with 5–6 of 64 surviving. On a hard step a similar
  small fraction of the patches survives whatever the count, and at 32 that
  fraction falls under the fixed minimum more often. That is a count effect
  against `minTrackedPatches`, which round 4 tunes. The desktop's
  every-frame runs did not show it (held-lock losses 4–5 of about 400): with
  every frame processed, the motion between two steps is small. On the
  tablet every wall-clip run, 32 patches included, stepped two frames apart
  at the median (7–14% of steps one frame apart), so each step met twice the
  motion. The scaled schedule predicted that 32 would keep up with the clip;
  it assumed round 1's 20.4 ms of `acquire` and `gray` there, and the tablet
  took 25–26 ms of `acquire` alone.
- **What the device's lock figures are, and are not.** On the tablet the
  step's speed also decides how many frames are skipped (round 1's
  scaled-schedule trap), so 48's gains on the moving clips — wall TRACK share
  +7 to +9 points, fewer held locks lost — come mostly from keeping up better,
  not from tracking better. Frame for frame, on the desktop's every-frame
  runs, 48 is slightly worse on the wall clip (TRACK 69.5% → 67.6–68.1%, held
  locks lost 2 → 6 of about 405). Both readings are inside the plan's bounds,
  and the device's is the one a user sees.

**ADR-0001 point 5 is read at p95**, and so is this table (the same runs and
brackets):

| clip | baselines' `trackStepMs` p95 | 48 patches: p95, against the two brackets | 32 patches: p95, against the two brackets |
|---|---|---|---|
| static | 21.2 / 21.6 / 20.7 ms | 15.4 ms (−27.4%, −28.7%) | 11.8 ms (−45.4%, −43.0%) |
| wall | 25.6 / 25.4 / 24.9 ms | 18.9 ms (−26.2%, −25.6%) | 12.0 ms (−52.8%, −51.8%) |
| table | 26.0 / 26.6 / 27.6 ms | 19.8 ms (−23.8%, −25.6%) | 11.9 ms (−55.3%, −56.9%) |

At 48 patches the tracking step's p95 is 15.4–19.8 ms, still 1.9–2.5× point
5's 8 ms. Even 32, which fails on the lock, stays at 11.8–12.0 ms, 1.5×.

**One patch of the 48 is from level 1.** The adopted target has 47 level-0
patches and one level-1 patch (the 64 had none): 62 px spacing pushes the
selection far enough down the list that a level-1 window wins a place. It
changed nothing measurable here — the tablet built one frame level on every
TRACK frame of every 48-patch run, `pyramidMs` p95 0.1 ms, since on these
paths the target is seen below the level-1 patch's scale too — but the
committed target now depends on the pyramid filter behind its level images,
which the format specification leaves open (Q11, #71).

**Verdict: 48 patches, at the compiler's default spacing (62 px), is better
by the plan's rules; 32 is worse.** Adopted by @kalwalt: `compile-target`'s
default budget becomes 48, in its own commit after this one.

#### Round 4 — `minTrackedPatches` (2026-09-29): no adoption, and no device session

**Verdict: the round ends without an adoption and without a session on the
device. `minTrackedPatches` stays 8.** Decided by @kalwalt on the desktop's
evidence, for a reason that is a rule of this plan and the precedent for any
later round that ends on the desktop: **a device run can confirm an adoption;
it cannot rescue a configuration the ground truth rejected** ("What every
round is judged on"). The tablet measures time and lock; only the tracker's
synthetic suites know the true pose. Here the ground truth rejected every
lower minimum (below), so there was no adoption for the device to confirm,
and a tablet run could only have timed configurations already refused — a
better time does not redeem a wrong pose.

Evidence in
[`2026-09-29-desktop-tuning-r4.md`](./2026-09-29-desktop-tuning-r4.md):
ground truth from the tracker's synthetic sequences and its perturbation
sweep (1,370 single steps per patch set and minimum), and the bundled clips
replayed at three seeds.

**Minimum 7 shows a correctness signal, so by the amended rule the round
stopped at 7.**

- **Lowering the minimum won no right fit.** In the sweep, right fits stayed
  at 787 (M2's 64 patches), 788 (the adopted 48) and 753 (32) at 8, 7 and 6.
  What the lower minimum let through were only fits on fewer than 8 inliers,
  and **every one of them was wrong** by the suite's 0.5 px: at 7, six on the
  64 patches, three of them 7.4–9.6 px off, and one on the 48 patches, 1.2 px
  off; at 6, besides those, 10.8 px (64), 17.5 px (48) and 11.5 px (32). The
  other steps it stopped refusing for `too-few-patches` were refused a rule
  later instead (`fit-failed`, `poor-fit`).
- **On the clips, such fits are rare and looked right.** Fits on 7 inliers
  were 0–2 of about 400 tracked frames per wall-clip run and none on the static
  and table clips; the two built on exactly 7 inliers (48 and 32 patches)
  landed within 1.6–3.7 px of the detection the minimum-8 run made on the same
  frame, moving smoothly with their neighbours. TRACK share on the wall clip
  rose 0.4–1.2 points (48) and 0.1–0.5 (32), and nowhere else; the step's
  cost does not change. The one "gross-pose signature" in the grid, the table
  clip's `spreadPx` 32 → 128 px at 48 patches, minimum 6, seed 2, comes from
  detections, not from the admitted fit: skipping one detection shifted the
  seeded RANSAC draws of every later one, and the run returned different
  wrong detections (corners at (3331, 4065), (−1243, 535)).
- **Refusing a step does not mean returning no pose.** A refused step is
  detected again on the same frame, and on a target half out of the frame the
  detection can be far off: at 32 patches, minimum 8, leave-and-return frames
  36–38 returned detections 58, 441 and 2,156 px off the truth (RMS), where
  minimum 7 tracked them about 3 px off (1.1–1.2 px in view). The minimum
  trades a fit that may be wrong for a detection that may be wrong; on the
  sweep, where no detection follows, only the first half shows.

**Two findings about configurations already decided:**

- **32 patches accepts a wrong pose at every minimum.** On the velocity-5
  sequence, frame 7, fully in view, it tracked 9.1 px off the truth (20.6 px
  at the worst point) on 10 inliers of 14 correspondences: #66's pattern, a
  handful of patches agreeing on the wrong place, which no minimum up to 10
  would refuse. So round 2's rejection of 32 has a correctness basis besides
  the threshold, and lowering the threshold cannot make 32 adoptable.
- **The adopted 48 extrapolates worse than M2's 64 as a target leaves the
  frame.** On leave-and-return frames 36–38, with 9–11 inliers left, its
  poses are 3.0–3.4 px RMS off over the whole target (8.2 px at the far
  point), where 64 patches were 0.7–1.2 (2.5); the part still in view is
  registered within 0.34–0.36 px (0.72 at worst), against 0.10–0.24. That
  breaks the bound `tracker_state_machine.test.ts` pins for M2 (1.5 px RMS,
  3 px at worst), which CI does not see because the suite's fixture stays at
  64 patches by design. Round 2 judged 48 on the tablet's lock and jitter,
  which cannot see this. Not a gross pose — the visible part is sub-pixel —
  but a degradation the adoption did not measure, recorded here.

**Per target:** on the adopted 48, 7 buys about a point of TRACK share on
one clip and no time, and admits the class of fit the ground truth shows to
be wrong; on 32, 7 cannot address the wrong pose above, whatever it does to
the lock on the tablet. Nor was 32 at minimum 7 run on the tablet for
knowledge: 32 accepts a 9.1 px pose on 10 inliers, so no minimum up to 10
refuses it, and no setting of the threshold makes 32 adoptable — the
knowledge that run would have bought is already in hand. No exports were
added.

**The round's result is the extrapolation finding**, and what it changed:

- **The fixture rule is completed, not reversed.** The tracking suites keep
  their 64-patch fixture, independent of compile-target's defaults, and the
  shipped configuration now has ground-truth tests of its own, which decode
  the committed `examples/targets/pinball.wnft`: the camera-path sequences in
  `tracker_state_machine.test.ts` (states, and pose errors over the whole
  target and in view) and the perturbation sweep in
  `tracking/track_frame.test.ts` (no wrong fit, 788 right, on five renders,
  at the tracker's own defaults). They are the tests a change to a default is
  meant to move: each was checked to fail on M2's 64-patch target and on
  round 2's 32, and the sweep to fail with `DEFAULT_MIN_TRACKED_PATCHES`
  lowered to 7 — which is why it covers five renders, not the suite's one,
  where minimum 7 admits nothing.
- **Round 2's adoption stands** (in view the error is unchanged, the time gain
  large and measured, the degradation second order), and its `CHANGELOG.md`
  line now says what it cost: "without losing lock or steadiness" held on the
  clips, and the extrapolation is stated beside it, with the single-step
  ground truth on which 48 patches do better than 64 (no wrong fit accepted,
  against 24 of 1,370).
- **#89**: a best-patch-per-grid-cell selection rule, for better patches
  without losing coverage — round 2's reason (a minimum score is the budget
  at a fixed spacing) and round 4's (coverage degrades as the count falls).
- **Round 3's judging is amended** to use the ground truth and report
  coverage (above).

#### Round 3 — patch size (2026-09-29): no adoption, and no device session

**Verdict: the round ends without an adoption and without a session on the
device. `patchSize` stays 16 × 16.** Decided by @kalwalt on the desktop's
evidence, on the rule round 4's close set as the precedent for a round that
ends on the desktop: **a device run can confirm an adoption; it cannot
rescue a configuration the ground truth rejected** ("What every round is
judged on"). Neither size is an adoption to confirm. 24 × 24 fails the
round's own rule before anything else is read: that rule counts a
configuration better only if its step is faster, and 24 × 24's is 76–110%
slower. 12 × 12, which is faster, is refused on ground truth and is worse on
the clips, on evidence of its own. A tablet run could only have timed
configurations already refused.

Evidence in
[`2026-09-29-desktop-tuning-r3.md`](./2026-09-29-desktop-tuning-r3.md):
ground truth from the synthetic suites at the tracker's defaults — the
perturbation sweep, the alignment's basin per patch and the camera-path
sequences — and the bundled clips replayed at three seeds. The method checks
against `src/tracker.ts`: on M2's fixture it reproduces the basin recorded
there to the percent (84% and 68% converging from 2 and 3 px off; 78% and
61% within 0.5 px).

**12 × 12 — faster, and refused on what it does to the pose and the lock.**

- **In view and coverage:** on leave-and-return the part in view is off by
  up to 0.87 px RMS (2.2 px at a point), past 1.25 times the shipped 0.36 —
  a rejection on ground truth by itself — and **12 × 12 extrapolates worse
  than 16 × 16 as a target leaves the frame**: up to 5.0 px RMS over the
  whole target (11.0 px at the far point), against 3.4 (8.2), 1.49 times.
  **12 × 12 is faster and loses coverage, and a size that is faster and
  loses coverage is not an improvement.**
- **The basin and the sweep:** 71% of alignments right from 2 px off and 52%
  from 3, against 80% and 65%; right fits fall from 788 to 690, on every
  kind of prediction (597 shifts, 56 rolls and 37 scales recovered, against
  650, 75 and 63). The sweep also accepts one wrong fit, 7.4 px off. By the
  round's amended rule that rejects 12 × 12 as well, but the in-view error
  above does so on its own; and the fit is of the kind below, which the
  smaller size shares with the larger and with M2's 64 patches — not a
  property of small patches.
- **The clips:** the step is 32–44% cheaper, seed for seed (0.55–0.68 times
  the cost per patch). But on the wall clip, frame for frame, TRACK share
  falls from 67.6–68.1% to 55.9–57.2% and held-lock losses rise from 1.5% to
  about 10% of held steps — both past their bounds; static `jitterPx` rises
  from 0.131 to 0.152 px (+16%); and the gate refuses 8.4 / 10.1 / 14.0% of
  right alignments (static / wall / table), against 4.4 / 6.1 / 7.4% — past
  the round's 2-point bound on every clip.

**24 × 24 — not better by the round's own rule, which asks for a faster
step.**

- **The rule decides it first.** A configuration is better only if
  `trackStepMs` p50 falls at least 10% on every clip ("What every round is
  judged on"), and 24 × 24's step is 76–110% dearer, seed for seed (1.8–2.2
  times the cost per patch). The prediction recorded as much before anything
  ran — 24 "cannot be adopted however it performs" — so nothing measured
  after could make it adoptable, and whether a lock win at a higher cost
  should count is moot for this round.
- **What it does otherwise, recorded for what it shows:** frame for frame it
  is the more robust size. Its basin is wider (86% of alignments right from
  2 px off, 72% from 3); the sweep's right fits rise to 802 (roll 89 of 120,
  against 75); the gate refuses fewer right alignments; its coverage is
  better, 2.9 px RMS over the whole target (7.1 at the far point) against
  3.4 (8.2), 0.28 px in view; and on the wall clip it holds the lock slightly
  better, TRACK share 69.0–70.5% against 67.6–68.1%, held-lock losses 3–4
  against 6 of about 410. But on the schedule that models the tablet's frame
  skipping, its wall TRACK share falls to 57.3–61.2% against 76.2–78.4%: a
  step twice as long skips more frames, and the robustness does not survive
  the cost.
- **Its wrong fits are a finding, not the reason.** The sweep accepts three:
  two gross, 6.1 and 7.7 px off, and one 0.505 px off — 0.005 px past the
  suite's 0.5 px line, from 5° of roll, on a residual of 0.275 px: a fit at
  the line that defines "wrong", not a wrong pose. By the letter of the
  round's amended rule they would reject 24 × 24 as well; but the rule above
  rejected it before they were read, and the gross two are not a property of
  large patches. They are the kind below.

**The gross wrong fits belong to the residual limit, not to the patch
size.** Both sizes' come from one prediction, the sweep's `scale /1.08`: a
prediction 1.08 times too small, as when the target grows by that factor in
one step. They rest on 9–10 inliers, with residuals of 0.589–0.599 px, just
under `maxFitRms` (0.6 px). Run again with the limit lifted, the same sweep
shows where every patch set's fits fall against it (the record, "The
residual limit's margin"):

| patch set | right fits: largest residual | gross wrong fits the limit accepts | nearest wrong fit it refuses |
|---|---|---|---|
| M2: 64 of 16 × 16 | 0.370 px | 8, 7.1–9.4 px off, at 0.42–0.56 px, from the target shrinking by 1.10–1.12 | 0.617 px |
| 48 of 12 × 12 | 0.468 px | 1, 7.4 px off, at 0.589 px, growing by 1.08 | 0.612 px |
| 48 of 16 × 16, shipped | 0.391 px | none | 0.680 px |
| 48 of 24 × 24 | 0.376 px | 2, 6.1 and 7.7 px off, at 0.598–0.599 px, growing by 1.08 | 0.605 px |

So a gross wrong fit from a single-step change of scale is accepted by the
smaller size, by the larger, and by M2's 64 patches of 16 × 16; where a
patch set's wrong fits happen to land against a fixed limit decides it, and
at 24 × 24 the limit cuts through them — accepted at 0.598–0.599 px, refused
from 0.605. The shipped set tracks those three `scale /1.08` steps right
(0.19–0.30 px off) and keeps its nearest wrong fit 0.080 px above the limit,
its largest right residual 0.209 below: a margin measured on this target and
this patch set, which nothing in the judgement guarantees for the next. That
is what round 3 sends onward:
[#92](https://github.com/webarkit/webarkit/issues/92), the residual limit on
a single-step change of scale.

**The prediction, against the outcome.** Part of the round's result, not an
appendix: it was written before anything ran (the plan, above), and of its
fifteen lines six missed and one held only in part. The misses mark where
the pass's picture of the tracker was wrong: the smaller window loses
correlation in its tail, not its median; it loses coverage rather than
holding it by staying in view longer; the larger window's wider basin does
not reach 5 px/frame, does not lose rolls to distortion, and does not drop
the lock sooner as the target leaves; and the gross wrong fits came from
the residual limit, which the prediction did not consider.

| predicted | measured | held? |
|---|---|---|
| 12: cost per patch 0.6–0.75×, step 25–40% cheaper | 0.55–0.68×, 32–44% cheaper | yes, a little cheaper than predicted |
| 12: the gate refuses 2–6 points more of right alignments, past 2 on a clip | +4.0 / +4.0 / +6.6 points, past 2 on every clip | yes |
| 12: right alignments' ZNCC median 0.02–0.05 lower | the median moved −0.017 / +0.015 / +0.003; the tail fell (p5 0.56 / 0.51 / 0.43 against 0.61 / 0.57 / 0.53) | no: the tail, not the median |
| 12: narrower basin, fewer right fits in the sweep | 71% / 52% right from 2 / 3 px against 80% / 65%; 690 right against 788 | yes |
| 12: at least one wrong fit in the sweep | one, 7.4 px | yes |
| 12: whole-target error within ±25% of 16's | 1.49 times, and worse in view too | no: it loses coverage |
| 24: cost per patch 1.8–2.3×, step 80–125% dearer | 1.8–2.2×, 76–110% dearer | yes, one seed just under |
| 24: the gate's refusals down, to about 2–4% on the moving clips | down, but to 5.9% and 6.1% | partly |
| 24: wider basin, more right fits | 86% / 72% right from 2 / 3 px; 802 right | yes |
| 24: the velocity-5 sequence tracked | re-detected from 5 px/frame, as 16 does | no |
| 24: roll and scale predictions recover less | roll recovered more (89 against 75), scale the same | no |
| 24: the lock dropped a frame or two earlier on leave-and-return | same frame; coverage better (0.85 times) | no |
| 24: gains frame for frame turn into losses where frames are skipped | wall TRACK share 57–61% on the modelled schedule against 76–78% | yes, as modelled |
| 24: no wrong fit implied | three: two gross, from the target growing by 1.08 in one step, and one 0.505 px off, from 5° of roll | no |
| Neither adopted | neither adoptable | yes |

#### The pass (2026-09-29): not tunable above the contract

**The pass closes with one adoption, and a result: the tracking step is not
tunable above the contract.** One round of four found a real gain — round
2's 48 patches, adopted, which cut the tablet's `trackStepMs` 21–29% at p50
and 24–29% at p95. The other three showed, with evidence rather than
impression, that the knobs they own have no margin the plan's rules can
take: the iteration cap buys 11–17% of the step on moving footage by
cutting right alignments short, and 3% on the static clip (round 1); a
lower lock minimum wins no right fit, and every fit it admits is wrong
(round 4); patch size moves the cost with the window's area and robustness
the other way, so the cheaper size loses coverage and lock, and the dearer
one costs twice the step — which, on the schedule that models the tablet's
frame skipping, costs lock again (round 3).
Round 5, the alignment tolerance, did not run: by the pass's stopping rule,
rounds 4 and 3 finding nothing adoptable ends the pass, so its lever is the
one this result does not cover (below).

**The step stays at 1.9–2.5 times ADR-0001 point 5's threshold, and the pass
says why.** After it, `trackStepMs` p95 is 15.4 / 18.9 / 19.8 ms on
`Tab_9_WiFi` (static / wall / table), against 8 ms. The step is patch
alignment — 94–98% of it on the reference device (2026-09-26) — and the
pass measured what sets its cost: how many patches (the cost close to
linear in them, round 2), how large (close to linear in their area, round
3), and how many iterations each may take (round 1). Only the count had
margin the plan's rules could take, and it is spent: pushed past its limit,
to 32 patches, which lose the lock, the step is still 11.8–12.0 ms at p95,
1.5 times the threshold. What is left is the work itself — aligning each
patch, pixel by pixel — at the speed the JavaScript engine does it, which no
parameter changes: the cost is there, not in a parameter the pass tuned.
One lever is left unmeasured, and is named so that nothing here is read as
covering it: the alignment tolerance, round 5's, sets how many iterations a
converging patch spends, and patches that stop before the cap spend 80% of
the static clip's iterations and 47–59% of the moving clips' (round 1's
table, at 64 patches).

**For ADR-0001 point 5.** Its tracker-side condition — tracker-side compute
in the tracking state above 8 ms per frame at p95 — was met on 2026-09-26
and is met still; the port also requires that "moving individual steps into
the backend (point 3) has not brought it back under the threshold". This
pass is the measured companion to that requirement: **tuning above the
contract has not brought the tracking step back under 8 ms at p95 either —
after the pass it is 15.4–19.8 ms on the reference device, 1.9–2.5 times the
threshold, and the one default that moved it, 48 patches, is spent.** It
covers the parameters the pass measured, not the alignment tolerance
(above). The requirement itself is untested: no step has moved into a
backend. `alignPatches`
([#84](https://github.com/webarkit/webarkit/issues/84)) waited on this pass,
and waits still on a non-JS backend
([#9](https://github.com/webarkit/webarkit/issues/9)). Writing any of this
into the ADR is a decision about the ADR, taken apart from this pass ("What
this plan does not test").

**What "not tunable" leaves open.** It says that no setting brings the step
under; it does not say that no change to the tracker could. The pass sent
three changes onward, each above the contract and none a value to set: an
early abandon for patches that are not converging
([#87](https://github.com/webarkit/webarkit/issues/87), round 1); patches
selected per grid cell, for quality without losing coverage
([#89](https://github.com/webarkit/webarkit/issues/89), round 4); and the
residual limit on a single-step change of scale
([#92](https://github.com/webarkit/webarkit/issues/92), round 3), a question
of correctness rather than cost. A fourth, recorded without an issue, is
round 1's: why right alignments converge slowly on moving footage ("What
this plan does not test").

## 2026-09-29 — M3: detection off the frame, measured

A measurement plan, written down **before** any of its runs, as the M2 plan
and the tuning pass were. M3 is "detection off the frame", and
[#78](https://github.com/webarkit/webarkit/pull/78) landed its mechanism: the
detection pipeline as two pure functions (`prepareDetection`,
`detectTarget`) and a tracker that consumes a detection computed elsewhere
(`externalDetection`). What M3 has never measured is how much time that
takes off the frame loop. The package owns no worker (ADR-0001 point 7), so
the application grows one — in `examples/`, never in `packages/nft-tracker`,
which nothing in this plan changes. The comparison is the synchronous
tracking mode in the same session, on the adopted 48-patch target, bracketed
as the tuning rounds were.

**M3 buys frame time, not re-acquisition latency** — which its predictions,
as corrected before the pre-flight ran (below), make plain: unlocked frames
drop from 107.4 ms (wall) and 140.4 ms (table) of `total` to about their
acquisition, and lock quality holds. M3 is not measured as a re-acquisition
improvement, and is not to be read as one.

### What the synchronous mode spends on detection

Round 2's tablet runs of the adopted target (`Tab_9_WiFi`, synchronous
tracking mode, 300 frames each; the committed
`2026-09-29-tab9-tuning-r2-p48-s16-<clip>.json`):

| clip | detection's share of the loop | detection per unlocked frame, p50 / p95 | `total` p50 / p95: all frames; TRACK; unlocked | lock: processed frames / video time | first steps confirmed | held locks lost |
|---|---|---|---|---|---|---|
| static | 0% after the first lock | — | 52.4 / 58.7 ms; the same; — | 100% / 100% | — | 0 of 299 |
| wall | 40.5% | 68.6 / 97.6 ms | 48.2 / 136.7; 42.1 / 51.3; 107.4 / 150.5 ms | 54.3% / 39.1% | 14 of 106 | 13 of 170 |
| table | 22.1% | 79.5 / 84.8 ms | 63.1 / 149.4; 61.5 / 71.1; 140.4 / 157.8 ms | 79.6% / 64.3% | 11 of 48 | 8 of 234 |

Detection is the pipeline's stages — `detect`, `describe`, `match`,
`filterMatches`, `estimateHomography` — on the frames that ran it, and its
share is their sum over the sum of the loop's `total`. "Unlocked" is every
frame that is not TRACK. The lock is read over each run's whole loops (two
on either moving clip): per processed frame, and by video time, which is
`trackTimeShare`, defined below. While it detects, the synchronous loop skips the frames that
go by: after a frame that detected, the next processed frame comes 120 ms of
video later on the wall clip and 133 ms on the table clip, at the median.
After one whose detection found the target — the frame the first tracking
step follows — it comes 160.5 ms later on the wall clip, and 133.3 or 166.7
ms on the table clip, whose 48 such frames split evenly between the two, so
a detection's first tracking step already meets that much motion.

### The policy

Approved by @kalwalt before any code (2026-09-29). The mechanism is #78's;
what the application decides is this:

1. **A detection starts only when the tracker says `needsDetection`.** In
   external mode the tracker says it on every frame that ends without a
   lock: one given no detection, and one that refused the detection it was
   given.
2. **At most one detection is in flight.** A request that arrives while one
   runs is dropped, not queued: a queued frame would be older than the one
   available when the worker frees up. A result is held and handed to the
   next `process` call; if that call refuses it, the same call asks again
   and the page posts that very frame, so during an unlocked stretch the
   worker idles only from a result's arrival until the next processed frame
   has been acquired and has refused it — about 50 ms at round 2's medians,
   against the 70–80 ms a detection takes. With
   one in flight the accounting is exact: every request ends in exactly one
   consumption, or at Stop.
3. **The page sends the frame that asked**: its grey pixels, in the buffer
   the acquisition allocated for that frame alone, are transferred, not
   copied, stamped with that frame's start on the main thread's clock, so
   `detectionLatencyMs` is measured on one clock.
4. **Stale results are handed in, never filtered.** The tracker's
   confirming step is the check (#78: no staleness limit). The page counts
   what became of each detection: its first step confirmed; refused as
   stale (`"unconfirmed"`, per `trackLoss`); failed (the detection's own
   reason); ignored (handed in while a lock held — 0 is expected under this
   policy, and anything else is a defect); discarded (arrived after Stop).

**Why the page never detects speculatively.** Recorded here so that it is
not reopened without new evidence. Speculation gains no freshness. Take the
frame at which a held lock is lost, and let T be a detection's duration.
Under speculation, the detection in flight at the loss started, say, half a
detection earlier, at −0.5T, and finishes at +0.5T: its frame is 0.5T old at
the loss and 1.0T old when it is consumed. Under on-demand, the detection
starts at the loss and finishes at +1.0T: its frame is 0 old at the loss and
1.0T old when consumed. In both cases the pose handed to the confirming step
is one detection time old at the moment of consumption. Speculation only
shifts when the attempt happens, and every attempt faces the same first-step
odds round 2 measured on the tablet: 14 of 106 first steps confirmed on the
wall clip (13%), 11 of 48 on the table clip (23%). What it does change is
that the worker is never idle, so it competes for cores with exactly the
tracking frames this milestone exists to protect. The argument is
structural, not empirical, so no measurement is spent on it: speculation is
neither modelled on the desktop nor run on the device.

### The instrument

- **A module worker under `examples/`**, bundled at build time. A module
  worker does not read the page's import map — checked in headless Chrome
  153 on the desktop: a module worker's import of a bare specifier the page
  maps fails, a relative import loads — and `cv-backend-jsfeatnext`'s build
  imports `@webarkit/jsfeat-next` and `@webarkit/cv-backend-spec` by name.
  esbuild bundles the worker's source from `examples/js/` into
  `examples/dist/` (git-ignored, as the packages' `dist/` are), so every
  module is resolved at build time and nothing is resolved at run time
  inside the measured thread. esbuild is pinned to an exact version, with no
  caret, as prettier is; `npm run build` runs the bundling step explicitly
  after the three packages, whose `dist/` it reads.
- **The page** runs it with `?detection=worker`, in tracking mode only;
  `sync`, the default, stays: it is the baseline. The page hands the worker
  the same target bytes it decoded and the detection options it runs; the
  worker decodes them, builds its own backend and `prepareDetection`, and
  reports `ready` with the target's SHA-256. Start waits for `ready`; a
  worker that fails refuses Start with its error — never a silent fall back
  to `sync` under a URL that asked for the worker.
- **The worker** runs `detectTarget` on each frame posted, times it on its
  own clock with the stage names the page instruments, and posts back the
  detection and its timings. Worker timestamps are never subtracted from
  the main thread's: only durations cross.
- **On the main thread**, posting — transferring the frame's grey buffer to
  the worker with the job's message — is a new stage, `detectionPost`,
  inside the frame's `total`; its times are `detectionPostMs`. The handler that receives a result runs
  between frames; it is timed apart and counted with detection's time on the
  main thread.
- **The export** records the path (`sync` or `worker`), the policy, the
  worker bundle's SHA-256, and one record per detection job: when it was
  posted and for which frame, its time in the worker by stage, when it
  arrived, the handler's time, and the frame that consumed it. It also
  records the run's place in the session's order and its wall-clock start
  and end, for the thermal rule, and the run's detection accounting, which
  the page checks before it exports (below).

### What is measured, and how it is read

Each metric below is defined once in `examples/js/bench-metrics.mjs`, with
its own `DEFINITIONS` entry and tests; `trackMs`, `alignMs` and `pyramidMs`
are not redefined, and no existing definition changes meaning.

- **Detection's time, on and off the frame loop** — the number this
  milestone is about. *On the loop*: the main thread's detection-related
  time — in a synchronous run the pipeline's stages on the frames that ran
  it; in a worker run `detectionPostMs` and the result handler, each
  reported apart, so that whatever share of the loop detection still takes
  is attributed, not only bounded — as a share of the loop's time and in ms
  per second of video. *Off the loop*: the worker's pipeline time per job,
  p50 / p95, and in ms per second of video.
- **Frame time**: `total` p50 / p95 over all frames, TRACK frames and
  unlocked frames; `acquire` and `gray` as now; `detectionPostMs` p50 / p95
  over the frames that posted; and `trackStepMs`, unchanged.
- **Detection latency**: **`detectionPostToArrivalMs`**, per job, the
  result's arrival minus its post, both on the main thread's clock — the
  latency the replay models and the scope rule reads; the tracker's
  `detectionLatencyMs` on each consuming frame and the processed frames it
  spanned; and, by one rule for both
  modes, each detection lock's **first-step latency** — main-thread ms, video
  ms and processed frames from the detected frame to the frame of its first
  tracking step (in a synchronous run, the next frame).
- **Detections by outcome**: every detection the tracker used — its own
  (`detectionUse: "internal"`) or one handed in (`"consumed"`) — failed, per
  reason, or locked, with its first step confirmed or refused per
  `trackLoss`: the stale refusals. Worker runs add ignored and discarded.
- **`trackFramesWithDetectionInFlight`**: TRACK frames whose `process` ran
  while a worker detection was in flight — 0 by construction under this
  policy, so it checks that the policy that ran is the one planned.
- **The accounting, asserted, not described.** Over the whole run, not the
  window: `requests` (frames whose result said `needsDetection`) =
  `consumptions` (jobs handed to `process`) + `dropped` (requests made while
  a job was in flight) + `discardedAtStop` (jobs in flight or held at Stop),
  and `ignored` = 0. The page checks both before it exports and refuses to
  export a run that fails either, with the counts in the error;
  `bench-metrics.mjs` checks them again on reading an export, the desktop
  replay asserts them on every worker run, and tests cover a balanced run
  and each way of failing.
- **Lock quality as every round reports it**, and two definitions that make
  the modes comparable:
  - **`trackTimeShare`** — the share of video time with a confirmed lock,
    read over whole loops of the clip on a fixed grid of media time, so that
    every schedule is read over the same video and at the same resolution,
    rather than over its own and at its own. A run starts at the clip's
    first frame, and media time is unwrapped onto one timeline: loop *k*
    covers [*k*·D, (*k* + 1)·D), D being the clip's duration, so loop 0 is
    the run's first pass, a warm-up that is not counted, and loops 1 to 4
    are counted. The grid is fixed to media time — bin *j* of loop *k* starts
    at *k*·D + *j*·10 ms — and each bin takes the state of the most recent
    processed frame at or before its start, holding across a wrap, so a
    loop's edges are closed (loop 1's first bins take the warm-up's last
    frame). A run records at least one frame of loop 5, which closes loop 4.
    TRACK bins ÷ all bins. A lock is a confirmed TRACK: a DETECT frame's pose is an
    unconfirmed detection and counts as no lock, which charges the
    synchronous mode's detection the video time it takes, as the worker's is
    charged. Reported with its bin size and the loops counted, and per loop,
    beside `trackShare`, never instead of it: the gap between the two —
    54.3% of processed frames against 39.1% of video time over the same two
    whole loops of round 2's wall run — is the evidence that the per-frame
    number depends on the schedule.
  - **`detectionLocks`** — the locks the tracker set from a detection: its
    own, on a DETECT frame, or a consumed one that succeeded, on the frame
    that consumed it; with each lock's first tracking step, the next
    frame's after the tracker's own detection and the same frame's after a
    consumed one. `n`, `confirmed` and `refused` per `trackLoss` count
    locks whose first step is in the window; `reacquisitions` counts locks
    set after an earlier frame of the window had a pose, other than on the
    first frame after a loop wrap. One rule for both modes: on a synchronous
    run it reproduces M2's `firstSteps` and `reacquisitions`, which stay in
    the export under their own definitions, and this session's synchronous
    runs publish both. The test that pins it reads the files those numbers
    were published from — the committed
    `2026-09-29-tab9-tuning-r2-p48-s16-{wall,table}.json`, whose
    `runSummary` gives `firstSteps` 14 of 106 and `reacquisitions` 104 on
    the wall clip — not a fixture. Exports older than `detectionUse` are
    read as the M2 tracker's: its own detection on every frame that is not
    TRACK.
  - **The static clip's `jitterPx`**, against a stateless run, as always.
- The detection stages' percentiles are taken over the frames that ran the
  tracker's own detection (`detectionUse: "internal"`), which in a
  synchronous run are the frames that are not TRACK, as now.
- **Every row below reads the frames of the counted loops**, loops 1 to 4:
  the warm-up's first acquisition, cold, is in none of them. The one
  exception is the accounting, which covers the whole run, since a job can
  start in one loop and end in the next.

**Per processed frame, and by video time.** The worker makes unlocked frames
cheap, so the loop processes more of them, and TRACK share per processed
frame falls with no change in the lock: round 1's trap, in the other
direction. Predicted at unchanged lock time: about 28% of processed frames
on the wall clip (20–36%), against 54.3%, and about 64% on the table clip
(56–72%), against 79.6% (round 2's synchronous run, over its whole loops). The inputs, from round 2's synchronous run of the
adopted target: its video time with a lock over whole loops (39.1% and
64.3%); the mean video time after a TRACK frame (70.7 and 68.4 ms), unchanged
in worker mode, where no detection runs while a lock holds; and a waiting
frame's cost, `acquire` plus `gray` (26.1 + 1.6 ms on the wall clip, 49.1 +
0.9 on the table clip), rounded up to the next video frame — the wall clip
runs at 25 frames a second, so every 40.1 ms, or 45 allowing for jitter
(27–29%), and the table clip at 30, so every 66.7 to 70 ms (64–65%). The
bands are ±8 points. **This prediction is not decisive.** Its
job is to stop the per-frame number being read as a loss of quality: a miss
asks for an explanation, and does not refuse the adoption.

**Every frame, and the device schedule.** The replay's every-frame schedule
gives the synchronous tracker a detection that takes no video time: it
detects frame *i* and steps on frame *i* + 1. No device has that. On that
schedule the worker's columns measure what latency itself costs the lock,
at the modelled latency. The comparison that predicts the device is the
device schedule, on which the synchronous mode pays for detection in skipped
frames and the worker in frames spent waiting.

### The lock metric, tested before any device time

Row four of the table below decides adoption, so its metric was tested on
data already committed, before any worker code existed (2026-09-29; the
committed scripts and their figures, and the verification's findings, are in
[`2026-09-29-m3-lock-metric.md`](./2026-09-29-m3-lock-metric.md)).

**The decimation test, as registered, fails.** On the 24 committed tablet
exports of rounds 1 and 2, all synchronous, the share — then read over the
last 300 processed frames — was recomputed from every second and from every
fourth processed record. The registered rule: a move of more than a fraction
of a point makes it schedule-dependent.

| thinning | largest move on the moving clips, points |
|---|---|
| every 2nd record, from the first | 3.67 |
| every 4th record, from the first | 5.76 |
| every 4th, mean over the four starting records | +1.30 to +5.51, upward on every run |
| only frames inside a run of equal states | 0.00 on every run |

**What moves it**, established by three independent checks, each trying to
refute the reading that follows:

- Deleting a frame whose state equals the previous kept frame's cannot move
  the share — a proof, and 0.00 on every run. Uniform thinning moves it by
  dropping the frames at which the state changes, and the first and last
  frames of the window's stretches; its upward bias comes from the video
  time that follows each state (72 ms after a TRACK frame, 140 ms after an
  unlocked one), so a loss observed late is credited over long gaps and an
  acquisition observed late over short ones.
- The worker's schedule change is not of that kind. Its extra frames are
  waiting frames, on which the tracker cannot change state (`tracker.ts`: an
  unlocked frame given no detection returns before the lock is touched), and
  no detection runs while a lock holds, so TRACK frames cost what they cost
  in the synchronous mode. On the replay's modelled device schedule,
  external detection run at the synchronous mode's own latency processed
  every frame the synchronous run did, in the same state, and the share came
  out identical in both arms (wall clip, three seeds), while the per-frame
  share fell from 59.3% to 32.7%. Under this policy the worker changes the
  lock only through the latency of its detections and the cost of its TRACK
  frames.
- **The window, however, was schedule-dependent.** Over the last 300
  processed frames a worker run would cover 13–21 s of the wall clip (1.1–1.8
  loops) against 29–32 s (2.4–2.7 loops) for the synchronous mode, and a
  different part of the loop — and
  the clips' lock is far from uniform along the loop: the wall clip is 0%
  TRACK in its first four seconds in every synchronous run. With the lock
  held fixed, that coverage alone moved the share by −9 to +8 points; over
  whole loops, by nothing. Hence the definition above.

**The registered fallback is withdrawn, for a measured reason.** It would
have decided lock on the replay's every-frame schedule, where the
synchronous tracker detects frame *i* and steps on frame *i* + 1: external
detection at a latency of one frame, which no device reaches (checked on the
clips, three seeds: external detection handed in one frame later reproduces
the synchronous run exactly). Given its own device latency on that schedule,
the synchronous mode scores 49.1% of the wall clip's video time against
67.8%: the fallback would refuse the synchronous mode against itself by
18.7 points.

**The gate, decided by @kalwalt before any worker run exists:**
`trackTimeShare` on the device, as defined above — the same four whole loops
in both modes, edges closed, confirmed TRACK only — with the runs bracketed
and the wall clip deciding (the adoption rule, below). Over whole loops the
synchronous repeats of rounds 1 and 2 — the tuning pass's baseline target,
64 patches — give 35.9, 37.0, 38.5 and 36.9% on the wall clip (a
loop-to-loop standard deviation of 3.1 points, over 7 loops) and 61.5,
52.2, 60.6 and 54.4% on the table clip (4.7 points, over 10 loops). The
adopted 48-patch target has one committed wall run, whose two loops read
37.5 and 40.6%; the session's own synchronous runs, eight loops a clip,
measure its spread. The 0.4-point spread the 300-frame window gave the three wall
repeats came from their similar starting positions in the clip, not from
the tracker. Two quantities are reported against the brackets as
attribution, not as conditions that void a run, because a cost the worker
causes is a cost to the user, not a flaw in the metric: the cost of TRACK
frames — its whole distribution, the frames just before a loss included,
since those set how late a loss is observed (77 ms after them, against 72
between TRACK frames) — and held-lock losses per held step. And after the
session the replay's device schedule is run again with each mode's measured
latencies, in the replay's own terms (below): the worker's from post to
arrival, and the synchronous mode's pipeline time, both counted from the
end of the detected frame's main-thread work before them, with the replay's
acquisition replaced by the session's measured `acquire` + `gray` — so that
a difference in latency is translated into points of lock. That transfer explains a device result and
weighs in when the table clip is inconclusive; it never overrides the
device.

### The desktop pre-flight

`scripts/replay-clips.mjs --external <latencyMs>` drives external
detection on the clips, with the page's own policy
(`createDetectionPolicy`) — the fixed-latency loop of `runExternal` in
`packages/nft-tracker/test/tracker_external_detection.test.ts` runs only on
synthetic camera paths: on a frame whose result says `needsDetection`, with
nothing in flight, it detects that frame (under the run's seed) and hands
the result to the first frame processed at or after the post plus the
latency. The post comes at the end
of the frame's main-thread work before it — its acquisition, and a tracking
step if one ran and failed on that frame — and the latency counts, as it is
measured on the device, from the post to the result's arrival; requests
while one is in flight are dropped. On the device schedules a frame that
waits costs only its acquisition; the synchronous runs keep the model's
83.2 ms detection. For these runs both modes take the acquisition from
round 2's run of the adopted target (`acquire` + `gray` p50 on unlocked
frames: 27.7 ms on the wall clip, 50.0 on the table clip, and 42.2 over all
of the static clip's frames) rather than the model's older constants (20.4, 41.0 and 36.9), so that
a frame boundary falls where the device's does. Both modes run on every
schedule, at three seeds, into loop 5, and the replay reads
`trackTimeShare` over loops 1 to 4, as the device does.

**Latency is modelled in media time at 70, 100 and 130 ms**, and at 50 ms
for the table clip's falsifier (below), which the band's floor sits too
close to. The band
brackets the device's latency; it does not reproduce it. Its floor is the
pipeline as the tablet ran it on the main thread in round 2 — 68.6 ms p50 on
the wall clip, 79.5 on the table clip. What a worker adds, the desktop
cannot see: the frame's transfer and the two messages, the core the worker lands
on, and the main thread's acquisition sharing the chip with it. The top,
130 ms, allows the worker to run the table clip's pipeline 1.6 times slower
than the main thread did. The wait for the next processed frame after a
result arrives is not in the band: the schedule models it. The band excludes
only from above. A worker may come in under 70 ms — the main thread's 69–80
ms were measured competing with the page's rendering and compositing, which
an isolated worker does not — and a latency under the band does not put a
clip outside the model; it only makes the desktop's re-acquisition
predictions conservative. A clip is outside the model's scope only if the
device's measured latency (a job's arrival minus its post) is above 130 ms
at the median, and the results then say so.

**The desktop's predictions, before it runs:**

- On the device schedule (scaled step), the post comes where the
  synchronous detection starts: at the end of the frame's acquisition and
  of the tracking step it ran. The two modes' first steps after a detection
  therefore differ only by where the latency, against the modelled 83.2 ms,
  falls among the frame boundaries. The frames that detect are almost all
  frames whose tracking step — a held lock's, or a detection's first — has
  just failed: 93 of the 106 detections that found the target on the wall
  clip in round 2, 39 of 48 on the table clip. With round 2's acquisition
  and the scaled step (15.2 ms on the wall clip, 11.3 on the table clip, in
  the replay's check at seed 1), such a frame's work ends 42.9 ms after it
  on the wall clip and 61.3 on the table clip. The synchronous first step
  then comes 160.5 ms after the detected frame on the wall clip (work and
  detection end at 126.1 ms, past the third frame) and 166.7 ms on the
  table clip (144.5 ms). The worker's comes on the first frame processed at
  or after the post plus the latency. On the wall clip a waiting frame
  costs its acquisition and ends before the next frame, so that frame is
  120.4 ms after the detected one for a latency up to about 77 ms, 160.5 up
  to about 117, and 200.6 above. On the table clip a waiting frame's 50 ms
  acquisition spans the next frame, so frames are processed every 66.7 ms:
  133.3 ms up to about 72 ms, and 200.0 up to about 139. After a detection
  that found nothing, the worker's next attempt starts from the frame that
  consumed it, with no step before its post: as often as the synchronous
  mode's attempts at 70 ms, a frame less often at 100 and 130 ms.
  Predicted, on the wall clip: at 70 ms the worker's `trackTimeShare` above
  the synchronous run's — a frame sooner on every attempt, and every first
  step at least as fresh; at 100 ms within the synchronous run's range or
  just below it — on the same frame after a failed step, a frame later only
  after a detection that found nothing; at 130 ms below it, a frame later
  throughout. On the table clip: at 50 ms above the synchronous run's —
  33.3 ms sooner after a failed step, as often after a detection that found
  nothing; at 100 and 130 ms below it — 33.3 ms later after a failed step,
  a waiting frame less often after a detection that found nothing; and at
  70 ms nothing, for the reason its falsifier gives. *Refused if*, on the
  wall clip, the worker's mean is not above the synchronous run's mean at
  70 ms (over seeds 2 and 3; the correction below says why), or not below
  it at 130 ms (over the three seeds): the frame-boundary account is then
  wrong, and the plan says so before the session. *Refused if*, on the
  table clip, the worker's mean over the three seeds is not above the
  synchronous run's at 50 ms, or not below it at 100 ms or at 130 ms. The
  model makes the table clip's worker trail inside a band of latency: above
  83.3 ms less the scaled step, its result lands while a waiting frame's
  50 ms acquisition overruns the next frame, and its first step comes at
  least 33.3 ms after the synchronous one; below that floor it comes 33.3 ms
  sooner. The floor moves with the scaled step alone — the model's
  acquisition is the constant 50.0 ms — and the step is measured on the
  desktop in each run (its step p50 times 3.15): seed 1's is 11.3 ms, and a
  fifth either side, 9 to 14 ms, puts the floor between about 69 and 74 ms.
  Whatever the step, while the frame's work ends before the first waiting
  frame (a step under 16.7 ms), the floor stays between 66.6 and 83.3 ms:
  50 ms is at least 16 ms under that whole range, 100 ms at least 16 ms
  over it, and 130 ms over it at any step. 70 ms lies 2 ms under the floor
  at seed 1's step and above it for a step over 13.3 ms, so the table clip's
  70 ms point decides nothing, and 50 ms is run for the band's lower side.
  Every falsifier here holds over a range of the run's scaled step, which
  the replay prints per clip in each run: on the wall clip, "above at 70 ms"
  from 9.5 to 22.7 ms — under 9.5 the synchronous first step itself comes
  at 120.4 ms, over 22.7 the worker's work plus 70 ms passes 120.4 ms — and
  "below at 130 ms" over 2.8 ms (seed 1's step: 15.2 ms); on the table clip,
  "above at 50 ms" under 16.7 ms, "below at 100 and 130 ms" at any step. A
  run whose step falls outside a point's range reports that point without
  reading it. (The
  verification's scratch model gave the
  worker +18.7, +6.1 and +2.6 points at 70, 100 and 130 ms; it counted the
  worker's latency from its frame rather than from the post, crediting it
  with the frame's acquisition, and those figures are withdrawn.) *Refused
  if* at 70 ms the worker loses more than 5 points of video time on the
  wall clip (over seeds 2 and 3): the device prediction is then "worse"
  before the session, and the plan records it so before running it.

  *Corrected on 2026-09-30, before the pre-flight ran.* The first version
  of this prediction took the synchronous first step at 120.4 and 133.3 ms
  — the gap after a detecting frame that ran no step — where almost every
  detection follows a failed step, whose synchronous first step comes a
  frame later; its refusal at 100 ms would have fired against a worker that
  lands on the synchronous frame. The correction rests on round 2's
  committed tablet exports, not on the replay output, so its evidence is
  independent of the run already done: one run of the replay, at 70 ms and
  seed 1 only, which had checked the committed loop before the correction
  and is disclosed with it — first-step latency p50 120.4 ms for the worker
  against 160.5 for the synchronous run on the wall clip, 133.3 against
  166.7 on the table clip; `trackTimeShare` 45.2% against 40.4%, and 73.4%
  against 71.4%. Measured against this spec's own earlier text — the only
  record a later reader can check — the correction moves nothing on the
  device: the lock held at equal speed before it and holds after it. (A
  working ruling, read from the same exports before the replay's loop
  existed, had expected a worker a frame sooner on the tablet; read
  further, the exports put it on the synchronous frame. That ruling is not
  in this repository, so neither it nor its order can be checked from
  here.) On the desktop, at 70 ms, the correction moves toward the result
  already seen — from within the synchronous run's range to above it — and
  a contaminated correction almost always moves that way, to make an
  observed result look predicted. So seed 1's result at 70 ms, seen before
  the prediction was set, is reported and weightless: it can neither refuse
  the prediction nor confirm it. Seeds 2 and 3 at 70 ms were never
  observed, and the prediction remains predictive for them: the 70 ms point
  is down from three seeds to two, not dead. They, the 100 and 130 ms
  points and the table clip's 50 ms point, all run after the correction,
  carry the verdict. Running seed 1 at 70 ms again does not cleanse it: a
  replay deterministic in latency and seed reproduces it exactly, which
  proves nothing about the order of operations. It is run again anyway,
  first, as a check of the harness: if its outputs are not identical, that
  is a finding about the replay, needed before it produces the other
  numbers.
- The fallback's withdrawal is re-checked by committed code: on the
  every-frame schedule, the synchronous mode run as external detection whose
  result is consumed at the first frame at or after its frame's work plus
  83.2 ms — its modelled device latency, counted as the device schedule
  counts it — scores below the every-frame synchronous run on the wall clip
  by more than 5 points (the scratch check, with latencies counted from the
  frame: 18.7).
  *Refused if* it does not: the reason the fallback was withdrawn is then
  not reproduced, and the plan says so before the session.
- On the every-frame schedule the worker's `trackTimeShare`, averaged over
  the seeds, falls as the latency grows. *Refused if* it does not: a defect
  in the loop, found before any worker column is trusted.
- On the device schedule the per-frame TRACK share of the worker runs falls
  against the synchronous runs' while `trackTimeShare` holds. *Refused if*
  it does not fall: the modelled loop is not processing the waiting frames
  it should.

**It ran on 2026-09-30** ([the record](./2026-09-30-desktop-m3-preflight.md)),
after the predictions above and their correction were committed. The
harness is deterministic in latency and seed; the scaled steps sat inside
every falsifier's range; every falsifier above holds — nine conditions on
seven distinct measurements, the weakest the wall clip at 130 ms, which
holds on the mean with one seed of three the other way — and every
first-step latency is the frame the account predicts. One prediction that
carries no refusal missed upward: on the wall clip at 100 ms the worker came
out above the synchronous run's range, its first steps confirming more often
at the same 160.5 ms. Examined later the same day: on matched frames the two
modes' first steps confirm alike (the same outcome in 92 of 95 pairs); the
gap comes from which frames each mode's chain attempts after a detection
that finds nothing, and row five no longer carries it. Nothing registered
for the device changes.

### A device session

- **First, a check that the worker loads on the tablet.** The page with
  `?detection=worker` on `Tab_9_WiFi`: the worker reports `ready`, one
  detection completes and is consumed, and the console shows no error. A
  few minutes, nothing exported. The import-map probe ran in desktop Chrome
  153, and the tablet's Android Chrome 153 is not the same browser.
- **Runs**: per clip `sync`, `worker`, `worker`, `sync` — two worker runs,
  so that the worker's own run-to-run spread is measured rather than assumed
  equal to the synchronous one, between an opening and a closing
  synchronous bracket — and one stateless run of the static clip for the
  jitter ratio. Thirteen runs, each of one warm-up loop and four counted
  loops of its clip: the page stops itself on the first frame of loop 5,
  and its window is at its cap, 2,000 frames, which holds every video frame
  of five loops of any clip (at most 1,825, the static clip's), whatever a
  run's lock. 120 s idle between runs, exported by the page and driven over
  the DevTools protocol as round 2's were; each export records its place in
  the order and its wall-clock start and end.
- **The static clip is a null control.** It spends no time detecting after
  its first lock, so nothing may move on it: TRACK 100% in all four runs,
  and, as row eight reads it, the worker runs' mean `trackStepMs` p50 and
  `total` p50 within 10% of the synchronous runs' mean, either way, and
  their mean `jitterPx` not above the synchronous runs' mean by more than
  0.007 px — the runbook's step 8 gives that bound's derivation, and why it
  replaced, on 2026-10-01 before any run of a moving clip, the clause first
  registered here ("by more than the two synchronous runs differ").
  If any of that fails, something other than detection moved — the worker's
  presence, heat, memory — and the session is inconclusive until it is
  explained, before either moving clip is read.
- **The thermal rule, registered before the session.** Worker mode keeps
  more cores busy at once, so it may throttle the chip harder than the
  synchronous mode in steady state: a difference the treatment causes, which
  bracketing does not cancel. If a clip's closing synchronous run is slower
  than its opening one by more than round 2's largest spread between two
  repeats of a clip — `trackStepMs` p50 by more than 6.6%, or `acquire` p50
  by more than 1.9 ms — that clip's block is run again, once. If the re-run
  trips the rule too, the block is read as measured, and the slowing is
  recorded as what the design observes: a slowing across a block that
  contains two worker runs, with the session's ordinary drift not separated
  from it — the tablet warms whatever runs, and no block here is
  synchronous only. A slowing the worker causes would be a cost to the
  user, not a reason to run again; naming the cause would take an extra
  block of synchronous runs only, of the same length, worth spending only
  if the rule trips. (Reworded on 2026-09-30, before the session: the first version recorded
  the slowing as a cost the worker mode causes, which a sync, worker,
  worker, sync block cannot establish.) Both p50s are read over the
  run's counted loops, the frames every row reads — never over a window
  that holds the warm-up loop, whose pull on the comparison has no settled
  sign (a cold start in each run, a device cooler at the opening run's
  start than at the closing run's): a rule that can be quietly weakened is
  worse than one that can be falsely tripped. No run already measured is
  read through the rule; the page's stage summary reads the counted loops
  before the session's first run.
- **The spreads, measured in the session.** Two rules use the session's own
  runs. If the synchronous runs' wall-clip loops spread by more than 5
  points (standard deviation over their eight loops), 5 points is under two
  standard deviations of the difference between the modes, and the wall
  verdict is inconclusive. If the two worker runs of the wall clip differ
  by more than 6.6 points — three standard deviations of the difference
  between two four-loop runs at the synchronous loop spread — the worker's
  spread is not the synchronous one, and the wall verdict is inconclusive.
  Either way the wall block is run once more, and the rules are read again
  on both blocks' loops pooled, sixteen a mode. If a rule still trips, the
  wall verdict is inconclusive and this session neither adopts nor refuses
  the worker.
- **Validity**: every export is Android and `Tab_9_WiFi`, four whole loops
  after the warm-up, the committed 48-patch target by SHA-256
  (`9e8eb486…`), and the path it
  claims. In every worker run the accounting balances and the policy's
  counters are as planned (the last row below), or that run is invalid.
- **Exports** are committed, since the result will cite them, named
  `<date>-tab9-m3-<sync|worker|stateless>-<clip>[-<n>].json`; the PR reports
  the directory's size on disk and stored.

### The session's runbook

Written on 2026-09-30, before the session, so that a session started fresh
can run it as it stands; its rules are those above, in the order the
session meets them. It needs a whole session: the thirteen runs take about
40 minutes with their idles (a run is five loops of its clip: 61 s static,
60 s wall, 45 s table), re-runs up to 20 more, and a block interrupted
halfway is run again from its opening synchronous run, never resumed. It
does not start on what is left of a day's budget. The session runs on
2026-10-01, the day after the pre-flight (2026-09-30), and its exports carry
that date: the pre-flight's corrections, the guard checks and the
additions of 2026-10-01 all came before it, and no day is missing between
the two.

1. **Before the tablet.** The branch's code built (`npm run build`, which
   bundles the worker last), its gates green, and the desktop pre-flight's
   record committed with no refusal left unexplained. And the evidence
   guards — a failed run never exported as valid, a dead worker refusing
   Start, `--transfer` refusing an invalid export — checked independently
   on the code the session runs
   ([the record](./2026-09-30-m3-guard-check.md), at `c261b77`):
   `git diff --stat c261b77 HEAD -- examples/bench-nft.html examples/js scripts packages`
   shows nothing, or the check is run again on the new head, by an agent
   that did not write the change, before any device run.
2. **The tablet**, `Tab_9_WiFi` (ADR-0001's reference device) and no other:
   the repository root served over HTTP with range requests and module MIME
   types, on the port `adb reverse` maps; DevTools forwarded; and one bench
   tab driven — the tablet's other tabs are never touched. A watchdog stops
   the driver if the lock screen shows; the device's owner unlocks it, never
   the driver, and the block under way is run again from its opening
   synchronous run.
3. **The ready check**, before any run:
   `examples/bench-nft.html?mode=tracking&target=wnft&detection=worker&clip=pinball-bench.mp4`.
   Start is enabled once the worker has answered `ready`; one Start, until
   the stats list shows a job posted and consumed; Stop; no error in the
   console; nothing downloaded. If it fails, the session does not run.
4. **Every run's URL, and nothing else on it** — no `targetFile`, `tracker`,
   `maxKeypoints`, `procWidth`, `procHeight` or `camera`:
   `examples/bench-nft.html?mode=tracking&target=wnft&detection=<sync|worker>&clip=<clip>&loops=4&window=2000&run=<n>`;
   the stateless run's is
   `?mode=stateless&target=wnft&clip=pinball-static.mp4&loops=4&window=2000&run=5`.
   The driver sets the device label to `Tab_9_WiFi` before Start.
5. **The order**, *n* being `?run=`:

   | *n* | clip | path |
   |---|---|---|
   | 1–4 | `pinball-static.mp4` | sync, worker, worker, sync |
   | 5 | `pinball-static.mp4` | stateless |
   | 6–9 | `pinball-bench.mp4` (wall) | sync, worker, worker, sync |
   | 10–13 | `pinball-bench-table.mp4` (table) | sync, worker, worker, sync |

   The null control goes first, so that a session whose static clip moves
   stops before the moving clips spend device time; the wall clip, which
   carries the verdict, goes before the table clip.
6. **Each run** (the driver, which lives outside this repository): load its
   URL in the bench tab; wait for Start to be enabled; Start; wait for the
   status `done` — `failed`, `stopped`, or no `done` within three minutes
   makes the run invalid; Download, keeping the page's export unchanged;
   then 120 s on an idle page that holds the wake lock.
7. **Each export is checked before the next run**, and a run that fails a
   check is invalid, not a result: `Android` in `userAgent`; `deviceLabel`
   `Tab_9_WiFi`; `target.sha256` `9e8eb486…`; `detection.path` the one the
   URL asked (`sync` for the stateless run); `run.order` its *n*;
   `protocol.sessionRun` true — which covers the loops, the window, how the
   run ended, the tracker's defaults, the counted loops' completeness and a
   worker run's accounting; in a tracking run
   `runSummary.detectionUseFallbackFrames` 0 (a stateless run's frames carry
   no `detectionUse`, and the fallback's reading — every frame detected — is
   right for them); in a worker run
   `runSummary.trackFramesWithDetectionInFlight` 0; and the stall check,
   computed from the export by `stall-check.mjs`
   ([the record](./2026-10-01-m3-session-additions.md#a-per-run-check-for-a-stalled-clip)),
   whose two bounds stand side by side: **500 ms** for any single gap in
   media time between consecutive frames — a single stutter; a gap across a
   loop wrap counts the clip's end after the first frame plus the next
   frame's media time, so a backward step that is not the clip restarting,
   which `isLoopWrap` would read as a loop (a latent defect in the metric's
   path, contained here and tracked in
   [#96](https://github.com/webarkit/webarkit/issues/96)), fails it too — and **3% of each
   counted loop's duration** for the time by which that loop's gaps exceed
   240.8 ms, summed — a run full of small stutters; with every counted loop
   starting within 500 ms of the clip's start and ending within 500 ms of
   its end, and a frame of loop 5. Both come from round 2's sixteen
   committed tablet exports. Their largest gap, 240.8 ms (six wall-clip
   frames, a synchronous detection's tick), doubled and rounded up, gives
   the first: a session run is about five times as long as those 300-frame
   windows, and one gap under 500 ms holds at most about 1% of the wall
   clip's counted video. Their excess over 240.8 ms, zero in every loop,
   plus one stutter at the first bound in a loop of the shortest clip
   (259.2 ms of 8.9 s, 2.9%), rounded up, gives the second: a run that
   passes both holds abnormally at most 3% of its counted video, under the
   adoption rule's 5 points. (Added on 2026-10-01, before the session: a
   partial stall passes every other check. Run over every committed
   export, the check finds no fabricated loop.) An invalid
   run is run again in its place, once; invalid twice, the session stops
   until the cause is explained.
8. **After the static block (runs 1–4)**, the null control: TRACK 100% in
   all four runs; the worker runs' mean `trackStepMs` p50 and `total` p50
   within 10% of the synchronous runs' mean; their mean `jitterPx` not above
   the synchronous runs' mean by more than **0.007 px**.
   If it fails, the session stops, inconclusive until explained.
   The 0.007 px is the smaller of the two movements round 1's two static
   baselines showed from drift alone, with no change of configuration: the
   session's first and last runs, 19 minutes apart, moved `jitterPx` 0.148 →
   0.155 over the window and 0.142 → 0.153 aligned against the stateless run
   (the tuning pass's "A device session", above; today's `cornerJitter`
   recomputes them from the committed exports as 0.1476 → 0.1552 and 0.1419
   → 0.1526). No margin is added: the smaller observation is already the
   conservative choice. *Replaced on 2026-10-01, during the session, after
   the static block and before any run of a moving clip.* The clause first
   registered here allowed "by more than the two synchronous runs differ":
   the difference between two observations, which is no estimate of
   dispersion — it can be arbitrarily small by luck, and when it is, the
   clause refuses whenever the worker runs' mean lands above the synchronous
   runs' mean: under the null, where the worker is no different, about half
   the time, while a worker that happens to be steadier passes. *Corrected
   on 2026-10-16, from Copilot's review of #140: "no estimate of dispersion"
   overstates it. Two observations do estimate a dispersion,
   s² = (x₁ − x₂)² ÷ 2 on one degree of freedom; what makes it unfit for a
   tolerance is its uncertainty, a 95% interval for σ from 0.45 s to 32 s, a
   factor of about seventy, so a bound set from it bounds nothing. "Can be
   arbitrarily small by luck" and the rule below stand as written: the rule
   is a policy with that number as its reason, not an impossibility.* (Corrected on
   2026-10-01, after the session, in two places: here, from "fires almost
   surely", which overstated it; and below, where the sentence saying what
   had been seen when the clause was withdrawn, and which way the
   replacement moved its verdict, was added —
   [the write-up's audit](./2026-10-01-m3-write-up-audit.md), F9 and the
   second read's finding 13. The bound is unchanged.) The argument is structural, and was available
   before any device data; this file makes it for the tuning pass ("Two runs
   cannot tell drift from noise, and a band spanned by two observations
   understates the spread either way"). The clause came from the plan
   review's run-design requirements of 2026-09-29 (`9600452`), and its bound
   was never derived. It was withdrawn, not failed and overridden — after the
   static block's runs had been seen, which it refused: the replacement
   turned row eight from refused to not refused, and no run of a moving clip
   existed when it was made. The numbers that occasioned the withdrawal are in
   [the session's record](./2026-10-01-m3-device-session.md#the-null-controls-jitter-clause-withdrawn-and-replaced).
   **No clause in this plan takes its tolerance from the difference between
   two observations**: where a bound needs a spread, it comes from repeats or
   from a prior session's measured movement, with its derivation written
   beside it.
   - *Added on 2026-10-17, ruled by the maintainer: this clause's standing,
     read from the measurements of that day on its own data, the two static
     baselines of the tuning pass's round 1
     (`2026-09-28-tab9-tuning-r1-baseline-static.json` and
     `-baseline-static-repeat.json`). No change to the clause, no new value.
     M4's own clause, below, is a different form with its own threshold and
     is not read here. The figures come from three scripts committed beside
     the record, each read-only on the committed exports:
     [`2026-10-17-r1-frame-resample.mjs`](./2026-10-17-r1-frame-resample.mjs),
     [`2026-10-17-r1-window-bootstrap.mjs`](./2026-10-17-r1-window-bootstrap.mjs)
     and
     [`2026-10-17-r1-paired-cluster-resample.mjs`](./2026-10-17-r1-paired-cluster-resample.mjs),
     and from
     [`2026-10-16-frame-set-overlap.mjs`](./2026-10-16-frame-set-overlap.mjs).*
     - *Its standing is undetermined. The direct resample of this pair at
       its own dropped fractions, 0.303 and 0.331 (defined as 1 − common ÷
       own by the frame-set overlap script), does not exist. Two
       extrapolations from the same model exist and disagree. The model
       scales a measured 0.9-keep per-run SD to a dropped fraction by
       √(p ÷ 0.1), under its stated assumption of random drops at M3's run
       length. M3's coefficient, 0.0013 to 0.0015 px per run on its four
       static runs, scaled to this pair gives 0.00352 px for the movement
       (band 0.00327 to 0.00378, the overlap script's own line for this
       pair). This pair's own coefficient, 0.0037 px per run at 0.9 keep
       (the frame-resample script), scaled the same way gives about
       0.0093 px. The pair's runs are 300 frames in 18 to 20 eligible
       windows against M3's 815 to 822 in 48 to 49, so a coefficient taken
       from M3's runs understates this pair by construction.*
     - *Against the allowance, 0.007 px, that is about 2σ on the first
       extrapolation and about 0.75σ on the second. The two do not agree on
       whether the clause can discriminate at all, so its standing is
       undetermined. The measurement that settles it, the direct resample of
       this pair at its own dropped fractions, is registered and not run.*
     - *What stays weak, whatever that measurement finds: the allowance's
       value rests on one pair of runs. Resampling the footage puts the same
       movement anywhere from +0.00026 to +0.01644 px (the paired cluster
       resample by footage second, 10,000 resamples, seed 1) or −0.01241 to
       +0.03078 px (the independent window bootstrap, 10,000 resamples, seed
       1). "The smaller of the two movements" is not a derivation, and that
       holds whatever the clause's power.*
     - *The two designs, and what each varies, so that a later reader does
       not mistake one for the other: the frame resample holds the footage
       fixed and varies which of the frames a run processed are counted; the
       cluster and window resamples hold the frames and vary the footage.*
     - *One observation: at a 10% drop, a single footage instant, 4.966667 s,
       with a residual RMS of 0.314 px against the baseline run's median of
       0.059 px, carries about a third of the movement's variance (the
       frame-resample script's last section). The noise figure is not
       diffuse.*
     - *Three successive readings of this clause on that day each rested on
       figures computed on a different basis, which is why this entry
       carries none of them.*
     - *No change is proposed here. A decision on the allowance is registered
       as due before M4's round 1's first counted run.*
   - *Added on 2026-10-17, later that day: the measurement the entry above
     registers now exists, and the clause's standing is no longer
     undetermined. Read-only on the same two exports, `cornerJitter`
     imported unchanged; no clause, value or verdict moves. For it the
     frame-resample script gained a rate option and a population option,
     documented in its header; run with no arguments its output is the
     record's, line for line.*
     - *What the clause reads, from the registration's own words. Its
       operand is "their mean `jitterPx`", each run's `runSummary.jitterPx`
       over all its frames, and its 0.007 px is the smaller of two whole-set
       movements, 0.1476 → 0.1552 px over the two runs' windows; M3's gate
       read it so on 2026-10-01, 0.14216 against 0.14171 px, means of
       whole-set run values. So the clause compares two arms on whole-set
       figures. The ruling of 2026-10-14 ("Every jitter comparison between
       arms of different pipelines is read on their common media times",
       M4's clause's section, item 4; README.md:4147-4148 at `5677367`)
       binds every `jitterPx` comparison between arms running different
       pipelines and exempts the clause's own readings ("Where it does not",
       README.md:4177-4180 at `5677367`). What makes the
       exemption hold is the clip: on the static clip the two arms' frame
       sets differ little (M3's four static runs, pairwise, each keep 94.5%
       to 98.2% of their counted frames), so the selection component the
       hand-held clips showed, whole-set differences of +0.05 to +85.5 px
       against −1.5 to +2.8 px on shared media times (the step protocol's
       comparison rule, from `2026-10-16-m3-handheld-frame-set.mjs`), does
       not arise. That is a property of the clip, not of the clause, and the
       exemption does not transfer to a non-static block. The same pair read
       on its 168 common media times is 0.1476 and 0.1568 px, 0.0092 px
       apart ("What the window does not explain", under M4's clause's item
       4; README.md:4543-4545 at `5677367`): a reading the clause never
       performs.*
     - *The brief for this measurement named the wrong population, the
       common set, and the refutation pass the step protocol requires caught
       it. Two figures were therefore measured, and only one is the
       clause's.*
     - *The clause's own noise, at the pair's own dropped fractions:
       **0.00767 px**, from*
       `node docs/benchmarks/2026-10-17-r1-frame-resample.mjs 10000 1 --rates=own --population=whole`*:
       the design of
       [`2026-10-17-r1-frame-resample.mjs`](./2026-10-17-r1-frame-resample.mjs),
       footage held fixed and each run's frames kept independently with a
       fixed probability, applied to each run's whole 300 frames at the
       baseline's keep 0.697 (drop 0.303) and the repeat's keep 0.669 (drop
       0.331), the fractions
       [`2026-10-16-frame-set-overlap.mjs`](./2026-10-16-frame-set-overlap.mjs)
       defines as 1 − common ÷ own posed media times. 10,000 resamples,
       mulberry32 seed 1: movement (repeat − baseline) mean 0.00761, SD
       0.00767, 2.5% −0.00755, 97.5% +0.02279 px; per-run SD 0.00522 and
       0.00562 px; kept frames 209.1 and 200.9 a resample on average,
       against the real common set's 212 and 207, 11.2 frames an eligible
       window; eligible windows 17 to 20 of 20 and 17 to 18 of 18; no
       resample left a run without an eligible window. Seeds 2 and 3 give
       0.00769 and 0.00760; 100,000 resamples at seed 7 give 0.00768. The
       script's check 3 holds: at keep 1 the whole-set include reproduces
       each export's recorded `runSummary.jitterPx` exactly. The 0.00767
       equals √(0.00522² + 0.00562²), the two runs' independent per-run SDs
       summed in quadrature, and carries no covariance between the runs,
       correctly for this design: the footage is held fixed and what is
       resampled is which frames each run processed, which the two runs do
       independently; the finding of 2026-10-17 about a missing covariance
       applies to designs that resample the footage, which is shared between
       arms, and does not apply here.*
     - *A second figure, recorded so that it is not rediscovered and
       mistaken for the first: **0.01082 px** (the same command with
       `--population=common`, or without it; 10,000 resamples, seed 1; seed
       2: 0.01093) is what the registered design produces when those rates
       are applied on top of the common set, which the script thins by
       default. The dropped fraction describes the step from a run's
       whole posed set to the common set, so applying it to the common set
       thins twice, to about eight frames an eligible window, a density no
       real comparison has. It is not the clause's noise.*
     - *Against the allowance. 0.00767 px is one run against one run. The
       clause's operand, quoted above, is "their mean `jitterPx`": the mean
       of two worker runs against the mean of two synchronous runs. Under
       this entry's own no-covariance model the SD of that difference is the
       pair's divided by √2, 0.0054 px, so the 0.007 px allowance is about
       1.3σ; on the double-thinned common-set reading, 0.01082 ÷ √2 =
       0.0077 px, it is about 0.92σ. The clause discriminates weakly, not at
       the 2σ the first extrapolation suggested, and its standing is no
       longer undetermined. No clause changes. (Corrected on 2026-10-17 from
       "0.91σ" and "under one sigma in both readings", which read the
       one-run SD against the allowance, by an independent read of the
       diff.)*
     - *What the correction shows, recorded and not acted on. The allowance
       is the movement of a single pair of runs, the session's first and
       last on 2026-09-28; the statistic it gates is a difference between
       two two-run means. The bound and the statistic have been on different
       bases since the clause was registered on 2026-10-01: the shape the
       step protocol names, "a per-run figure against a movement"
       (step-protocol.md:98-101 at `f740b8b`). Nothing is proposed here; the
       decision on the allowance stays the maintainer's, due before M4's
       round 1's first counted run.*
     - *Both extrapolations understated the noise of their own population:
       0.00352 px, from M3's whole-run coefficient, against the measured
       whole-set 0.00767 (a factor of 2.2); 0.0093 px, from this pair's
       common-set coefficient at keep 0.9, against the measured common-set
       0.01082 (a factor of 1.16). The remainder is the law: s(p) = c ·
       √(p ÷ 0.1) under-extrapolates Bernoulli thinning by about 15% at
       these rates, 15.8% on the whole set (per-run keep-0.9 SD 0.00258 and
       0.00255 px, from*
       `node docs/benchmarks/2026-10-17-r1-frame-resample.mjs 10000 1 --rates=0.9 --population=whole`*,
       predict 0.00645) and 13.6% on the common set (0.00371 and 0.00372,
       the default path's keep-0.9 line, predict 0.00935).*
     - *The footage instant 4.966667 s carries about a quarter of the
       movement's variance at these rates, 24.3% on the common set and
       19.7% on the whole set, read as the variance between the four groups
       of its fate in the two runs. It is the most influential frame of both
       runs on either population, by delete-one through the metric. Each
       figure is the last section of a committed command: 24.3% from*
       `node docs/benchmarks/2026-10-17-r1-frame-resample.mjs 10000 1 --rates=own --population=common`
       *(the common frame set, keep 0.697 for the baseline and 0.669 for the
       repeat), 19.7% from*
       `node docs/benchmarks/2026-10-17-r1-frame-resample.mjs 10000 1 --rates=own --population=whole`
       *(the whole frame set, the same two keeps). The "about a third" above
       is the same frame at keep 0.9 on the common set, the default's own
       output (33.7%), and stands for that rate.*
     - *The decision on the allowance stays the maintainer's, due before
       M4's round 1's first counted run. This entry proposes nothing.*
9. **After every block**, the thermal rule: if the closing synchronous run
   is slower than the opening one — `trackStepMs` p50 by more than 6.6%, or
   `acquire` p50 (`summaryMs`, read only from an export whose
   `summaryMsFrames` is `counted loops`) by more than 1.9 ms —
   the block is run again, once, at once; if the re-run trips the rule too,
   it is read as measured, and the slowing is recorded as observed: a
   slowing measured across a block that contains worker runs, with the
   session's ordinary drift not separated from it. Naming its cause would
   cost an extra block of synchronous runs only, worth spending only if the
   rule trips.
10. **After the wall block (runs 6–9)**, the spread rules: if the
    synchronous runs' eight loops spread by more than 5 points (standard
    deviation), or the two worker runs differ by more than 6.6 points, the
    wall block is run once more and the rules are read again on both
    blocks' loops pooled; if one still trips, the wall verdict is
    inconclusive.
11. **After the table block (runs 10–13)**: if its two synchronous runs'
    `trackTimeShare` differ by more than 5 points, the table clip's reading
    is inconclusive — it could not refuse in any case, and the latency
    transfer then speaks for it. (Added on 2026-09-30, before the session.)
12. **After the session**: the exports named as above in `docs/benchmarks/`
    and committed, with both sizes reported; `node scripts/replay-clips.mjs
    --transfer <their directory>` at seeds 1, 2 and 3; then the table below,
    row by row and clip by clip, after the validity checks and the static
    clip.

### Predictions, and what would refuse each

On the device, per clip, the two worker runs against the two synchronous
runs that bracket them, each read over its four counted loops. A row
compares the worker runs' mean with the synchronous runs' mean; "refused"
is the last column's condition on those means. The adoption rule, below the
table, says which refusals decide.

| expectation | predicted | refused if |
|---|---|---|
| **Detection leaves the frame loop** | detection's time on the main thread under 1% of the loop's time on both moving clips, from 40.5% (wall) and 22.1% (table), attributed to its two parts: `detectionPostMs` and the result handler | a tenth of the synchronous share or more stays on the loop: 4.1% on the wall clip, 2.2% on the table clip |
| **Unlocked frames cost their acquisition, and nothing unaccounted** | on unlocked frames, the residual `total` − (`acquire` + `gray` + `detectionPostMs`), taken frame by frame (a frame that did not post subtracts no post), under 1 ms at p50 — what remains is a `process` call that finds no lock and no detection — from 107.4 ms of `total` (wall) and 140.4 (table) | the residual's p50 is 3 ms or more on either moving clip |
| **The loop loses detection's tail** | all frames' `total` p95 within 10 ms of the TRACK frames' p95, from 136.7 ms (wall) and 149.4 (table) | on either moving clip, all frames' p95 − TRACK frames' p95 above 25 ms, or all frames' p95 above 90 ms: either refuses |
| **The lock holds, by video time** | the worker runs' `trackTimeShare` within the synchronous runs' range on the wall clip while `detectionPostToArrivalMs` p50 stays within about 9 ms below and 31 ms above the session's synchronous pipeline p50. The post comes where the synchronous detection starts, after the frame's acquisition and step, so a result that arrives when the synchronous detection would have ended is consumed on the frame the synchronous first step runs on; round 2's detecting ticks ended 8.8 ms past a frame at the median, 31.3 ms before the next. Faster than that, above the range, a frame sooner; slower, below it by the lock one frame costs (the pre-flight's first prediction). On the table clip, whose waiting frames are processed every 66.7 ms, a result that arrives while one is being acquired waits a frame: at equal speed the worker's first step can lag the synchronous one by 33.3 ms, and its runs are predicted at or below the synchronous runs' range | on the wall clip, the worker runs' mean more than 5 points below the synchronous runs': the adoption rule, below. The table clip cannot refuse |
| **First steps confirm as often; stale refusals do not rise** | detection locks' first steps confirmed within 5 points of the synchronous runs' (13% wall, 23% table in round 2) — the refused rest reported per `trackLoss`, the stale refusals | the worker runs' mean more than 5 points below on the wall clip — the bound as registered; on the device a difference past it is recorded without a verdict (*Row five's refusal requires corroboration*, below the table) |
| **Held locks and the step are untouched** — no detection runs while a lock holds; attribution | held-lock losses per held step within 2 points of the synchronous runs' rate; `trackStepMs` p50 within 10%; reported with the TRACK frames' whole cost distribution, the frames before a loss included | more than 2 points, or 10%, worse: the prediction is refused and explained, and adoption is not decided here |
| **Latency** — attribution | `detectionPostToArrivalMs` p50 about the synchronous pipeline's time (68.6 ms wall, 79.5 table in round 2), within 25%; the worker's first-step latency — its consumption latency, the same number — p50 equal to the synchronous runs' on the wall clip (160.5 ms in round 2, the median of 106 detections that found the target, 50 of them at 160.5) while post to arrival stays within row four's slack, a frame sooner if faster, later if slower; on the table clip, the synchronous runs' 133.3 or 166.7 ms (round 2's 48 split evenly: 133–167 ms), and the worker's up to a waiting frame, 33.3 ms, later at equal speed | post to arrival p50 more than 25% above the session's synchronous pipeline, or a first-step latency p50 other than post to arrival implies: the prediction is refused and explained, through the latency transfer. Adoption is not decided here: a difference in first-step latency acts through the lock, which row four reads, and one wall-clip frame of it is worth up to 12.6 points in the model |
| **The static clip is unchanged** — the null control | TRACK 100%; the worker runs' mean `trackStepMs` p50 and `total` p50 within 10% of the synchronous runs' mean, and mean `jitterPx` not above the synchronous runs' mean by more than 0.007 px | TRACK under 100% in any run; the worker mean of `trackStepMs` or `total` p50 more than 10% from the synchronous mean, either way; or the worker mean `jitterPx` above the synchronous mean by more than 0.007 px (the runbook's step 8: replaced on 2026-10-01, before any run of a moving clip, from "by more than the two synchronous runs differ"): the session is inconclusive until explained |
| **The policy ran as written** | 0 TRACK frames with a detection in flight, 0 detections ignored, every job consumed once or discarded at Stop | any other count: the run is invalid, not a result |

**Row five's refusal requires corroboration.** The desktop pre-flight
showed that which frames each mode's chain visits can open 7.7 points in
the raw confirm rate with identical confirmation behaviour: on the 95 pairs
where both modes detected the same frame and ran the first step on the same
frame, the outcome agreed in 92, the other three splitting 2 to 1. Row
five's 5-point bound therefore sits inside the spread sampling alone can
produce, and a refusal read from it would not be a verdict about quality.
The bound stays as registered and the row stays reported, but a refusal
counts only when corroborated. Pair matching is not available between
device runs in numbers that can be read: two runs of the same mode on the
same clip — round 2's three repeated synchronous runs on the wall clip, the
most favourable case there is — share only 30–43% of their detected frames
and 15–31% of their detection locks, 19 to 37 matched locks a pair over
about two and a half loops and at most 30 to 60 over a session run's four,
of which about one in nine confirms, so a 5-point difference would rest on
two or three discordant pairs: too few to read; and two runs in different
modes can only share fewer
([the measurement](./2026-10-01-m3-session-additions.md#row-fives-refusal-requires-corroboration)).
Row five is therefore descriptive on the device, and the lock verdict rests
on row four alone, which was already the adoption gate. Row five is still
reported, and a difference on it is recorded without a verdict. Recorded
2026-10-01, before the device session, from desktop evidence about the
metric and round 2's synchronous tablet runs, with no data from this
session's device runs. This change removes a path to refusal, which is the
direction needing the stronger record, and is why the criterion is neither
withdrawn nor loosened: only its power to refuse on its own is.

**Pooling across brackets is not a registered reading.** Recorded on
2026-10-01, after the session, as precedent, from
[the write-up's audit](./2026-10-01-m3-write-up-audit.md) (finding F1).
Pooling readings across brackets is not a reading the registration allows
unless the registration says so. Where a rule is registered per bracketed
pair — as every row of the table above is — a pooled figure is an
unregistered summary: it may be reported, labelled as such, and it never
carries the verdict. Here only step 10's spread rules, and the latency
transfer's inputs (step 12's command reads every export of a mode), are
registered pooled. **One case was never registered**: how the wall verdict
reads when step 10's pooled re-read *passes* — whether row four is then read
per block, on the second block alone, or pooled. It is moot in this session,
where the re-read tripped, and it is recorded here as an unregistered case
because the next campaign will meet it; its plan decides it before it runs.
The rule's first case: this session's write-up first read the wall clip's
rows on both of its blocks pooled, which turned a refusal of row six in the
second block (held-lock losses +2.2 points) into "met". Pooling is attractive
precisely when the per-block results disagree, which is when it hides the
most.

**The adoption rule.** Worker detection is adopted — recorded as M3's
measured recommendation to applications, with the bench page keeping both
paths — only if, with the policy as planned and the session valid, none
of rows one to three is refused on either moving clip, row four is not
refused on the wall clip, and the static clip's row (eight) is not refused.
Row five is descriptive on the device (above). Rows six and seven are
attribution: a refusal there refutes a prediction and asks for an
explanation, not a verdict. An inconclusive wall verdict
(the session's spread rules) adopts nothing. **It is not adoptable, whatever the frame
times, if on the wall clip the two worker runs' `trackTimeShare` falls more
than 5 points below the two synchronous runs', each read over its four
whole loops.** The wall clip carries the lock verdict. The table clip cannot
refuse one: it *supports* the adoption if its worker runs' `trackTimeShare`
is within 5 points of its synchronous runs', or above, and is otherwise
*inconclusive* — and then the latency transfer, fed with the table clip's
measured latencies, says whether its latency alone predicts a loss of more
than 5 points. If it does, the adoption is recorded with that caveat; the
table clip still does not refuse it. Why 5 points, on the wall clip:

- it is the bound every round has put on TRACK share ("What every round is
  judged on"), now read on video time;
- with four whole loops a run and two runs a mode, it is about 3.2 standard
  deviations of the difference between the two modes' means, from the wall
  clip's loop-to-loop spread in the synchronous repeats of rounds 1 and 2
  (3.1 points, over 7 loops);
- it is about an eighth of the video time the adopted target holds a lock
  on the wall clip (39.1% over whole loops): a loss of pose a user sees,
  which a smoother frame loop does not buy back.

None of this transfers to the table clip. Its loops spread 4.7 points and
its repeats 52.2–61.5%, so two runs agreeing within 5 points there can be
luck, and no agreement between its brackets can make it decisive.

### What this plan does not test

- **Speculative detection**: the reason is recorded under the policy.
- **More than one detection in flight.** A second concurrent detection makes
  no result fresher — each still takes a full detection — and only raises
  the rate of attempts, at the cost of the cores. A case for it would have
  to come from this session: first steps limited by how often they are
  attempted, not by how stale they are.
- **A staleness limit** on a consumed detection: the confirming step is the
  check (#78).
- **Pose availability.** A DETECT frame that found the target shows an
  unconfirmed pose, and only the synchronous mode produces them (13–42% of
  its video time over whole loops, in rounds 1 and 2's moving-clip runs);
  the lock this plan measures is confirmed TRACK, by definition.
- **ADR-0001 point 5's number.** Detection is not part of the tracking step,
  so `trackStepMs` is not expected to move; the table's sixth row reports
  it. Moving patch alignment below the contract (point 3) is
  [#84](https://github.com/webarkit/webarkit/issues/84).
- Other devices and browsers, the webcam demo, and power and heat over
  sessions longer than a run.

### Results (2026-10-01)

The session ran on `Tab_9_WiFi` as the runbook has it, at `0304390`; its
record, step by step, with every figure below, is
[`2026-10-01-m3-device-session.md`](./2026-10-01-m3-device-session.md), and
its seventeen exports are `2026-10-01-tab9-m3-*.json`. Each row is read as
registered, on a bracketed pair: on the wall clip, each of its two blocks on
its own (the precedent above). *Corrected after
[an independent audit of the write-up](./2026-10-01-m3-write-up-audit.md),
which found that its first version read the wall clip pooled across blocks,
gave row five verdict words, and overstated the jitter clause's
replacement; the later reads of the corrected passages are in the same
record.*

- **Valid throughout.** Every run passed every check of step 7 at its first
  attempt, the policy ran as written in every worker run, and the thermal
  rule held on every block. The static clip's null control holds, with its
  jitter clause replaced after the static block and before any moving-clip
  run (step 8, above). **As first registered, that clause refused** (an
  excess of 0.00045 px against an allowance of 0.00011); the replacement,
  0.007 px, turned row eight from refused to not refused. That change removed
  a path to refusal, so the record gives it in full.
- **The wall clip's lock: inconclusive. Worker detection is neither adopted
  nor refused.** Step 10's spread rule tripped on the wall block (the
  synchronous loops' standard deviation 7.27 points), and again on both
  blocks' loops pooled, as step 10 reads them, after the block was run once
  more (5.88 points over sixteen loops, over 5). `trackTimeShare`, worker
  minus synchronous: +5.6 points in the first block, −1.5 in the second
  (+2.1 with both pooled, an unregistered summary). With the rule tripped,
  these are not read against row four's bound or its prediction.
- **The table clip would support an adoption** — −2.6 points (61.6% against
  64.2%), within 5, at or below the synchronous range, as predicted — but it
  cannot carry the verdict, and with the wall verdict inconclusive there is
  no adoption for it to support.
- **Rows one to three are not refused on either moving clip, in either wall
  block: detection left the frame loop.** Its share of the loop fell from
  40.9% and 38.7% to 0.50% and 0.52% in the wall blocks, and from 21.4% to
  0.20% on the table clip; unlocked frames cost their acquisition and 0.1 ms
  more at p50, their `total` p50 falling from 91.5 and 89.3 to 26.6 and 26.9
  ms, and from 139.6 to 46.3 ms; all frames' `total` p95 fell from about 129
  to 46–47 ms and from 145.3 to 66.1, within a millisecond of the TRACK
  frames'.
- **Row five is descriptive on the device**, and recorded without a verdict:
  first-step confirm rates, the runs' mean, 12.9% against 15.0% and 14.5%
  against 12.4% in the two wall blocks, 21.3% against 23.0% on the table clip.
- **Row six, attribution, is refused in the wall clip's second block**:
  held-lock losses 8.8% against 6.6%, +2.2 points against a bound of 2. In
  the first block they went the other way, 2.3 points better — not refused,
  but outside the predicted ±2, so the prediction missed there too, in the
  worker's favour — and on the table clip they are level (+0.1). Row six's
  `trackStepMs` clause held on every reading (within 1.1%, against 10%). The
  cause is open: no detection runs while a lock holds, so the worker has no
  direct path to a held lock's step; indirect ones are untested.
- **Row seven, attribution, is refused in the wall clip's second block and
  on the table clip** — post to arrival 31.7% and 40.7% above the synchronous
  pipeline, against 25% — and not in the first block (+20.7%). Every consumed
  detection was consumed by the first frame processed after its arrival, so
  the first steps are what that latency implies. The worker's own pipeline is
  as fast as the main thread's; on the table clip the excess is about what
  the frame's transfer, the two messages and the wait for the main thread to
  finish the frame it is acquiring add, and on the wall clip the record does
  not decompose it. The latency transfer, which
  explains and does not decide, turns the worker's latency into about −2
  points of lock on each moving clip (seeds 1–3: −3.0, −2.1, −1.6 on the wall
  clip; −1.9, −2.2, −1.7 on the table clip).
- **The per-frame TRACK share missed its band on the wall clip** — a
  prediction registered as not decisive, so the miss carries no verdict —
  41.0% and 37.5% in the two blocks against 20–36%, for reasons its inputs give: more
  video time locked than the prediction's input assumed (45% against round
  2's 39.1%), and waiting frames 56.5 ms of video apart rather than 40–45.

## 2026-10-06 — M4: the session's runbook, provenance steps

Registered before M4's plan, which #107 writes and which adopts these steps
as its runbook's first and last. M3's runbook, above, is the record of how
M3 was run and stays as it is: it did not run these steps, and adding them to
it would make it false. Why they exist is #95's provenance item and
[#110](https://github.com/webarkit/webarkit/issues/110), which built what
they check.

**Before the tablet.**

1. **The guard diff**, as M3's step 1 has it, against the commit of M4's own
   guard check (named when that check runs, #107):
   `git diff --stat <guard commit> HEAD -- examples/bench-nft.html examples/js scripts packages`
   shows nothing.
   *From round 1, its paths are the instrument's and the inputs', and it
   reads each round's head:
   [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
   below (2026-10-14).*
2. **The clean working tree**, directly after it. Step 1 compares commits,
   so an uncommitted edit is invisible to it, while the page serves
   `examples/js` from the working tree:
   ```bash
   git status --porcelain --untracked-files=all -- examples/bench-nft.html examples/js scripts packages package.json package-lock.json
   ```
   prints nothing. It cannot see git-ignored build output (`dist/`); step 4
   covers that.
   *From round 1, its paths gain the target and the clips:
   [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
   below (2026-10-14).*
3. **The server sends `Cache-Control: no-store`** on every response, beside
   range requests and module MIME types. A server that lets the browser
   cache (http-server's default is `max-age=3600`; `npx http-server -c-1`
   does not) can hand the page a module edited and reverted since its last
   load, which runs without the server being asked, or after a 304 that a
   date validator can grant, so no hash taken at Start can see it. Start
   refuses a session run whose responses lack `no-store`, and one that ran
   a module from the cache, but a refused session wastes the session: check
   the server first, with
   `curl -sI http://localhost:<port>/examples/js/bench-metrics.mjs`, whose
   `Cache-Control` must read `no-store`. A server restarted with
   `no-store` does not empty a cache an earlier server filled: clear the
   browser's cache for the origin too.
4. **The build and its manifest.** `npm run build` prints
   `examples/dist/provenance.json: HEAD <head>, clean, …`, with `<head>` the
   session's commit. Every session run (`?loops=` or `?run=`) is then
   checked at its Start against that manifest — the bundle, the page and
   each `examples/js` module the server serves, the modules the page and the
   worker loaded, and the manifest itself since page load — and refused,
   with each reason and its remedy on the page, on any difference, and
   whenever the check is blind: a worker run whose modules the browser does
   not show, a module run from the HTTP cache (a hit or a 304), a response
   without `no-store`, a full resource timeline.
   A refused Start is not a run: apply the remedy it names, reload, and
   start again. Each export records what was checked under `provenance`.
   *From round 1, the session's commit is its round's head, and each round's
   build is made once:
   [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
   below (2026-10-14).*

**During the session.**

5. **The page in the foreground**, from Start to the run's end, on every
   session run: a hidden tab throttles timers and `requestAnimationFrame`.
   Each export records `run.lostVisibility`. It is reported, not gating: a
   run with `true` is not refused, and the session record says what it
   decided about that run.

**A run the loop-wrap rule refuses** (added 2026-10-13, before any M4 run;
[#113](https://github.com/webarkit/webarkit/pull/113)). A step back in media
time that is not the clip restarting refuses the run on the page, naming the
frame: `isLoopWrap`, with its 0.5 s bound, whose derivation and revisiting
[#114](https://github.com/webarkit/webarkit/issues/114) holds. *Corrected
on 2026-10-13: the sentence restated #114's first criterion ("the 0.5 s
bound #114 fixes before the first counted run"). It now points at #114
instead.*

- **It is a rejected sample, not a failed measurement.** The run is re-run,
  and it is not recorded. Its export, if the page lets one be taken, is not
  copied into `docs/benchmarks/`, and nothing reads its numbers. The re-run
  that replaces it is named in the session record, as step 7 names every
  re-run.
- **A refusal naming a frame is the rule doing its job, not a defect to
  debug mid-campaign.** On a loaded device, a stall that lands on a wrap is
  expected now and then, and the rule exists to keep that run out.
- **The bound is not changed mid-campaign.** How many re-runs a block allows
  before the session stops is for the campaign's plan to register (#107).

**After the last run.**

6. **Step 2 again, printing nothing.** A tree that changed during the
   session invalidates the runs made after the change, and the session
   record says which.
7. **The exports, into the repository.** They leave the browser as
   downloads; this is the step where the wrong file gets committed or one
   goes missing.
   - **Before the session starts, the download folder is cleared of
     `bench-nft-*.json`.** The session's exports arrive there by the same
     route as every earlier trial's, and the count below means nothing if
     the folder already holds files nobody can tell apart from them.
   - **Destination:** `docs/benchmarks/<date>-tab9-m4-<path>-<clip>-<k>.json`,
     flat in `docs/benchmarks/` as M3's are: `<date>` the session's,
     `<path>` `sync`, `worker` or `stateless`, `<clip>` `static`, `wall` or
     `table`, and `<k>` the run's repeat within its path and clip (the
     stateless run has none). Stored as "A device session" above says.
   - **Only a session run's exports are evidence.** An export from the
     ready check, a trial, a demonstration or a refused Start is never
     copied there; one with `protocol.sessionRun` false is copied only if
     the plan registered it as a run and the record says why it is not a
     session run.
   - **The count and the identity are checked before the commit:** the
     number of exports copied equals the number of runs the plan's order
     called for (re-runs included, each named in the record), and each
     export's `run.order` equals its `?run=`, its `loops.loopCount` the
     plan's, its `bundledClip` and `detection.path` its file name's, and
     its `provenance.manifest.head` the commit of step 4. A mismatch stops
     the commit until the record explains it.
     *From round 1, the commit of step 4 is the round's head:
     [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
     below (2026-10-14).*

## 2026-10-13 — M4: the plan's first entries, the setup and the pre-flight run

[#107](https://github.com/webarkit/webarkit/issues/107)'s plan is registered
here, as M3's was, and is written as it is decided. These are its first
entries: the setup every counted run shares, the pre-flight run of
2026-10-13, and, added the same day after it, the reading of the
independent check of the evidence guards and three validity rules. The rest
of what #107 asks of the plan is not written yet: predictions with what
would refuse each, the adoption rule, the run order, the validity checks
beyond those three, and the stopping rules. No counted run is made before
it is. *Added on 2026-10-14, before any counted run and before the
calibration block, with the pre-flight run the only M4 device run so far:
what the plan rests on, next, the full Chrome build in the setup's item 5,
and the null control's jitter clause, after the validity rules.*

**What the plan rests on.** The authority for M4's steps is their issues,
[#103](https://github.com/webarkit/webarkit/issues/103) to
[#107](https://github.com/webarkit/webarkit/issues/107), the issues they
cite for their parts (such as #114, for the loop-wrap bound), and this
plan. No document outside this repository and its issues is a source for
any session. The brief for step 1 cited a "Passo 1" section of the
maintainer's own notes, which are kept outside the repository; nothing
here holds it, and step 1 was worked from #103.

**The setup, the same for every counted run.**

1. **The build attested at `37dc6d4`, never redone.**
   `examples/dist/provenance.json` names head
   `37dc6d4fa3507992bbe7e13cd8da7cb759b7265c`, a clean tree, and the bundle
   `3a2567c15d59b1fb669a82a52d9f1eedcd1586664936250ff2fbf21e87513876`.
   Every counted run's export carries that head (step 7) and that bundle.
   A commit outside the frozen paths, such as this one, moves the
   checkout's HEAD past `37dc6d4` and leaves the build as it is.
   *This item is round 0's. From round 1, each round has its own build, at
   its own head:
   [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
   below (2026-10-14).*
2. **The guard check's reference commit is `37dc6d4`**, not M3's
   `c261b77`. Step 1 is
   `git diff --stat 37dc6d4 HEAD -- examples/bench-nft.html examples/js scripts packages`,
   which shows nothing.
   *From round 1, the reference stays `37dc6d4`, and the diff reads each
   round's head over the instrument and the inputs, no longer over the
   whole of `packages`:
   [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
   below (2026-10-14).*
3. **The transport is USB.** The page is served over `adb reverse` to
   `localhost`, because a direct LAN address has no secure context. On
   `http://192.168.1.4:8093`, `crypto.subtle` is undefined (checked in
   Chrome on 2026-10-13), so the page has no SHA-256, and Start refuses
   every session run there: as a mismatch, naming a rebuild as the remedy,
   which does not apply. That is the reason for the cable; it is not a
   preference. (The tablet could not reach that address either; the cause
   was not diagnosed.) Serving over https, so that a later campaign need
   not depend on a cable, is
   [#116](https://github.com/webarkit/webarkit/issues/116), after this one.
   The route is identical across runs:
   - **the server:** `npx http-server -p 8093 -s -c-1` (http-server
     14.1.1) at the repository root, as `examples/README.md` gives it with
     the port changed: 8080 was held by another process. Step 3's `curl`
     reads `Cache-Control: no-cache, no-store, must-revalidate`;
   - **the tunnel:** `adb -s Tab9WEEA0001504 reverse tcp:8093 tcp:8093`;
   - **the page:** `http://localhost:8093/examples/bench-nft.html?…`,
     which is a secure context.

   **A drop of the USB link removes the tunnel.** On 2026-10-13, before
   the pre-flight run, the link dropped again and again (adb's log:
   `read failed`). Each drop removed the mapping and brought the tablet's
   authorization prompt back. The last drop was at 14:50:06Z, and none
   followed up to 14:56:10Z, which covers the pre-flight run and its
   download. So before every Start,
   `adb -s Tab9WEEA0001504 reverse --list` shows `tcp:8093 tcp:8093`.
4. **A drop of the USB link during a counted run invalidates that run.**
   Not because a drop is known to change what is measured, but because the
   page cannot tell whether it did, and an unattested condition cannot back
   a counted measurement. The run counts for nothing; what replaces it is
   for the stopping rules, not written yet.

   **The link monitor runs for every counted run, and its log is kept
   beside that run's export.** "No drop" is attested, never assumed.
   - **It runs from before Start to after the export's download.** At each
     end it records the UTC time, `adb -s Tab9WEEA0001504 devices -l`
     (whose `transport_id` changes at every reconnection), and
     `adb -s Tab9WEEA0001504 reverse --list`. At the start it also records
     `adb --version`.
   - **Between the two ends, it keeps everything the adb server's own log
     gained.** That log is `%TEMP%\adb.log` on the session's Windows PC.
     The monitor notes the log's length at the start, and at the end copies
     every line written since.
   - **Its log is `<the export's name>.link.txt`,** beside the export in
     `docs/benchmarks/`, and committed with it. It is `.txt` because this
     repository ignores `*.log`.
   - **"No drop" holds when all three agree:** the log gained no
     `connection terminated` line naming the device, the `transport_id` is
     the same at both ends, and the mapping shows at both ends. Anything
     else is a drop.
5. **The browser is Chrome 154 on the tablet** (`Chrome/154.0.0.0` in the
   pre-flight run's `userAgent`). M3's session ran on Chrome 153, in all 17
   of its exports. Any comparison with M3's figures carries that caveat,
   and is not treated as paired.

   **The full build is recorded for every session,** read from
   `chrome://version` on the tablet before the session's first run, in the
   session record. An export carries only the reduced user agent,
   `Chrome/154.0.0.0`, which names the major version and nothing finer.
   M3's full build, 153.0.8010.36, is in its record's prose; round 1's is
   recorded nowhere, and the pre-flight run's was not recorded. Jitter is
   exactly the quantity a patch release can move, and a reduced user agent
   is a lossy record of it.
6. **Forward gaps within a loop are not checked by the page.** `isLoopWrap`
   reads step backs only. Forward gaps belong to the validity checks,
   through the stall check that M3's step 7 used.
   - **Beside each counted run's verdict, the record names the tool and its
     version:** `stall-check.mjs`, SHA-256
     `cccb475bcc74f29fb6592577e31cdcf7eb5d2bb511c39d5e6a8c4edf3cf7f1be`.
     The file carries no version number, so its hash names it.
   - **Its verdict is supplementary.** The copy that runs is kept outside
     the repository, with the session drivers. The repository holds the
     tool only as a copy embedded in M3's record
     ([`2026-10-01-m3-session-additions.md`](./2026-10-01-m3-session-additions.md),
     "The scripts"), not as a tested tool: nothing tests that copy, CI does
     not run it, and only the hash shows the two copies are the same.
   - **On 2026-10-13 the two were byte-identical:** the same SHA-256, and
     the same verdict on the pre-flight run's export. So a verdict
     reproduces from the repository only while the tool's recorded hash
     equals the embedded copy's. Bringing it into the repository as a
     tested module is
     [#117](https://github.com/webarkit/webarkit/issues/117), after the
     campaign.

*Item 3's first paragraph was rewritten, and items 4 and 6 were added, on
2026-10-13, after the pre-flight run and before any counted run. Item 3
first called the LAN address "preferred"; it is not usable, which is why
the transport is USB. Its last sentence left a drop's reading to the
validity checks; item 4 now decides it.*

*Item 5's second paragraph was added on 2026-10-14, before any counted
run.*

**The pre-flight run.**

- **What it is:** a baseline of provenance, and of the loop-wrap bound's
  headroom ([#114](https://github.com/webarkit/webarkit/issues/114)), on
  the attested build. It is not an M4 measurement: `37dc6d4` contains none
  of M4's pipeline (#104, #105, #106), so it ran M3's synchronous pipeline.
- **What ran:**
  `?mode=tracking&target=wnft&detection=sync&clip=pinball-bench.mp4&loops=4&window=2000`,
  device label `Tab_9_WiFi`.
  - Before it, Chrome's cached files were cleared, and the download folder
    held no `bench-nft-*.json`. The earlier ones were in the tablet's
    trash, which keeps them in the folder, renamed `.trashed-…`.
  - It ran one warm-up loop and four counted loops, from 14:52:33.741Z to
    14:53:33.952Z: 623 frames, 5 wraps.
  - It ended `done` and never lost visibility.
- **Why it is not a session run:** `?run=` was left out on purpose. So
  `protocol.sessionRun` is `false`, with the one gap `run.order none`.
  That is correct, and it stays: the run belongs to no block, and step 7's
  count does not include it.
- **Provenance at Start:**
  - the manifest's head `37dc6d4…`, clean;
  - the bundle `3a2567c15d59…`, in the manifest and as observed;
  - all 9 served files equal to the manifest;
  - nothing run from the cache, and the manifest unchanged since page load;
  - `refusal` and `note` both `null`.
- **Its export:** `2026-10-13-tab9-m4-preflight-sync-wall.json`, the
  page's file unchanged (SHA-256 `2dfb93f8…`). A pre-flight export is
  named `<date>-tab9-m4-preflight-<path>-<clip>.json`, apart from step 7's
  session names, so that no count of a session's exports takes it in.
- **Its figures for #114:** the bound's three inputs, over the whole run
  and over the counted loops. They are in #114's comment of 2026-10-13,
  and move into this plan when the plan is written.

**The independent check of the evidence guards (2026-10-13).**

- **What ran.** An agent that did not write the code mutated the evidence
  guards at `37dc6d4`, one at a time, in a separate worktree. A fresh
  install and build there reproduced the bundle `3a2567c15d59…` byte for
  byte.
  - Of 258 mutations, 179 were killed by a test or a page check, 1 hung
    the test suite (T3), and 78 survived, 6 of them equivalent.
  - Its survivors, with their IDs, and the hang are
    [#120](https://github.com/webarkit/webarkit/issues/120). The two gaps
    it found in the code itself are
    [#119](https://github.com/webarkit/webarkit/issues/119).
- **What a survivor means.** A surviving mutant means that no test would
  notice the change, not that the code is wrong. Whether the campaign can
  run on `37dc6d4` turns on the guards' behaviour, not on their tests.
  - For every survivor whose condition the agent could produce from a run,
    a replay or a build, it produced that condition on the unmutated build
    first. The guard refused each time. No guard it could trigger failed to
    guard.
  - It did not trigger six: PG23 (a racy window), RS2, RE1, RE2 and TPR1
    (each needs a second fault to show), and BB2 (no trigger could be
    built). The six equivalent mutants change nothing reachable.
- **The six it did not trigger, against a counted run on the tablet,**
  given the pinned parameters and the frozen build:
  - **PG23,** `bench-nft.html:2359`, a worker that fails after
    `workerReady` while the source starts: **can occur.** The pinned
    string allows `detection=worker`, and a worker can fail at any moment.
    It was produced on the unmutated build (below).
  - **RS2,** `replay-clips.mjs:1202`, `--sequence` refusing an export whose
    box fits the clip to another resolution: cannot. It is a desktop replay
    of an export, never run on the tablet.
  - **RE1,** `replay-clips.mjs:840`, an `--external` arm whose accounting
    does not balance: cannot. It is a desktop replay.
  - **RE2,** `replay-clips.mjs:907`, an `--external` arm that does not
    reach the loop after its counted ones: cannot. It is a desktop replay.
  - **TPR1,** `tuning-probe.mjs:151`, the tuning probe diverging from the
    tracker: cannot. It is a desktop tool the replay runs.
  - **BB2,** `build-provenance.mjs:172`, the build refusing a bundle whose
    metafile output still imports: cannot. It runs only when the bundle is
    built, and the campaign's build is never redone. That the campaign
    never builds the bundle is true because of the freeze: here the freeze
    works as a proof, not only as a constraint.
    *Its reason is round 0's alone. From round 1 the build is redone once
    per round, and the verdict rests on another reason:
    [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
    below (2026-10-14).*
- **PG23, produced on the unmutated build (2026-10-13, before any counted
  run).** Desktop headless Chrome 155 ran the pinned string's worker form,
  with `run=1`. It used the campaign tree, served with `no-store`, and
  changed no file. Through the DevTools protocol, the page's worker was made
  to fail inside `startBundled`'s `video.play()`: after `workerReady`, and
  before `runBenchmark` makes the run live.
  - **Without the fault (the control),** the run started and reached
    `tracking`.
  - **With it, Start refused within 217 ms.** The status went to `failed`.
    The error line named the worker's own failure, then "The run did not
    start, and nothing was exported." Start stayed disabled.
  - **No run went live,** so no 5 s reply timeout hid the cause. That is
    the guard at `:2359`: its throw lands in Start's catch (`:2382`), whose
    hint is the one for a failed worker.
  - **So the one of the six that a counted run on the tablet can meet**
    has been produced on the unmutated build, and its guard refused.
  - **Why a result from desktop Chrome 155 transfers to the tablet's
    Chrome 154.** The reason is written here, not assumed: twice already,
    the maintainer notes, one environment was assumed to stand for
    another, wrongly.
    - The guard is plain JavaScript control flow,
      `if (run.path === "worker" && detectionWorker.failure !== null) throw new Error(detectionWorker.failure);`,
      and a catch reached only by that throw. No platform API is involved
      in either, so nothing that differs between the two browsers is on
      that path.
    - One step did involve a platform API, and the exercise stood in for
      it: a worker's failure reaching the page as an `error` event on its
      `Worker`. The exercise dispatched that event itself. That the browser
      delivers a real failure as that event is what every worker-failure
      guard on the page rests on (PG30, PG32); PG23 adds no new
      assumption.
- **The stop condition was the maintainer's, and it was the wrong
  instrument.** It stopped the campaign's start on "a guard that does not
  refuse when mutated", and so on 78 survivors. It conflated test coverage
  with guard behaviour. Ruled on 2026-10-13: the campaign starts at
  `37dc6d4`.
- **What it leaves.** From now on, the campaign's data rests on guards
  with no tests.
  - Closing that is the first work of the window after the campaign
    (#120).
  - No test is added before then. The code cannot change, so a test now
    would gain nothing; `examples/test/` is covered neither by the manifest
    nor by Start; and one cv-backend test is already flaky, failing once
    in about 25 runs during the check.
    *Noted on 2026-10-14: the tests this bullet means are the guards'
    (#120). The packages' tests and `examples/test/` are free to change,
    except the files that play an input's role:
    [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
    below, items 3 and 4.*
  - Validity rules 1 and 2, below, cover the two code gaps at analysis
    time.

**Validity rules, read at analysis time from each committed export.**
Registered on 2026-10-13, before any counted run. A run that fails one is
not counted.

1. **`run.failure` is `null`, and `run.endedBy` is `"done"`.** A run ended
   by Stop is never counted.
   - **The reason: the check's three page survivors that stick.** Break the
     failure handling of a throw in a frame (PG17), of the worker path
     (PG18) or of the worker's 5 s timeout (PG29), and the run does not
     fail: it sticks. A stuck run can only be ended by Stop, so requiring a
     run that ended itself closes that signature without touching code.
   - **Reading `run.failure` as well covers #119's second gap:** nothing
     that reads `protocol.sessionRun` reads `run.failure`.
2. **The export's manifest (`provenance.manifest`) names head
   `37dc6d4fa3507992bbe7e13cd8da7cb759b7265c`, `clean: true`, and an empty
   `dirtyPaths`.**
   - **The analysis compares `clean` with `dirtyPaths` itself,** because
     the page does not (#119). The flag is not trusted: the flag and the
     list must agree.
   - **The head is compared in full,** so a `head` of `""` fails the rule.
   - *From round 1, the head is the one of the run's own round:
     [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
     below (2026-10-14).*
3. **The parameters are the pinned string's, exactly.** Every counted
   run's parameter string is one of these two, character for character,
   with nothing else on it:
   ```
   ?mode=tracking&target=wnft&detection=<path>&clip=<clip>&loops=4&window=2000&run=<n>
   ?mode=stateless&target=wnft&clip=<clip>&loops=4&window=2000&run=<n>
   ```
   - **The slots:** `<path>` is `sync` or `worker`; `<clip>` is
     `pinball-static.mp4`, `pinball-bench.mp4` or
     `pinball-bench-table.mp4`; and `<n>` is the run's place in the order.
     The run order, not yet written, fills them. The two forms are M3's
     (its runbook's step 4). The pre-flight run used the first, without
     `&run=`.
   - **The reason: G14b.** `sessionRunGaps` checks only the processing
     box's width, so a wrong `?procHeight=` exports as a valid session run.
   - **How it is read.** The export does not record its URL; it records
     each parameter's effect. So the analysis compares, one field at a
     time, what the export records with what the pinned string sets:
     - `mode`; `target=wnft` as `target.source` `wnft`; `detection` as
       `detection.path` (`sync` for the stateless form, which sets none);
       `clip` as `bundledClip`, with `source` `bundled`; `loops=4` as
       `loops` `{firstLoop: 1, loopCount: 4}`; and `run` as `run.order`;
     - every parameter the string leaves out, at its default as the export
       records it: `maxKeypoints` 300, `processingBox` 480 × 360 (no
       `?procWidth=` or `?procHeight=`), `target.file`
       `targets/pinball.wnft` (no `?targetFile=`), `camera` `null`, and
       each option `?tracker=` can set present in `tracker.options` and
       equal to the package's default;
     - `window=2000`, the one value the export does not record:
       `windowSize` is the number of frames held, not the cap. Its effect
       is read instead: `ticks` equals `windowSize`, so no frame was lost.
     - the target's bytes: `target.sha256` equal to
       `9e8eb4863b58b635ad7fc2bd9f937d924b369a9002580e52a35ef0db7b0d5282`,
       compared in full. That is the hash of `examples/targets/pinball.wnft`
       at `37dc6d4`, and the one the pre-flight run's export records.
       *Added on 2026-10-14, before any counted run and before the
       calibration block, which it binds too. It is a dropped check: M3's
       step 7 verified the target's bytes (`target.sha256` `9e8eb486…`),
       M4's checks did not, and nobody decided that. `target.file` names
       the file, not its bytes; step 7 checks the head, the clip, the path,
       the loops and the order; and `examples/targets` is neither a guarded
       path nor in the manifest. So nothing saw the target's bytes. The
       rule this check reads is on the file's state: while a campaign is
       open, the target's SHA-256 stays the one recorded at its start
       (`AGENTS.md`).*

       *Addendum, 2026-10-19: which exports are the last, and so when
       that window closes, had no text until the campaign milestone's
       closing criterion named them: "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)",
       entry 4, below. `AGENTS.md` is unchanged.*

     So the comparison is exact for everything the export records. The
     string itself is not in the export.
   - **The recorded URL.** Each counted run is opened with one command,
     never typed:
     `adb -s Tab9WEEA0001504 shell "am start -a android.intent.action.VIEW -d '<URL>' com.android.chrome"`.
     - The `<URL>` it passes is kept beside the export as
       `<the export's name>.url.txt`, and committed with it.
     - It must read `http://localhost:8093/examples/bench-nft.html`,
       followed by the pinned string with its slots filled, character for
       character.
   - **The two checks are independent, and must agree.**
     - The field check catches a parameter whose effect is wrong.
     - The recorded URL catches a parameter the export reflects not at
       all.
     - The URL attests what was asked, not what the browser received.

     So neither is authoritative alone. A run passes rule 3 only when both
     pass.
   - **Rule 3 verifies the parameters' effects, which is weaker than
     verifying the parameters.** `window=2000` is the proof. The pre-flight
     run asked for 2000, and its export records `windowSize` 623, the frames
     it held, and the 2000 nowhere.
   - **Is there a URL parameter whose effect the export records nowhere?
     Yes: `camera`.**
     - On a bundled-clip run, `?camera=` only presets the webcam's control.
       The page reads it for a webcam source alone, and the export's
       `camera` is `null` for any other run.
     - So `camera` is invisible to both checks: the field check cannot see
       its effect, and the recorded URL shows only that it was asked.
     - The same holds for a parameter the page does not read at all, and
       for a repeat of one it reads, since only the first is read.
     - The pinned string admits none of them, so the recorded URL refuses
       a run whose command carried one. What none of the checks could see
       is such a parameter reaching the browser some other way. On a
       bundled-clip run, it would change nothing the run does.
     - **`camera`'s inertness depends on the run's shape.**
       - Counted runs are bundled-clip runs: the pinned string's `clip=`
         makes the source `bundled`. A webcam run is out of scope for this
         campaign.
       - If one is ever wanted, `camera` must first be made visible to a
         check. On a webcam run it would become live and stay invisible in
         the same moment.
   - *From round 1, the package's defaults are those of the run's own
     round, and the clip's bytes join the rule, read beside the export
     rather than from it:
     [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
     below (2026-10-14).*

### The null control's jitter clause (2026-10-14)

M4's step 1, [#103](https://github.com/webarkit/webarkit/issues/103).
Registered on 2026-10-14, before any counted run and before the
calibration block (item 3). The one M4 device run before it is the
pre-flight run of 2026-10-13, on the wall clip, which is not an input
(item 4). It replaces what #103 first named, one allowance taken from M3's
four static runs together with round 1's static baselines. Item 4 says why
round 1 is not an input, and #103's comment of 2026-10-14 records it there.

**It is a form and a derivation rule, not a number.** The calibration block
(item 3) runs M3's pipeline at `37dc6d4`, and the campaign's rounds run
M4's, which `37dc6d4` does not contain. A threshold fixed now would be wrong
for M4's pipeline from its first round. So what is fixed now is what the
clause rejects, the quantity it reads, the loops it reads it over, and that
it rejects a block, not a run. Its threshold has two readings (item 3): an
operational one against round 0's calibration, read as each block ends, and
one of record, derived at each round's end from that round's own baseline
arms. This is [#114](https://github.com/webarkit/webarkit/issues/114)'s
lesson applied to the clause: a bound calibrated on one pipeline is not a
bound for the next, so the reading of record is each round's own.
- **How a round's pipeline reaches a counted run is
  [#124](https://github.com/webarkit/webarkit/issues/124)'s.** The setup's
  item 1 and validity rule 2 hold every counted run at `37dc6d4`, which
  contains none of M4's pipeline, while #114 and this clause read each
  round against its own. #124 holds the resolution, which is settled before
  round 1, the first treatment round. Round 0, the calibration block, runs
  M3's pipeline at `37dc6d4` and fits the current freeze. The clause does
  not depend on the answer, only on each static block having a baseline
  arm of its own.
  *Settled on 2026-10-14, before round 1:
  [The instrument, the subject and the inputs](#the-instrument-the-subject-and-the-inputs-2026-10-14),
  below.*

**What was seen before it was written:**
- the `jitterPx` of M3's four static runs (M3's record) and their span,
  and of round 1's two baselines, over their windows and on their common
  media times (item 4);
- M3's record's resampling figure, and round 2's three static baselines
  over their windows (the argument below);
- round 2's aligned figures (round 2's results, above);
- the inventory of every committed export on the static clip (item 4).

On M3's four, the per-loop split was run only to check that it computes.
Its window counts were read (item 2); its per-loop `jitterPx` values were
not. The M3 values' standard deviation was not computed before the clause's
first form was written; it was computed, by hand, while the per-block form
below was, and nothing in that form depends on it. Nothing below rests on
the M3 values: they set no threshold, and they gate nothing (item 3).

**Why a comparison stays inside one block.** Ruled on 2026-10-14; this
argument decides both how counted runs are grouped and when the clause is
read.
- **The fact.** M3's record reports that keeping each processed frame with
  probability 0.9 moves one run's `jitterPx` with a standard deviation of
  0.0013–0.0015 px ("What was looked at before the decision"). M3's four
  consecutive static runs all fall within 0.00077 px (item 4). Four
  independent measurements cannot agree more closely than the sampling
  noise of one, so they are not independent: they share a slowly moving
  state.
- **Between blocks, that state moves; within a block, it is frozen.** In
  the committed record it moved by 0.007–0.009 px: round 1's two
  baselines, 19 minutes apart in one session, are 0.0092 px apart on the
  same footage (item 4), and round 2's three static baselines span
  0.00692 px over their windows
  ([#123](https://github.com/webarkit/webarkit/issues/123)). Both ran 64
  patches under the window procedure, so the size does not transfer as a
  figure. The order of magnitude is the point.
  - *Open since round 0 (noted on 2026-10-14): see the note under the next
    bullet.*
- **So counted runs come in back-to-back blocks,** baseline and treatment
  arms adjacent, and no comparison ever spans two blocks. Within a block
  the slow state cancels, which is what bracketing is for. Spread across
  sessions, it would enter the comparison as noise an order of magnitude
  larger than the within-block spread, and so than any effect a
  within-block comparison is built to resolve. Blocks are repeated across
  sessions to see whether an effect holds across states; each comparison
  stays inside one block.
  - *Added on 2026-10-14, after round 0 ran; ruled by the maintainer.*
    - *Round 0 did not reproduce the anomaly that motivated this decision.
      Its spread, s₀ = 0.00127 px, is about one run's resampling noise,
      0.0013–0.0015 px. Its eight runs show no sign of agreeing more
      closely than sampling allows: the within-run F is 1.47 on 7 and 21.
      M3's four did: their F is 0.13 on 3 and 9, with a lower-tail
      probability of 0.061 (the round-0 session record).*
    - *So the design is retained because it costs no extra run and follows
      M3's precedent, not because the evidence that motivated it still
      stands.*
    - *The between-block spread of the bullet above, 0.007–0.009 px over
      rounds 1 and 2, is open: unexplained, and not reproduced (#123).*
  - *Added on 2026-10-16, ruled by the maintainer from two results in
    #123 (the seed test, and the frame-set decomposition recorded in the
    round-0 session record under "How much of s₀ is frame-set variation").
    Frame-set variation, which frames each run processed, carries most of
    the within-block spread s₀ and little of the between-block spread: on
    identical media times, rounds 1 and 2's blocks still differ by 0.008 to
    0.009 px where round 0's eight runs differ by at most 0.0023 px. So the
    within-block noise and the between-block spread do not share a
    mechanism, and the clause, calibrated on the within-block σ, cannot
    catch the between-block phenomenon at all. The clause gates what it was
    calibrated on: a block whose arms disagree beyond its σ. The unexplained
    spread is a different thing, outside its reach, and no reading of the
    clause bears on it. What does: each comparison staying inside one block,
    the bullet above. Nothing of the clause's form, σ or threshold changes
    here.*
- **The calibration's spread must match the campaign's, and so the
  calibration block's eight runs run consecutively,** like the campaign's
  blocks. Calibrating within one block and judging across blocks would
  reject every run measured in a different state; calibrating across
  blocks and judging within one would pass what a block should refuse. The
  campaign measures a difference within a block, so the within-block
  spread is the one the clause needs.
- *A correction by the maintainer, 2026-10-14.* The ruling earlier that
  day warned that M3's tight spread might be the anomaly. As a diagnosis
  that was right: it is, against the device's behaviour between blocks. As
  a design implication it was wrong. The campaign measures a difference
  within a block, so the within-block spread is the one the clause needs,
  and M3's four consecutive runs are the right population. The rule it
  gave stands, that the calibration's spread must match the campaign's;
  applied correctly, it says back to back, not spread. The plan's first
  wording of it, which allowed the calibration to spread "across a
  session, or across days", is replaced by the bullet above.
- **What the argument rests on.** It takes the resampling figure as the
  sampling noise of one run. A random 10% drop is not the perturbation a
  run's own frame scheduling makes: if the scheduling picks much the same
  frames in every run of one state, the runs share that too. The
  conclusion holds either way: the runs of one block are not independent,
  and what they share is fixed within it. It does not show what the state
  is; #123 holds that question.
- **Every jitter comparison between arms of different pipelines is read on
  their common media times, with `compareExports`.** Ruled on 2026-10-14
  as a constraint, not left to the predictions.
  - **Why, and its size.** Jitter depends on which frames a run
    processed: dropping 10% of them at random moves one run's `jitterPx`
    by 0.0013–0.0015 px (above). A treatment that changes the cost of a
    frame changes which frames its arm processes. At 10%, that effect
    alone exceeds the whole four-run range of M3's static block,
    0.00077 px. Read on each arm's own frames, a comparison would fold
    "which frames each arm saw" into its result, with no way to separate
    it from the pose's quality.
  - **Its cost, measured.** The common set is at most what the slower arm
    covered. Measured within one pipeline, over counted loops, on M3's
    four static runs: the static clip has 363 frames (ffprobe, 30 fps),
    each run covers 344 to 354 of them, and 314 are common to all four.
    - **Pairwise, as `compareExports` reads two exports:** each run keeps
      94.5% to 98.2% of its counted frames, a loss of 1.8% to 5.5%, and
      3.3% on average over the six pairs.
    - **On the set common to all four:** each run keeps 723 to 763 of its
      815 to 822 counted frames, a loss of 7.2% to 11.3%, and 9.2% over
      the four.
    - Arms whose cost of a frame differs may share fewer frames than
      these. Each comparison's record gives its own count.
  - **Why it is paid.** The selection is symmetric: both arms are judged on
    the same frames, and that symmetry is what removes the confound.
  - **Where it binds.** Every comparison of `jitterPx` between arms that
    run different pipelines: a treatment against its baseline. Which of an
    arm's exports are paired is registered with the block's shape, in the
    run order. That each comparison is read on common media times is not
    open.
  - *What it does not cover, recorded 2026-10-18: a single dominant frame
    that both arms posed. The null control's jitter clause, item 1 ("What
    it rejects"), the addendum of that date under its first sub-bullet.*
  - **Where it does not: the clause's own readings,** round 0's arm test
    and every block's baseline variance. They read each run's
    `runSummary.jitterPx` over all its counted frames (items 2 and 3).
    Ruled on 2026-10-14, in its general form:
    - **The same variation does two opposite jobs.** In a comparison
      between different pipelines, which frames each arm saw is a confound,
      and the common media times remove it. In a calibration of noise, it
      is part of the noise and must stay in: removed, the calibrated spread
      comes out too small, and the clause rejects normal blocks. s₀ and v_b
      are computed alike, both with it in.
    - **Round 0's arms are one pipeline at one cost of a frame:** in M3's
      four static runs every counted frame is TRACK (item 2), and `total`
      p50 is 51.2–51.4 ms in both arms (M3's record).
      - *Refuted for round 0, noted on 2026-10-14 after it ran.*
        - *Its `total` p50 was 38.1–38.9 ms in six runs, and 48.0 and
          52.7 ms in two. The difference is in `acquire` (the session
          record,
          [`2026-10-14-tab9-m4-calibration-session.md`](./2026-10-14-tab9-m4-calibration-session.md),
          "The acquire finding").*
        - *Balanced between the arms: mean `acquire` p50 was 30.37 ms in
          the sync arm and 31.55 ms in the worker arm.*
        - *The exclusion stands on the general reason, the bullet above,
          alone, as the "A second reason" note below already said, and the
          maintainer confirmed.*
    - *A second reason was offered on 2026-10-14, and accepted: that a
      frame set common to all eight runs would be very small. It does not
      hold. Over four loops, a run visits nearly every frame of the clip,
      and the set common to M3's four static runs keeps most of each run's
      frames (the measured cost, above). The exclusion rests on the general
      reason alone.*

1. **What it rejects.** A static block whose baseline arm disagrees with
   itself: its baseline runs, which carry no treatment, differ in jitter by
   more than consecutive repeats of that pipeline on this device do. Within
   a block the slow state should be frozen (above), and the clause checks
   that it was. A baseline arm that disagrees with itself says the state
   moved inside the block, or that something else happened that no
   run-level check sees, and the block's comparison cannot rest on it.
   - **It is read per block, on that block's own baseline arm, as part of
     the block.** Only static blocks: `jitterPx` measures steadiness only
     on a clip where the target stays in view and every pose is right
     (`DEFINITIONS.jitterPx`). In round 0, which has no treatment, all
     eight runs are baseline, and its check is the arm test (item 3).
     - *Addendum, 2026-10-18: the metric's limitation on hand-held footage,
       registered on the maintainer's ruling of that day and measured by
       #137's Stage 1 probe
       ([`2026-10-18-137-stage1-probe.md`](./2026-10-18-137-stage1-probe.md),
       "A property of `jitterPx` on hand-held footage, seen in question 1's
       table"). Whole-set `jitterPx` on these clips is dominated by single
       low-support detection frames: among the 37 committed hand-held
       exports the probe read, every whole-set value above 20 px is one
       detection frame, named by the probe's per-run jackknife with no tie,
       and after one 4-inlier frame (`sync-wall-2`, 88.68 → 5.20 px) each is
       a 6-inlier detection: `r1-baseline-table` 60.50 → 2.48 px,
       `sync-table-2` 46.06 → 2.65 px, the 2026-09-26 `tracking-table`
       23.87 → 3.27 px. What the common-media-times rule does and does not
       do about this, stated exactly: the rule removes the selection
       confound, which frames each arm processed, as its "Why it is paid"
       says, and on the 20 M3 pairs it does: no exclusion of a detection
       class by inlier count (`X4`, `X6`, `X8`) moves the common-set figure,
       and `XD`, every detection removed, moves it by at most 0.28 px. It
       does not make the common-set figure robust to a single dominant
       frame that both arms posed, a different vulnerability, which the
       rule never claimed to cover: the carrier's media time can fall
       inside the common set, as it does within one pipeline's replicates
       (M3's sync table group reads 19.49 on its group common media times
       under `none`) and on two tuning pairs (the Tab 9
       tracking-against-stateless pair on the table clip, +25.02 → −0.74 px
       under `X6`; the r1 iter20-against-baseline pair on the wall clip,
       −7.91 → +1.72 px). Instance of the whole-set reading: `table | iter20
       vs baseline`, −57.90 px under `none` and +0.26 px under `X6`, the
       sign inverting on one 6-inlier frame of the baseline run, with the
       common-set difference +0.33 px under both. Tuning conclusions that
       were read whole-set are to be re-read before being relied on; none is
       re-read here.*
   - **What the clause is: a check on the conditions of measurement, not
     on its results,** read on an arm that carries no treatment.
   - **It is a gross-abnormality filter, not a precision instrument.**
     Item 3's power tables show what its runs buy, and no reading of a
     block that passes it may claim more.
   - **It rejects a block, never a run, and the reason is not continuity
     with M3.** Jitter is an outcome measure for M4: steadiness is what its
     rounds measure ([#107](https://github.com/webarkit/webarkit/issues/107)).
     Rejecting individual runs on a jitter threshold would select on the
     dependent variable, and bias the mean of the runs that survive.
     Rejecting the block selects nothing: its comparison is discarded and
     redone whole.
   - **It reads the baseline arm only.** That arm carries no treatment, so
     no outcome of M4's enters the clause. A block criterion that read a
     treatment's jitter, and was redone until it passed, would select on
     the outcome one level up.
   - **What it still selects, recorded as such.** Redoing a block until
     its baseline passes still selects, indirectly, for quiet conditions.
     Within a block, the baseline's conditions and the treatment's are
     correlated, so a block kept for its quiet baseline tends to keep
     quiet treatment runs with it. The one-redo cap bounds that selection
     (item 5).
   - **It cannot overlap validity rule 1.** Rule 1 decides whether a run
     counts, on `run.failure` and `run.endedBy`, and every run-level check
     the plan registers is read before the clause: rules 1 to 3, the link
     check (the setup's item 4), the loop-wrap refusal and the stall check
     (the setup's item 6). The clause reads the block those leave, runs
     that passed them all, and it removes no run. So nothing rule 1 refuses
     reaches it, and the two can never remove the same run.
2. **What it reads: `runSummary.jitterPx`,** each run's, as the export
   records it, over the run's four counted loops (`loops`
   `{firstLoop: 1, loopCount: 4}`), never over its warm-up loop.
   - **It is computable after the run, from the committed export alone.**
     It is `cornerJitter` (`examples/js/bench-metrics.mjs`) over
     `countedLoopFrames` of the export's `frames`, from each frame's
     `corners` and `mediaTimeSeconds`, with the run's `clipDurationS` and
     `loops`. The analysis recomputes it, and requires it to equal the
     recorded value. On 2026-10-14 the two were equal, to the last digit,
     in M3's four static exports and in the pre-flight run's. The clause
     needs no field the frozen page does not already export.
   - **The warm-up loop is not read, because the detection arms differ
     there by construction:** a worker run's first lock arrives later. M3's
     two worker static runs have 6 and 5 frames without `corners`, all in
     their warm-up loops, and its two synchronous runs have none; every
     frame of every counted loop of the four is TRACK. As #114's criterion
     does, the clause reads the counted loops only.
   - **One loop at a time, for item 3's within-run check:**
     `countedLoopFrames` with `firstLoop` k and `loopCount` 1, for k from 1
     to 4. The windows `jitterPx` pools never span a wrap, so the four loops
     partition a run's windows exactly (12 + 12 + 12 + 13 = 49 in M3's
     first synchronous static run), and the run's `jitterPx`² is the mean
     of its loops' `jitterPx`², each weighted by its loop's Σ(n − 2).
3. **The threshold: two readings of one statistic, stated once.** The two
   readings were the maintainer's proposal on 2026-10-14, offered as a
   proposal rather than a verified rule. The two changes made to it here
   are marked below: the maintainer accepted the first, and ruled on the
   second.
   - **The statistic:** a block's baseline arm has k runs, k ≥ 2, with k
     set by the run order, not written yet. v_b is the sample variance of
     their x, as item 2 reads them, with k − 1 degrees of freedom. Too much
     disagreement is abnormal and too little is not, so each reading is
     one-sided, at 5%.
   - **Whose statistic it is, and why it changed.** The decision that
     counted runs come in back-to-back blocks (above) was the maintainer's.
     It made the clause's first statistic impossible: an eight-run block
     testing its four synchronous runs against its four worker runs cannot
     be a counted block's baseline arm. The maintainer did not trace that
     consequence when making the decision. The agent writing this clause
     inherited it, and formulated the per-block statistic above in its
     place; the maintainer confirmed it on 2026-10-14. The first statistic
     survives as round 0's acceptance (below).
   - **The operational reading, at the block's end:** against s₀, round
     0's within-block standard deviation (7 degrees of freedom, below). The
     block is rejected when v_b ÷ s₀² > F(0.95; k − 1, 7). It is read as
     soon as the block finishes, so that a bad block is redone at once
     instead of wasting the session.
   - **The reading of record, at the round's end:** against the pooled
     within-block standard deviation of that round's own baseline arms,
     leaving out the block it judges. Over the round's other blocks,
     s₋b² = Σ (x − that block's baseline mean)² ÷ d₋b, with
     d₋b = Σ (k − 1). The block is rejected when
     v_b ÷ s₋b² > F(0.95; k − 1, d₋b). It decides, retrospectively, which
     blocks enter the analysis. The same pool over the blocks admitted is
     the round's within-block spread, s_r, which the round's jitter
     readings are set against; how the predictions use it is theirs to
     register.
   - **Why two.** One reading alone forces a choice between not wasting
     the session and being right: s₀ is known at once but comes from M3's
     pipeline, while the round's own spread is the right population and is
     known only at its end. Both read baselines only, so neither selects on
     the outcome.
   - **The first change: leave one out.** As proposed, the pool of record
     included the block it judges, so a gross block would widen the
     threshold that judges it, most of all in a round of few blocks. The
     reading of record pools the round's other blocks instead. Accepted by
     the maintainer on 2026-10-14, as a real defect of the proposal.
   - **The second change: below 7 degrees of freedom, the larger
     threshold.** d₋b is Σ (k − 1) over the other blocks. With two baseline
     runs a block, that is one per block, so a round needs eight blocks
     before its reading of record carries round 0's 7 degrees of freedom.
     Ruled on 2026-10-14: while d₋b is below 7, the reading of record uses
     the larger of the two thresholds on v_b, s₀² × F(0.95; k − 1, 7) and
     s₋b² × F(0.95; k − 1, d₋b), and the record says which one bound.
     - **What that is:** not a better estimate of σ, but a decision rule
       chosen for the direction in which it errs, towards acceptance. It
       compares thresholds, because the threshold is what the decision
       uses.
     - *Corrected on 2026-10-14; the error was the maintainer's. The ruling
       first said "the larger of round 0's estimate and the round's", the
       larger σ, while meaning the more permissive gate. With fewer degrees
       of freedom the F cut-off is higher, so a smaller estimate can give
       the higher threshold: the two invert precisely where the rule
       matters.*
     - **Why that direction:** a filter whose power is 0.449 at 3 σ (k = 2,
       the table below) was never catching much, so erring towards
       acceptance costs little. Rejecting a good block on a thin estimate
       loses data and protects against nothing.
   - **For a block bracketed by two baseline runs, as M3's were (k = 2):**
     F(0.95; 1, 7) = t(0.975; 7)² = 2.3646² = 5.5914, so the operational
     reading rejects when |x₁ − x₂| > s₀ × √(2 × 5.5914) =
     **3.3441 × s₀**: a two-sided 5% t test of the bracket difference, on 7
     degrees of freedom. For k = 3 and 4, F(0.95; 2, 7) = 4.7374 and
     F(0.95; 3, 7) = 4.3468.
   - **The power it keeps, k = 2:** the probability that the operational
     reading rejects a block whose two baseline runs differ by a true shift
     Δ, the state moving inside the block, σ being the true within-block
     standard deviation. It is the probability that a noncentral t with 7
     degrees of freedom and noncentrality Δ ÷ (σ × √2) lies beyond ±2.3646,
     integrated over the χ² distribution with 7 degrees of freedom;
     simulating 10⁶ blocks at 2, 3 and 4 σ agreed within 0.001.

     | the shift Δ inside the block | 0 | 1 σ | 2 σ | 3 σ | 4 σ | 5 σ |
     |---|---|---|---|---|---|---|
     | blocks rejected | 0.050 | 0.094 | 0.232 | 0.449 | 0.681 | 0.856 |

     **A gross-abnormality filter (item 1):** a shift of 3 σ inside a block
     passes more often than not. What it is built to catch is the state
     moving inside a block by as much as it moves between blocks, about
     ten times the whole range of M3's four consecutive runs (above). If
     round 0's spread is of that order, such a move lies far past where
     this table is weak.
   - **Round 0, the calibration block: both readings' first instance** (the
     rounds are named with the run order, not written yet).
     - **What runs:** eight static runs on Tab_9_WiFi, Chrome 154, at
       `37dc6d4`, four synchronous and four worker: M3's pipeline. They run
       consecutively, back to back, like the campaign's blocks (above). It
       is device work, in a session of its own, before the first counted
       run.
     - **They are not counted runs, and run under the pre-flight run's
       discipline:** every item of the setup above, the manifest check at
       Start, the link monitor and its log, and the URL kept beside each
       export among them; validity rules 1 to 3, with rule 3 read on the
       pinned string's first form without `&run=`, which the pre-flight run
       left out too, so that `run.order` is `null` and
       `protocol.sessionRun` is `false` with its one gap `run.order none`;
       and the stall check (the setup's item 6). The clip slot is
       `pinball-static.mp4`.
     - **They are named apart from counted runs:**
       `<date>-tab9-m4-calibration-<path>-static-<k>.json`, `<path>` `sync`
       or `worker` and `<k>` the run's repeat within its path, 1 to 4. It
       is the pre-flight run's pattern with `calibration` in place of
       `preflight`, and with the repeat `-<k>` that a block of repeats
       needs. So no count of a session's exports takes them in (step 7),
       and no session name matches them.
     - **Its order is counterbalanced: S W W S S W W S** (S synchronous,
       W worker), M3's bracket pattern twice. Ruled on 2026-10-14.
       - **The reason:** grouped, any drift across the block's ten minutes
         projects onto the arm difference, which is the confound the arm
         test must be free of.
         - *Noted on 2026-10-14: round 0's block took 21 minutes, from
           11:55:26Z to 12:16:27Z. "Ten minutes" was M3's static block's,
           carried over without being checked.*
       - **What it cancels: a drift linear in time, exactly.** Both arms sit
         at mean position 4.5 in the order: sync at (1 + 4 + 5 + 8) ÷ 4,
         worker at (2 + 3 + 6 + 7) ÷ 4. Grouped, four of one and then four
         of the other, they would sit at 2.5 and 6.5, four runs' worth
         apart.
       - **What it does not cancel: curvature.** Sync's positions sit
         further from the block's centre than worker's. Their squared
         deviations from 4.5 sum to 3.5² + 0.5² + 0.5² + 3.5² = 25, against
         2.5² + 1.5² + 1.5² + 2.5² = 17 for worker. So a quadratic drift,
         c × (position − 4.5)², leaves (25 − 17) ÷ 4 = 2c between the arms'
         means.
       - *Corrected on 2026-10-14. The ruling before this one set a strict
         alternation, S W S W S W S W, whose arms sit at mean positions 4
         (1, 3, 5, 7) and 5 (2, 4, 6, 8): one run's worth of a linear drift
         stayed on the difference. The maintainer had been correcting the
         grouped order, four runs' worth, and stopped at the first
         improvement rather than at the exact cancellation.*
       - The rest of its procedure is registered when the session is
         prepared, before it runs.
     - **A run that fails a run-level check** is not one of the eight. What
       replaces it is for the stopping rules, not written yet, as for a
       counted run.
     - **Its acceptance is the arm test,** which plays the operational
       reading's part for round 0. Round 0 is one block, so it has no
       reading of record.
       - **The arms' difference:** D = (the worker runs' mean x) − (the
         synchronous runs' mean x).
       - **The pooled within-arm standard deviation:**
         s_p = √(Σ (x − its arm's mean)² ÷ 6), summed over the eight runs,
         each about its own arm's mean, so that the arms are not assumed
         equal. 6 = (4 − 1) + (4 − 1) degrees of freedom.
       - **The threshold:** A = t(0.975; 6) × s_p × √(1/4 + 1/4) = 2.4469 ×
         0.70711 × s_p = **1.7302 × s_p**: the two-sided 5% critical
         difference of Student's two-sample t test with four runs an arm.
       - **The block is rejected when |D| > A.** Two-sided, because neither
         arm is a treatment, so neither direction is the benign one. M3's
         clause (its runbook's step 8) was one-sided because its worker arm
         was the treatment, and a steadier worker was no defect.
       - **Why the arm test matters past round 0:** on the static clip,
         detection is the only part of a frame that differs between the
         arms, and it runs to one lock, in the warm-up loop. An accepted
         round 0 finds the two paths one population of repeats rather than
         assuming it, which is what lets a block's baseline arm hold either
         path.
       - **Its power:** the probability that the arm test rejects a block
         whose arms truly differ by δ, σ being the true run-to-run standard
         deviation. It is the probability that a noncentral t with 6
         degrees of freedom and noncentrality δ ÷ (σ × √(1/4 + 1/4)) =
         √2 × δ ÷ σ lies beyond ±2.4469, integrated over the χ²
         distribution with 6 degrees of freedom; simulating 10⁶ blocks at
         1, 2, 2.5 and 3 σ agreed within 0.001.

         | the arms' true difference δ | 0 | 0.5 σ | 1 σ | 1.5 σ | 2 σ | 2.5 σ | 3 σ |
         |---|---|---|---|---|---|---|---|
         | blocks rejected | 0.050 | 0.092 | 0.223 | 0.430 | 0.657 | 0.836 | 0.939 |

         The first column is the false-rejection rate, by construction. In
         px the row depends on σ, so round 0's record restates it with s₀.
         **A gross-abnormality filter (item 1):** an arm difference of one σ
         passes 1 − 0.223 = 0.777 of the time, about four times in five.
     - **If it is accepted, s₀** is the standard deviation of all eight
       values, with 7 degrees of freedom, the arms' equality now tested
       rather than assumed. Its 95% interval runs from s₀ × √(7 ÷ 16.0128)
       to s₀ × √(7 ÷ 1.6899), that is from **0.6612 s₀ to 2.0353 s₀**, a
       factor of 2.0353 ÷ 0.6612 = 3.08; 16.0128 and 1.6899 are the χ²
       distribution's 97.5% and 2.5% points with 7 degrees of freedom. s₀
       is the operational reading's reference for every round.
     - **Why not M3's four alone.** Four runs give 3 degrees of freedom: an
       interval for the standard deviation from √(3 ÷ 9.3484) = 0.5665 to
       √(3 ÷ 0.2158) = 3.7285 times the estimate, a factor of 3.7285 ÷
       0.5665 = 6.58. A threshold derived from them could sit anywhere
       across that factor, which the maintainer ruled wider than any effect
       M4 hopes to detect (2026-10-14).
   - **The within-run check.** Each run's four counted loops are read one
     at a time (item 2): for round 0, 32 per-loop values, in a layout of
     eight runs by four loops, read unweighted. Its residual mean square,
     with (8 − 1) × (4 − 1) = 21 degrees of freedom, is the within-run
     term. F = (the runs' mean square) ÷ (the residual mean square), on 7
     and 21 degrees of freedom, against its 95% point, 2.4876, says whether
     the runs differ by more than sampling within a run makes them differ.
     - **It gates nothing.** The clause compares runs, so its error term
       must be the run-to-run spread, which the within-run term cannot
       replace.
     - **What it is for:** when a round's spread moves (item 6), it says
       whether the movement is between runs, the device's state from run to
       run, or within them, loop to loop.
   - **M3's four: an independent estimate, and a weak comparison, gating
     nothing.** They are four consecutive runs in one block, the population
     the clause needs (above), from another Chrome and another harness.
     They are put through round 0's rule with two runs an arm, and reported
     beside round 0's: s_p with 2 degrees of freedom, and A = t(0.975; 2) ×
     s_p × √(1/2 + 1/2) = 4.3027 × s_p; their standard deviation, s_M3,
     with 3; and the within-run check with (4 − 1) × (4 − 1) = 9 residual
     degrees of freedom.
     - **They are useful because they differ:** Chrome 153, against round
       0's 154. But they differ in more than the browser. Between M3's
       `0304390` and `37dc6d4` the page and its harness changed (its
       guards, and the one bundle both arms now load:
       [#111](https://github.com/webarkit/webarkit/pull/111),
       [#113](https://github.com/webarkit/webarkit/pull/113)), while the
       tracker's source did not (`packages/nft-tracker/src` changed in
       comments only). So a difference between the two estimates cannot be
       attributed to Chrome.
     - **How the two are compared:** F = (s₀ ÷ s_M3)², on 7 and 3 degrees
       of freedom, two-sided 5%. Between 0.1698 and 14.6244 the two are not
       told apart. With 3 degrees of freedom on one side, that is a weak
       comparison, and the record labels it so beside its result. Outside
       that range, the spread moved between M3's session and round 0's,
       for a reason this comparison cannot name, and every comparison with
       M3's figures carries it.
4. **The margin, and the set it is taken over.**
   - **Per block, for each reading:** the threshold less the block's own
     value, both with their inputs (for k = 2, operationally,
     3.3441 × s₀ − |x₁ − x₂|), and for round 0, A − |D|. The nearest real
     value is the block's own. The block's record gives both readings with
     their inputs. No margin is given here: no block of M4's has run.
   - **The set is a subset of the committed data; this is what is missing,
     and why.** The candidates were every committed export on
     `pinball-static.mp4`, tracking or stateless, and the one export on
     Chrome 154, inventoried on 2026-10-14.
     - **Round 1's static baselines**
       (`2026-09-28-tab9-tuning-r1-baseline-static.json` and
       `-baseline-static-repeat.json`), which #103 named as inputs, are
       out.
       - **They ended by Stop.** `?loops=` did not exist yet, so no run
         could end by itself. Rounds 1 and 2 were run as 2026-09-26's
         runs were, by a script that "pressed Stop and saved the page's
         export unchanged" ("A device session", and 2026-09-26's "How the
         runs were made", above). Their exports record no `run`, so
         validity rule 1 cannot be read on them, and by the procedure they
         would fail it.
         A clause calibrated on runs that the rule beside it would not
         count is incoherent. This reason alone excludes them.
       - **The target.** Round 1 ran the 64-patch target (`4af6a7fb…`);
         M3's runs and the campaign's read the 48-patch one (`9e8eb486…`).
         Round 2's 48-patch candidate read `jitterPx` 0.144 against its
         64-patch brackets' 0.160 and 0.167, aligned against the stateless
         run: 10.0% and 13.8% lower. That is one run, and a window itself,
         but a difference of that size is more than the spread being
         measured.
       - **The window.** 300 frames, the last before Stop, starting
         wherever Stop left them: at 7.700 s with 2 wraps in the baseline,
         at 6.433 s with 1 in its repeat. Two such runs do not cover the
         same footage; a `?loops=4` run covers exactly four loops.
       - **No loops.** A window has neither a warm-up loop nor counted
         loops, so item 2's reading does not exist on it.
       - **What the window does not explain.** Over their windows, round
         1's two baselines moved 0.1476 → 0.1552 px, by 0.0076 px (M3's
         record). M3's four counted-loop runs span 0.14163 to 0.14240 px,
         0.00077 px, a tenth of it.
         - The window does not account for that. On their 168 common
           media times (`compareExports`, which reads the same footage in
           both), the two baselines read 0.1476 and 0.1568 px, 0.0092 px
           apart: more than over their windows.
         - What the tenfold difference comes from is not shown. Two
           candidates are the time between the runs, 19 minutes against
           about 10 for M3's whole static block (07:35:46 to 07:46:07),
           and the target. On common footage it is 0.0092 ÷ 0.00077 =
           11.9, twelvefold, and #123 holds the question. One pair's
           difference over about 210 frames against four runs' range over
           about 820 each gives the size of the question, not a ratio of
           two spreads.
         - *The ruling of 2026-10-14 kept this bullet's first wording:
           that the tenfold difference was consistent with the window
           explanation, without proving it. The independent check of this
           text, before it was committed, found the common-footage
           comparison above, which goes against it.*
       - **Excluding it as an input is not discarding it.** Round 1 stays
         in the record as what it showed: movement between the first and
         last runs of one session, 19 minutes apart, which the plan read as
         drift's signature, and which bracketing exists to cancel (round
         1's results, and "A device session", above).
     - **Every other static `tracking` run from before M3 is out for the
       first reason, and all but one for the second:** M2's
       `2026-09-26-tab9-ondevice-tracking-static.json` and
       `-static-repeat.json`; round 1's `iter20-static`, also a treatment,
       a cap of 20; and round 2's `baseline-static-1` to `-3` (64 patches),
       `p32-s16-static` (32) and `p48-s16-static` (48, `9e8eb486…`, before
       its adoption). Each ended by Stop, with no `run` record and no
       loops.
     - **The Oppo A72's**
       (`2026-09-26-oppo-a72-ondevice-tracking-static.json`): another
       device. Devices are not pooled: jitter is more device-specific than
       anything else measured here.
     - **The pre-flight run**
       (`2026-10-13-tab9-m4-preflight-sync-wall.json`): the one Chrome 154
       export, but on the wall clip.
     - **The static `stateless` runs,** sixteen on Tab_9_WiFi on
       `pinball-static.mp4`, from 2026-09-24 to 2026-10-01, and the Oppo
       A72's one: another pipeline.
     - **What remains:** M3's four, an independent estimate (item 3), and
       the calibration block, not yet run, round 0's input.
   - **The Chrome caveat.** Every static export read so far is Chrome 153,
     by the exports' reduced user agent; every run the clause will judge is
     Chrome 154. That is why round 0's input is a block on 154, not M3's
     four. Every comparison with M3's four carries the caveat, and none is
     paired.
5. **What happens to a rejected block, and who decides.**
   - **The rules decide, without discretion:** a reading that rejects a
     block rejects it, and nobody overrides either reading, either way.
   - **The operational reading decides a redo; the reading of record
     decides entry.** A block the operational reading rejects is redone at
     once. Whether a block enters the analysis, including one the
     operational reading rejected, is decided by the reading of record at
     the round's end.
   - **Every block is recorded.** Its exports are committed under their
     names, and both readings, with their inputs, are in the session
     record. A block the reading of record rejects enters no derivation and
     no comparison. It is recorded because a rejection is the null control
     firing on real data, and how often it fires is part of what item 6
     reads. A run the loop-wrap rule refuses is the opposite case, a
     rejected sample that is not recorded: that rule judges a run, and this
     clause a block.
   - **Its comparison goes with it.** The block's treatment runs are
     recorded, and enter or stay out with the block.
   - **It is redone once.** The redone block's files continue the repeat
     index (`<k>` 5 to 8, for the calibration block), as M3's re-run wall
     block did. If the redo is rejected too, the round stops, and the
     maintainer rules on what follows: no third block runs without that
     ruling. The stopping rules, when they are written, take this in. For
     round 0, the arm test's rejection is the one that counts here.
   - **The cap is what bounds the clause's residual selection** (item 1):
     every redo keeps a block for its quiet conditions, so the number of
     redos is the number of chances the campaign gives itself to keep only
     quiet ones. That is the cap's job, not procedural convenience.
6. **When it is read, and revisited.** On the campaign device, Tab_9_WiFi,
   only: desktop values and other devices are not read by it.
   - **It is read per block, as part of the block:** operationally at the
     block's end, and of record at the round's end. No separate baseline
     block has to come before a round's counted runs. *Corrected on
     2026-10-14 by the maintainer: this item said the clause is read
     "before the first counted run of each round, on that round's baseline
     block", written with one baseline per round in mind. With the clause
     read per block, the ordering question the plan had named, a baseline
     block spread across a session that could not all come before its
     first counted run, no longer arises.*
   - **The one figure carried from round to round is round 0's s₀:**
     always in the operational reading, which is provisional, and in the
     reading of record only when it binds there, below 7 degrees of
     freedom (item 3). Otherwise the reading of record is each round's own.
   - **Read at each round's end:**
     - each block's two readings (item 5);
     - the round's within-block spread against round 0's: F = (s_r ÷ s₀)²,
       on the round's degrees of freedom and 7, two-sided 5%, its bounds
       computed per round. Outside them, the movement is recorded with the
       within-run check's reading of it, and the round goes on. Its jitter
       figures are not compared with round 0's as if both had one spread;
     - the Chrome build of each of the round's sessions (the setup's item
       5) against round 0's. A change is recorded; the reading of record,
       on the round's own blocks, covers it.
   - **What revisits the form itself:** a block and its redo both rejected
     (item 5). The premise of the back-to-back design, a state frozen
     within a block, has then failed twice running on that round's
     pipeline, and the maintainer rules before the round goes on.

**The scaled-step schedule stays descriptive.** It changes its own sample
between runs on the same machine (#107, "What it must show"), so it never
enters a paired comparison, and no figure of it reaches this clause.

### Round 0, the calibration block: the session's procedure (2026-10-14)

Registered on 2026-10-14, before the session runs, as item 3's round-0
bullet requires ("the rest of its procedure is registered when the session
is prepared, before it runs"). The session's brief was the maintainer's,
given in a chat; by "What the plan rests on", above, it binds only as it is
written here. One point of it was settled against the plan before this text
was written: the brief gave each run its own `?run=<n>`, while the round-0
bullet reads rule 3 on the pinned string's first form without `&run=`. The
maintainer ruled for the plan, so `run.order` is `null` in all eight.

**Who does what.** The session's PC runs the server, the tunnel, the link
monitor, the command that opens each run, the pull of each export and the
checks. The maintainer, at the tablet, types the device label, presses
Start and then Download JSON, keeps the page in the foreground, and closes
the run's tab.

**Before the first run,** once, each result in the session record:
- the provenance runbook's steps 1 to 4: the guard diff against `37dc6d4`
  and the clean tree print nothing; `curl -sI` reads `Cache-Control:
  no-cache, no-store, must-revalidate`; `examples/dist/provenance.json`
  names head `37dc6d4…`, `clean: true`, an empty `dirtyPaths` and the
  bundle `3a2567c15d59…`, and the files on disk hash as it says;
- the target's SHA-256, `9e8eb486…` (rule 3), and `stall-check.mjs`'s,
  `cccb475b…`, equal to the copy embedded in M3's record (the setup's item
  6);
- on the tablet: Chrome's cached files cleared, no `bench-nft-*.json` in
  the download folder (step 7), and the full build read from
  `chrome://version` (the setup's item 5);
- **the link quiet:** no `connection terminated` line naming the device in
  adb's log for five minutes before run 1. This is a readiness condition,
  not a validity rule: a drop during a run invalidates that run anyway (the
  setup's item 4), and this keeps a flapping link from spending the
  session's re-runs.

**The order and its names.** `<date>` is the session's.

| Position | Path | Export |
|---|---|---|
| 1 | sync | `<date>-tab9-m4-calibration-sync-static-1.json` |
| 2 | worker | `<date>-tab9-m4-calibration-worker-static-1.json` |
| 3 | worker | `<date>-tab9-m4-calibration-worker-static-2.json` |
| 4 | sync | `<date>-tab9-m4-calibration-sync-static-2.json` |
| 5 | sync | `<date>-tab9-m4-calibration-sync-static-3.json` |
| 6 | worker | `<date>-tab9-m4-calibration-worker-static-3.json` |
| 7 | worker | `<date>-tab9-m4-calibration-worker-static-4.json` |
| 8 | sync | `<date>-tab9-m4-calibration-sync-static-4.json` |

Each position's URL is
`http://localhost:8093/examples/bench-nft.html?mode=tracking&target=wnft&detection=<path>&clip=pinball-static.mp4&loops=4&window=2000`.

**Each run, in order:**
1. `adb -s Tab9WEEA0001504 reverse --list` shows `tcp:8093 tcp:8093`. If
   it does not, the run does not start: the tunnel is restored, and the
   record says so.
2. The link monitor begins.
3. The URL is opened with rule 3's one command, and written to
   `<the export's name>.url.txt`.
4. At the tablet: the device label `Tab_9_WiFi`, Start, the page in the
   foreground until the status reads `done`, then Download JSON. A refused
   Start is not a run: its remedy is applied, the URL is opened again by
   the same command, and Start is pressed again.
5. The export is pulled from the tablet's download folder with `adb pull`,
   unchanged, and renamed to its position's name. The link monitor ends
   after the pull, and its log is `<the export's name>.link.txt`.
6. The run-level checks, before the next run: validity rules 1 to 3, the
   link's verdict and the stall check. They read no jitter value. No
   `jitterPx` is read, by anyone, until the eighth run's checks have passed.
7. The run's tab is closed, so that every run starts with the same tabs
   open.

**A run that fails a run-level check** is not one of the eight: one ended
by Stop, one with `run.failure` set, one the loop-wrap rule refuses, a
drop, or a failure of rule 2, rule 3 or the stall check.
- **It is re-run once, at once, at its own position,** so the order stays
  S W W S S W W S.
- **Its export and logs are not copied into `docs/benchmarks/`.** The
  record names the run, its time and the check it failed.
- **If the re-run fails too, the session stops,** and the maintainer rules
  before anything else runs. This rule is this session's only; the
  campaign's stopping rules are still to be written.

**After the eighth:**
- step 6, the clean tree, again;
- step 7's count and identity, read for round 0: eight exports, each with
  its `.url.txt` and `.link.txt`; `run.order` `null`; `loops.loopCount` 4;
  `bundledClip` `pinball-static.mp4`; `detection.path` its name's; and
  `provenance.manifest.head` `37dc6d4…`;
- then, and only then, item 3's computations: the eight values by arm; the
  arm test; if it accepts, s₀ with its interval and the operational
  thresholds; the within-run check; and M3's four beside them;
- if the arm test rejects, item 5's redo: once, in the same order, with
  `<k>` 5 to 8.

**What is committed:** the eight exports, their `.url.txt` and `.link.txt`,
and the session record, `<date>-tab9-m4-calibration-session.md`, which
holds the Chrome build, each run's checks, any re-run, and item 3's
computations with their inputs.

### Round 0's result (2026-10-14)

Added after the block ran, below its registered procedure, which stays as it
was. The session record, with every input, is
[`2026-10-14-tab9-m4-calibration-session.md`](./2026-10-14-tab9-m4-calibration-session.md).
The independent read of the write-up, which recomputed every figure from the
exports, is
[`2026-10-14-tab9-m4-calibration-audit.md`](./2026-10-14-tab9-m4-calibration-audit.md).

- **The runs:** eight runs in the order S W W S S W W S, on Chrome
  154.0.8037.126. Every one passed its run-level checks at its first attempt,
  so none was re-run.
- **The arm test accepts the block:** |D| = 0.0012953 px ≤ A = 1.7302 × s_p =
  0.0019834 px.
- **s₀ = 0.0012672 px,** on 7 degrees of freedom, with a 95% interval of
  0.0008378 to 0.0025790 px.
- **The operational reading,** for a block with two baseline runs: reject
  when |x₁ − x₂| > 3.3441 × s₀ = 0.0042375 px, from the unrounded
  s₀ = 0.00126716 px.
- **Against M3's four:** F = (s₀ ÷ s_M3)² = 14.1030, on 7 and 3 degrees of
  freedom. That is inside 0.1698 to 14.6244, so the two are not told apart; it
  is a weak comparison.
- **Neither redo rule was exercised.** Added on 2026-10-14, at the
  maintainer's instruction.
  - No run failed a run-level check, so the session's rule, a failed run
    re-run once at its own position, never ran.
  - The arm test accepted the block, so item 5's rule, a rejected block
    redone once, with `<k>` 5 to 8, never ran either.
  - A rule that has never run is a rule nobody knows works. Item 5's redo
    enters round 1 untried: its file naming, its place in the order, and the
    stop after a second rejection have not yet met a real rejection.
  - The session's re-run rule was registered for that session only. What
    replaces a failed counted run is for the campaign's stopping rules, not
    yet written.
- **The cost of a frame moved within the block.** `acquire` p50 was about
  28 ms in six runs, 42.1 ms in run 3 and 37.3 ms in run 5, while the
  tracker's own steps moved by at most 0.2 ms at p50.
  - That refutes, for round 0, a fact the plan quoted from M3: that round
    0's arms run at one cost of a frame.
  - The cost was balanced between the arms: mean `acquire` p50 was 30.37 ms
    in the sync arm and 31.55 ms in the worker arm.
  - The exclusion of common media times stands on the general reason, as
    the registration already said.
  - Across the eight runs, `acquire` correlates with `jitterPx` at
    r = 0.4275. As a test, that is t = 1.158 on 6 degrees of freedom,
    p = 0.291: not shown.
  - Without run 3, r = 0.004. So `acquire` does not predict `jitterPx`
    beyond run 3, and eight runs cannot exclude a moderate relation.
  - **Archived as a report, and no rule changes on it** (the maintainer's
    ruling, 2026-10-14). A true r of 0.43 would be detected about 18% of the
    time, so a moderate relation is not excluded.
  - The session record has the figures.
- **Three claims of the maintainer's review were refuted by the data:**
  - that the `acquire` shift is a mechanism for the slow state;
  - that the block's acceptance was partly luck;
  - that the block took ten minutes.

  The session record says what refuted each.
- **The corrections did not erode the result.** The eight values, the arm
  test, s₀, its interval and the k = 2 threshold are unchanged by three
  independent reads.
  - The split that ran made the arm test's margin smaller than 58 of the 70
    splits of its eight values would, and the block passed anyway.
  - That is the record's correction of the "partly luck" claim, in the
    session record.

### A correction's account is not part of the record it corrects (2026-10-14)

A rule for round 1 onward. The maintainer ruled it on 2026-10-14, after round
0's record closed and before round 1.

- **The session record** holds the measurement and its verdicts.
- **The audit record** holds who found what, and what became of each
  finding. It is signed, naming who wrote each entry, and it is not re-read.
- **Reads check the session record.** The audit record is outside every
  read's scope.

**Why.** Round 0 had four independent reads
([`2026-10-14-tab9-m4-calibration-audit.md`](./2026-10-14-tab9-m4-calibration-audit.md)).
- **What they found:** after the first, none found a wrong figure, and every
  one found an overstated verdict.
- **Where the overstated verdicts sat:** the last read placed them all in
  sentences saying what a computation or the record means. In that read
  they were in the record's account of its own correction.
- **The structural argument:**
  - A read that checks the account checks text the previous correction
    wrote.
  - So every read produces a fresh unread layer.
  - So the process cannot end by construction, whatever stopping rule sits
    in front of it.

  The rule rests on this argument.
- **What it does not rest on:** the fourth read's diagnosis, that the
  looseness comes from newly written summary sentences rather than from one
  author. The maintainer took it over his own two, but it is a conjecture,
  not measured (#102 Part 4's fourth rule).
- **Round 0 is not changed by it.** Its record closed under the rule
  committed before its last read: that read's findings, D1 and D2 among
  them, stay recorded as found and not fixed.

### The instrument, the subject and the inputs (2026-10-14)

[#124](https://github.com/webarkit/webarkit/issues/124)'s resolution,
registered on 2026-10-14, before round 1 and before any counted run. It
binds from round 1. Round 0 ran under the setup as first written, at
`37dc6d4`, and nothing here changes it.

**The problem, #124's.** The setup held every counted run at one commit,
`37dc6d4`, and its guard diff covered `packages`. So the freeze held the
tracking pipeline as well as the instrument, and no round's pipeline could
reach a counted run. Meanwhile #114's criterion and the jitter clause read
each round against its own pipeline.

**The ruling, and its two corrections.**
- **The ruling.** On 2026-10-14 the maintainer ruled, in #124, that the
  freeze confused two things: the instrument, frozen for the campaign, and
  the subject, which changes every round.
- *Corrected by the maintainer the same day; the error was the
  maintainer's.* That two-way split had the wrong shape. Of the four
  details #124 left open, only one, `scripts`, falls on either side, as
  instrument. The other three fall on neither:
  - the packages' `package.json` files, the lockfile and the packages'
    tests, which #124 asked about together;
  - the toolchain;
  - the target.

  So the ruling takes three categories, a place for what falls in none of
  them, and a line on the toolchain.
- *Corrected again by the maintainer the same day; the error was the
  maintainer's, and the second shape error in this split that day.* The
  categories were first drawn by directory, and the directory is the wrong
  discriminator.
  - **The role decides the category, not the path.** A file that supplies
    reference values to a counted measurement is an input, whatever folder
    it lives in.
  - So items 2 to 4 below are read by role: item 3 lists the inputs that
    live in the subject's directory or in the packages' tests, and items 2
    and 4 except them.
  - [#128](https://github.com/webarkit/webarkit/issues/128) raised the case
    that showed it, #90's sweep. What the rule catches is under "The role
    rule's sweep", below.

1. **The instrument:** `examples/bench-nft.html`; `examples/js`, the
   metrics module among its files; and `scripts`. Frozen for the whole
   campaign: if it changes, what is measured changes.
   - **Attested by the served files' hashes in the manifest, byte-identical
     across every round.** `provenance.manifest.served` holds the page and
     its `examples/js` modules, nine files, each with its SHA-256. Start
     compares them with the bytes the server serves (the runbook's step 4).
   - **Except `scripts`, which is never served.** The manifest cannot see
     it; only the guard diff can (below). Among its files is
     `scripts/build-provenance.mjs`, which writes the manifest. So the
     manifest cannot attest its own producer.
     - **It is the blind-check family, one level up.** Start refuses a run
       whenever its check is blind, unable to see what ran (the runbook's
       step 4). The manifest cannot see what made it, and nothing refuses.
     - **For this campaign, the guard diff carries it.** After the
       campaign, the manifest records its producer's SHA-256
       ([#127](https://github.com/webarkit/webarkit/issues/127)).
2. **The subject:** `packages/*/src/`, the tracking pipeline, except a file
   there that supplies reference values to a counted measurement (item 3).
   It changes every round: the change is the treatment.
   - **Attested by the manifest's `sources` and the round's head.** The
     round's build runs at its head on a clean tree (`clean`,
     `dirtyPaths`). `sources` gives each file under `packages/*/src/` its
     SHA-256 and git blob id, which a reader compares with that head's
     tree.
   - **So the bundle's hash differs from round to round, and the served
     files' hashes do not.**
     - The bundle, `examples/dist/webarkit-packages.mjs`, is built from the
       packages, so `3a2567c15d59…` is round 0's only.
     - The nine served files are instrument, and keep their hashes at
       `37dc6d4` in every round's manifest.
     - That a change to the subject reaches the bundle was produced on the
       unmutated build by the independent check: a name exported from a
       package's source changed the bundle's hash
       ([#120](https://github.com/webarkit/webarkit/issues/120), BB8).
3. **The inputs:** what the build and the runs read, and no round changes.
   Frozen like the instrument, but each attested by a content hash recorded
   for it, rather than by Start's check of what is served. The root
   `package.json`, which has none, is the exception (below).
   - **The target, `examples/targets/pinball.wnft`:** validity rule 3
     already reads `target.sha256`.
   - **The clip:** decided below. It did not bind round 0.
   - **`package-lock.json`:** frozen. A dependency change is not a
     treatment, and it would confound every round: the bundle embeds
     jsfeat-next. `sources` hashes the lockfile. The manifest's
     `dependencies["@webarkit/jsfeat-next"]` records the lockfile's entry,
     with its `integrity`, the version installed, and the SHA-256 of the
     file the bundle embeds.
   - **The `package.json` files:** frozen, for the same reason. The
     packages' own are in `sources`. The root's is not, so, like `scripts`,
     only the guard diff carries it, and #127 holds it too.
   - **`@webarkit/jsfeat-next` stays at `^0.17.0` for the campaign**
     (2026-10-15): the consequence of the two freezes above for the one
     dependency the bundle embeds, and it expires with them. jsfeatNext
     1.0.0 (published 2026-09-30) and 1.1.0 (2026-10-15) both exist. This
     deferral covers both, and any later 1.x. What changed between 1.0.0
     and 1.1.0 is unreviewed; review it when the upgrade is taken up, not
     before. The upgrade is #94.
   - **The packages' `tsconfig.json` and `tsconfig.test.json`:** not named
     by the ruling. They are in `sources`, and they are not the subject, so
     they are inputs. Every `sources` entry outside `packages/*/src/` is an
     input.
   - **#90's ground truth:** the files that supply the reference values of
     M4's correctness half (#104 to #106), in the packages' tests. Frozen,
     and hashed where they lie, by their SHA-256 at `37dc6d4`:

     | Path | SHA-256 |
     |---|---|
     | `packages/nft-tracker/test/tracking/track_frame.test.ts` | `cc6c70bcf3d5dbe4122698bb35584f74048bee5598b10ab85075376e1f262973` |
     | `packages/nft-tracker/test/tracker_state_machine.test.ts` | `f40e97d4d90dc863fc26c6c3efcc6fc3b09bdf79593399f3d51ef1ea356bcce3` |
     | `packages/nft-tracker/test/fixtures/tracking_target.ts` | `9407d82ec31bb4c4510a1b230062d3ed09994de69c4101f4f0f98bca1348209a` |
     | `packages/nft-tracker/test/fixtures/warped_frames.ts` | `0afb9e6dc0bbe7ebf1d9cf264926e837e6ad2bd8b94a4bee9d725afb3d886e97` |
     | `packages/nft-tracker/test/fixtures/pgm.ts` | `523c80d9e4f6a1beec41e4fda9f289da1f2badc0fe83a2be9d5364ce5ca7befc` |
     | `packages/nft-tracker/test/fixtures/seeded_rng.ts` | `fb7883c55c47ec31140fc7fc75d0543f5f4b59909887872c9869da5b0d691f82` |
     | `packages/nft-tracker/test/fixtures/pinball-target-640.pgm` | `1c82be7f22b00e04a9d878912955330e6f6a212f07da668f4ec7c94e760487e3` |

     - **Why these seven:** the sweep and the synthetic sequences, and the
       five fixtures they read: the target's image and its reader, its
       patches, the renders, and the seeded random numbers the renders and
       the sequences draw. Both tests also read
       `examples/targets/pinball.wnft`, the target above.
     - **No manifest hashes them,** since `sources` holds only `src/`. The
       hashes here and the guard diff carry them, as the guard diff carries
       `scripts`.
     - **They move out of `test/` after the campaign:**
       [#130](https://github.com/webarkit/webarkit/issues/130).
   - **#105's oracle:** `packages/cv-backend-jsfeatnext/src/`, which the
     subject's directory holds.
     - **Its role:** the tracker's pose comes from its
       `poseFromHomography`, the closed form that IPPE replaces. #105 reads
       IPPE's pose against it twice: as the closed form, render by render,
       and as the oracle, where the two should agree. So by role it is an
       input.
     - **The oracle and the subject overlap,** and that is why this package
       sits outside the subject. While #105's comparison stands, no
       treatment inside `packages/cv-backend-jsfeatnext/src/` is within
       M4's reach, because it would move its own reference.
     - **It costs nothing today:** #105 already requires that no backend be
       modified. Its files are in `sources`, so the manifest hashes them.
     - *The agent writing this section applied the role rule here, beyond
       the directories the ruling named; the maintainer confirmed it on
       2026-10-14.*
4. **Outside all three: the packages' tests.** Not served, not built into
   the bundle, and already absent from `sources`. The packages' tests are
   free to change, except any file that supplies reference values to a
   counted measurement: those are inputs (item 3).
   - **The consequence.** A test-only change moves `dev`, so the next
     build's `head` changes while the served bytes are identical. `head`
     differing across rounds is by design. What a round ran is carried by
     the served files and by the subject's declared sources, `sources`, not
     by `head`.
   - **The same three conditions hold for more files,** which are outside
     all three for the same reason, but only where nothing in them plays an
     input's role: `examples/test/`, and what `packages/` holds outside
     `src/` and outside `sources` (the packages' READMEs and agent files,
     `packages/nft-tracker/bin/` and `packages/nft-tracker/scripts/`).
   - **#90's sweep is settled by the role rule** (#128): its ground truth is
     an input, listed in item 3.
5. **The toolchain,** the manifest's `toolchain` (`node`, `esbuild`), is
   identical across all rounds. A change invalidates the campaign unless it
   is re-baselined with a new round 0.
   - *Round 0's is node `v24.21.0` and esbuild `0.28.2`, in its exports'
     manifests (#124's comment of 2026-10-14). It was built outside the pin
     that `.nvmrc` then held. The pin was aligned to it on 2026-10-14, and
     what CI ran until then is recorded beside the pin (`AGENTS.md`,
     "Environment & commands").*
   - **A measurement campaign stays on the machine it started on**
     (2026-10-15): the toolchain above is attested per build, but the
     machine's decoder, scaler and clocks are not, so a change of machine
     is a change of instrument the manifest cannot see. Code work runs on
     any machine. Campaign-scoped: it expires when the campaign closes.

     *Addendum, 2026-10-19: when the campaign closes is now defined, by
     the campaign milestone's closing criterion: "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)", entry 2, below.*

**The role rule's sweep.** The rule was applied on 2026-10-14 to
`examples/test/` and to what `packages/` holds outside `src/`, against the
counted measurements registered so far and those #104 to #106 name.
- **It catches #90's ground truth, and nothing else there:** the seven files
  of item 3.
- **What it does not catch:**
  - **Generators.** `packages/nft-tracker/test/fixtures/make-fixtures.mjs`
    and `packages/nft-tracker/bin/compile-target.mjs` made two of the
    inputs, the image and the target. They supply nothing to a
    measurement, and what they made is hashed.
  - **A test that reads frozen fixtures.**
    `examples/test/detection-worker-core.test.mjs` imports `pgm.ts` and
    `warped_frames.ts`. It supplies nothing to a counted measurement, so it
    stays free.
  - **Everything else there:** the other tests and fixtures, the READMEs
    and agent files, `bin/` and `scripts/`. None supplies a reference value
    to a counted measurement.
- **Beyond those directories, it catches #105's oracle** under
  `packages/*/src/` (item 3).
- **When the correctness half is registered,** any file it names as a
  source of reference values is an input by the same rule.

**The clip joins validity rule 3 from round 1, read beside the export
rather than from it.** [#126](https://github.com/webarkit/webarkit/issues/126)
holds the question, from findings A9 and B10 of
[round 0's audit record](./2026-10-14-tab9-m4-calibration-audit.md). The
maintainer asked that it be decided in this registration; the agent writing
it decided as follows.
- **Why not from the export.** The export does not record the clip's bytes,
  and making it do so would change the page, which is the instrument
  (#126's first fact).
- **What is read instead.** On the session's PC, the SHA-256 of
  `examples/videos/<clip>`, the run's `bundledClip`, when the run's URL is
  opened and again after its export is pulled. Both readings, each with its
  UTC time, are kept beside the export as `<the export's name>.clip.txt`,
  and committed with it, as the recorded URL is.
- **When it passes.** Both readings equal the SHA-256 of that clip's blob
  at `37dc6d4`, compared in full. #126 lists the three clips' hashes.
- **What it attests.** The file the server reads from, at each end of the
  run. Not the bytes the browser decoded, and not a change made and undone
  between the two readings. The recorded URL has the same kind of limit: it
  attests what was asked, not what the browser received.
- **Why per run.** A check before the session alone would attest the
  session, not each run (#126's second fact). The link is attested at both
  ends of every counted run for the same reason (the setup's item 4).

**The campaign's identity** is not a commit, but a sequence of attested
commits, one per round, under the condition that the instrument's served
files are byte-identical across all of them. The inputs and the toolchain
are held with it (items 3 and 5). A reader checks all of it from the
exports of any two counted runs, of one round or of two:
- **Each run fetched what its build attested.** In each export,
  `provenance.refusal` is `null`; for each of the nine paths,
  `provenance.observed.served[path]` equals
  `provenance.manifest.served[path].sha256`; and
  `provenance.observed.bundleSha256` equals
  `provenance.manifest.bundle.sha256`.
- **One instrument.** The two manifests' `served` give each of the nine
  paths the same SHA-256.
- **One set of inputs, on one toolchain.** The two manifests' `toolchain`
  and `dependencies` are equal, as is every `sources` entry that is an
  input: those outside `packages/*/src/`, and those under
  `packages/cv-backend-jsfeatnext/src/` (item 3). The two exports'
  `target.sha256` are equal too.
- **What may differ.** `head` and `builtAt`; `bundle`, its hash and its
  size; and the subject's `sources` entries, with the `bundledInputs` built
  from them. Those say what each round's subject was.

Two exports cannot show `scripts`, the root `package.json` or #90's ground
truth. For those, the reader runs the guard diff's command (below) with the
two exports' heads in place of its two commits, and it shows nothing. And
each run's clip is in its `.clip.txt`.

**What this changes above, from round 1.** Each place carries a dated note
that points here.
- **The setup's item 1, the build.** Each round has its own build, made
  once, at the round's head, on a clean tree, before the round's first
  counted run, and never redone within the round.
  - The record of the round's first session names the head.
  - Every counted run of the round carries that head and that build's
    bundle.
  - A commit after the build moves the checkout's HEAD, and leaves the
    build as it is.
- **The setup's item 2 and the runbook's step 1, the guard diff.** Its
  reference stays `37dc6d4`. It covers the instrument and the inputs, not
  the subject and not what is outside all three. It reads the round's head,
  because `scripts` and the root `package.json` act when the build runs:
  ```bash
  git diff --stat 37dc6d4 <the round's head> -- examples/bench-nft.html examples/js scripts package.json package-lock.json 'packages/*/package.json' 'packages/*/tsconfig*.json' packages/cv-backend-jsfeatnext/src examples/targets/pinball.wnft examples/videos packages/nft-tracker/test/tracking/track_frame.test.ts packages/nft-tracker/test/tracker_state_machine.test.ts packages/nft-tracker/test/fixtures/tracking_target.ts packages/nft-tracker/test/fixtures/warped_frames.ts packages/nft-tracker/test/fixtures/pgm.ts packages/nft-tracker/test/fixtures/seeded_rng.ts packages/nft-tracker/test/fixtures/pinball-target-640.pgm
  ```
  shows nothing. When the checkout's HEAD has moved past the round's head,
  the same diff from `37dc6d4` to `HEAD` shows nothing too.
- **The runbook's step 2, the clean tree.** Its paths gain the inputs the
  server reads from the working tree, the target and the clips:
  ```bash
  git status --porcelain --untracked-files=all -- examples/bench-nft.html examples/js scripts packages package.json package-lock.json examples/targets/pinball.wnft examples/videos
  ```
  prints nothing.
- **The runbook's steps 4 and 7.** The session's commit is the round's
  head. Step 4's build is the round's, made once (this list's first
  bullet); a later session of the round reads that build's manifest, and
  builds nothing.
  Step 7 checks each export's `provenance.manifest.head` against the
  round's head.
- **Validity rule 2.** The head is the one of the run's own round, compared
  in full. `37dc6d4…` is round 0's.
- **Validity rule 3.** "Equal to the package's default" reads the defaults
  of the run's own round, at its head: the defaults belong to the subject,
  and may change with it. The rule also reads the clip's two readings
  (above).
- **The independent check's BB2 note.** The build is now redone once per
  round: the case that note describes as never arising.
  - So BB2's guard runs at each round's build. Its condition still cannot
    arise there: #120 records that this esbuild configuration cannot leave
    an import in the metafile's outputs. The configuration is in
    `scripts`, and esbuild's version in the toolchain, and both are held
    across rounds.
  - #120 also records that BB3's text check, the next guard, covers it.
- **"What it leaves."** Its "No test is added before then" means the
  guards' tests (#120). Item 4 leaves the packages' tests and
  `examples/test/` free to change, except the inputs item 3 lists. The
  glossary's staleness check, `examples/test/glossary.test.mjs`, was added
  there on 2026-10-14.
- **The jitter clause's pointer to #124** now points here.

### #105's criteria, and the pose stage on tracker arms from round 1 (2026-10-15)

Registered on 2026-10-15, before round 1 and before any counted run; it
binds from round 1. Three things, each decided by the maintainer that day
while placing M4's step 3, [#105](https://github.com/webarkit/webarkit/issues/105).

**#105's acceptance criteria are in their own file,**
[`2026-10-15-m4-step3-ippe-acceptance.md`](./2026-10-15-m4-step3-ippe-acceptance.md),
committed before the implementation existed (its commit is the registration)
and read against the first run in a dated addendum at its end. IPPE lives in
`packages/nft-tracker/src/`, the subject; the comparison with the oracle in
`packages/nft-tracker/test/`, which is in none of the three categories (not
served, and it supplies no reference value to a counted measurement), so it
is ordinary code. The oracle, `packages/cv-backend-jsfeatnext/src/`, is
untouched for the whole of #105. The brief for the step cited ADR-0001's
point 7 for the no-import rule; the rule is point 2, and the brief's author
corrected it.

**The `pose` stage is not a measurement on arms that compute the pose in the
tracker.** [#132](https://github.com/webarkit/webarkit/issues/132) holds the
finding with the frozen lines quoted: the page times the stage through the
instrumented backend's `poseFromHomography`, which a tracker on IPPE never
calls, so on the tracking and detection-only arms every `ok` frame's sample
is 0 and `framesForStage` still counts every `ok` frame. IPPE's cost lands in
frame total, and only there. The maintainer's ruling, option A of #132:
- **the zero is a check.** On tracker arms, every `ok` frame's `pose` sample
  is exactly 0. A non-zero sample means the arm still routes through the
  backend's decomposition, so the treatment was not applied, and that run is
  refused as a measurement of the treatment. Registered for #107's validity
  checks before round 1's first counted run;
- **`poseMs` and its percentiles are not reported for tracker arms,** not as
  0 and not as "n/a": the entry states that the stage is not measured on
  arms that compute the pose in the tracker, and points at the check above.
  The stateless arm, which calls the backend's decomposition itself
  (`bench-nft.html:805`), keeps the stage: it is the control;
- **#105's cost claim is read on frame total,** one measured quantity, not on
  total minus the stages;
- **`trackStepMs` keeps its frozen definition** (METRICS_VERSION 1); IPPE is
  not folded into it;
- **a timing the tracker takes of itself** (#132's option B) is never a
  counted metric: it would be produced by the code that changes every round.
  Admissible later as a labelled diagnostic only;
- **re-baselining the instrument is excluded:** it would end this campaign.

**The selection rule has no memory.** IPPE's two candidates are chosen
between per frame, by depth, then by reprojection error over the frame's
correspondences, then by a declared margin under which the frame is
ambiguous and takes the frame's own closed-form pose. One per-run counter,
`NftTracker.fallbackFrames`, counts every frame whose pose is not IPPE's own
estimate, for whatever reason (the maintainer's ruling of 2026-10-15: whenever
the arm does not use IPPE's estimate it is a mixture, and one count bounds
it; each result's `poseSelection.outcome` says which reason fired). No earlier frame enters: the jitter
clause's threshold was calibrated on arms whose per-frame pose does not
depend on the previous frame, a selector with memory would make a wrong
branch self-sustaining and read as lower jitter, and the control's pose has
no history. The rule in full, with the margin's derivation and the headless
ambiguous-frame rates per clip that #107's prediction and refusal threshold
are to be stated from, is in the criteria file (§5, §7 and the addendum).
The whole rule is part of the treatment's definition: if it changes after
round 1's first counted run, the rounds before and after are not the same
experiment.

### What M4's device half measures, and which steps reach it (2026-10-15)

Registered on 2026-10-15, before round 1 and before any counted run of a
treatment, from the maintainer's rulings of that day on #105's
characterisation
([`2026-10-15-m4-step3-ippe-c4-characterisation.md`](./2026-10-15-m4-step3-ippe-c4-characterisation.md),
its third addendum and the correction to it). It binds #107's registration.
The milestone's title is not changed here.

**The finding.** Every value a counted run exports is built by `frameRecord`
in the metrics module, which copies a result's `ok`, `reason`, `state`,
`quality`, `trackLoss`, the step's counts, the timings and the detection
fields, and computes the corners from `result.H` (line 165). No exported
value is a function of the pose. So M4's device half measures **homography
stability** (`jitterPx`, `spreadPx`), **lock behaviour** (`trackTimeShare`,
`detectionLocks`, `firstStepLatency`, the states) and **cost** (the stages,
frame total, `trackStepMs`). Of the milestone's pose work, only #104 reaches
those metrics, and only through which frames are posed.

**#105 and #106: device claims withdrawn as unmeasurable on this
instrument, not refuted.** For each, the treatment is confined to the pose:
#105 replaces the decomposition of `H`, #106 filters `R` and `t`. No exported
value is a function of the pose, so the registered device metric cannot
respond to either, by construction. On #105 this was measured as well: both
arms over every clip of the corpus gave byte-identical corners on all 2,012
common frames and a `jitterPx` difference of exactly 0, which is no
measurement, not no effect. **No round 1 is run for step 3**, and none is to
be registered for step 4's `jitterPx` claim. Their synthetic halves stand and
are where their results live: #105's accuracy result on the rigid sets,
already measured (criteria C1 to C11, their verdicts, the crossover as the
measured interval 7°–10°); #106's lag measurement on synthetic sequences,
when it is written.

- *Addendum, 2026-10-19, the maintainer's ruling of that day: #106 moves
  out of M4 (milestone 5) to M5 (milestone 6). The reason is this
  paragraph's, carried with its consequence in "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)",
  entry 3, below: the claim is not deferred but unmeasurable by this
  instrument, and rescheduling it without a metric that responds to a
  pose treatment meets the same wall. The text above stands as
  registered.*

**#104: a joint claim, or none.** A refusal of a fit flips `result.ok`, and
line 165 then nulls that frame's corners, so `jitterPx` and `trackTimeShare`
move, but because a frame stopped being posed, not because any frame got
better. `jitterPx` can be improved arbitrarily by refusing more frames, and a
metric improvable by declining to measure is not an improvement metric on its
own: the same family as the four checks of 2026-10-15 that could not
distinguish the condition they claim to detect (round 0's session record), a
number that moves for a reason unrelated to the quality it is read as. So
#104's device claim is registered as **jitter and coverage together**, or
not at all:
- the claim: `jitterPx` on the treatment arm against its baseline arm, on
  their common media times, read **beside** the treatment arm's coverage,
  its posed frames over the clip's frames on the same media times;
  - *Addendum, 2026-10-20, the maintainer's correction of that day, the
    maintainer's words verbatim, this bullet's text standing. Every
    passage it rests on was read at `1362a4b`, the head of `dev` on
    2026-10-20.*

    ***What "the same media times" means in the coverage half
    (2026-10-20).** The claim's first bullet reads the treatment arm's
    coverage as "its posed frames over the clip's frames on the same media
    times". That phrase is not to be read as the two arms' intersection. On
    the intersection every media time is one the treatment arm posed, so
    coverage there is 1 by construction, and the refusal for a coverage
    loss beyond the bound could never fire.*

    *The denominator is the clip's frames over the span the comparison is
    read on. That is what this entry's own reason requires: the
    joint claim exists because "`jitterPx` can be improved arbitrarily by
    refusing more frames, and a metric improvable by declining to measure
    is not an improvement metric on its own", so coverage is there to show
    the frames that stopped being posed — and those are precisely the
    frames absent from the intersection. A coverage read on the
    intersection cannot see what the clause was written to see.*

    *The bullet's text stands; this says how it is read. Registered as one
    of the campaign milestone's eight open items on 2026-10-19, and
    answered here.*
- **a pre-stated bound on coverage loss,** with its derivation, to be stated
  here before round 1's first counted run of #104. Its derivation is #104's
  own: the share of right fits the signal refuses on #90's sweep (the step's
  "refuses none of today's right fits" condition), measured on the shipped
  target and on M2's 64 patches, is the refusal the device may show without
  the gain being bought by dropping frames. The number does not exist today,
  because the signal does not: no commit implements it (below);
- **what refuses it:** a jitter gain accompanied by a coverage loss beyond
  the bound is refused, not reported. A jitter gain within the bound is
  reported as a joint result, never as a jitter result alone.
- *Added on 2026-10-16, ruled by the maintainer from #104's Stage 1 probe
  ([`2026-10-16-104-stage1-probe.md`](./2026-10-16-104-stage1-probe.md),
  its items 8 and 9). Three things, in the order they bind:*
  - *The calibration of the outcome comparison on the hand-held clips.
    Round 0's provisional threshold under the null control's jitter clause
    was calibrated on the static clip. The static clip holds no DETECT frame
    in its counted loops, so no refusal reaches its `jitterPx` and it cannot
    express #104. Round 1 of #104 must therefore run on the hand-held clips,
    whose `jitterPx` once the low-inlier detections are refused carries a
    residual three orders of magnitude above that threshold; the figures are
    the probe's. The provisional threshold does not transfer to them, and
    the outcome comparison on those clips needs its own calibration. This
    neither replaces nor extends the clause's block gate, which reads static
    blocks only and is unchanged. Nothing is derived here: a calibration for
    those clips is a separate measurement with its own degrees of freedom.*
    - *Addendum, 2026-10-18, the maintainer's ruling of that day: round 1
      of #104 runs on the wall clip only, `pinball-bench.mp4`. This answers
      item 8's "round 1 needs its own calibration on the clips it uses":
      the clips it uses are one. The reason, with each figure's basis: on
      the wall clip the replicate ratio of `jitterPx` is 1.46 for M3's sync
      arm on the group's common media times under `none`, `X4`, `X6` and
      `X8` (2.07 under `XD`, every detection removed), and 1.53 for its
      worker arm whole-set under every reading, that arm holding no
      detection to exclude and the probe's document printing no common-set
      ratio for it (#137's Stage 1 probe, question 2), with no change to
      the subject. The cost: M4's
      conclusion is scoped to one clip, and item 8 measures the refusal's
      residual differently on the two, 5.30 to 5.33 px on the wall clip at
      A ≥ 12 against 2.33 to 2.36 px on the table clip at A ≥ 8, seeds 1
      to 8, so how the refusal behaves on the table clip is not addressed
      by this campaign. The table clip's sync group, 19.49 on its group
      common media times under `none` and `X4`, is recorded as a known
      limitation of the instrument there, not as a blocker. What round 1
      still lacks before it can be scoped, its effect-size statement, is
      registered below, in "#137's fix follows the campaign, and what stays
      open before round 1 of #104 (2026-10-18)", the paragraph beginning
      "What stays open".*
  - *The treatment's effect on `jitterPx` is not yet decomposed. `jitterPx`
    measures steadiness only where the target stays in view and every pose
    is right (`DEFINITIONS.jitterPx`); on a hand-held clip it computes but
    does not measure that. The probe measured the mechanism by which a
    refusal moves it: frames leave the residual pool of windows that stay
    eligible, and windows drop. Under the real treatment the movement has
    two parts, steadiness and frame selection, and the sign of the selection
    part is unknown; it is not guessed here. Not blindness, since the metric
    responds, but confounding: a number that moves for two reasons where the
    record names one. The claim above already reads the two arms on their
    common media times, which excludes the selection part from the
    comparison by construction; what is open is the size and sign of the
    part a whole-set figure on these clips carries. The measurement that
    settles it is registered, not run: on round 1's exports, read-only,
    recompute `jitterPx` for both arms on their common media times as
    `compareExports` builds them, scattered subsets being admissible under
    the window rule, and set the whole-set difference beside the common-set
    difference. Movement that survives on the common set is steadiness;
    movement that vanishes was selection.*
    - *Addendum, 2026-10-18, the maintainer's ruling of that day. The
      measurement this entry registered "on round 1's exports" was
      performed by #137's Stage 1 probe
      ([`2026-10-18-137-stage1-probe.md`](./2026-10-18-137-stage1-probe.md),
      merged in [#149](https://github.com/webarkit/webarkit/pull/149)) on
      exports that exist: M3's of 2026-10-01, sync and worker, the 20 pairs
      #104's probe's item 9 names, and the tuning pass's 20 pairs, by this
      entry's own procedure, `jitterPx` recomputed for both arms on their
      common media times and the whole-set difference set beside the
      common-set difference. The ruling accepts that substitution for the
      mechanism only, for interpretability and nothing else: no magnitude
      transfers from M3's exports to round 1's, and round 1 calibrates its
      own outcome comparison as item 8 requires (the first entry of these
      three). It is scoped so for two reasons: M3's arms differ by
      pipeline, sync against worker, which is not #104's treatment; and
      item 8 is itself the record of a calibration that did not transfer.
      #104's probe's item 9 had said of this decomposition on M3's pairs
      that "Its result enters neither this file nor the plan", anything it
      changes being "an addendum in its own PR"; this addendum is that
      PR's, and enters the result for the mechanism only. The text above
      stands as registered.*
    - *The result, 2026-10-18, by this entry's own criterion, "Movement
      that survives on the common set is steadiness; movement that
      vanishes was selection". On the 20 M3 pairs the common-set
      difference is identical to the printed digit under the probe's
      readings `none`, `X4`, `X6` and `X8`, and moves by at most 0.28 px
      under `XD`, every DETECT frame removed; the whole-set difference on
      the same pairs moves by up to 83.48 px across `none`, `X4`, `X6` and
      `X8` (`sync-wall-2`'s four pairs, from `none` to `X4`) and by 84.74 px
      with `XD` in scope (the same four pairs, from `none` to `XD`). The
      large movement was selection. Instance: `sync-table-2` against
      `worker-table-1`, +43.60 px whole-set against +0.12 px common-set
      (against `worker-table-2`, +43.54 and +0.27 px). The probe's
      question 1 holds all 20 rows.*
    - *Addendum, 2026-10-20, the maintainer's ruling of that day, his words
      verbatim, this entry's text and its addenda of 2026-10-18 standing.
      #153 is
      [`2026-10-19-104-stage1-effect-size-probe.md`](./2026-10-19-104-stage1-effect-size-probe.md),
      merged in [#153](https://github.com/webarkit/webarkit/pull/153); every
      passage this rests on was read at `34c3ea0`, the head of `dev` on
      2026-10-20.*

      ***The decomposition applies to an exclusion treatment, and there it
      is the only readable form (2026-10-20).** The entry above registers
      the whole-set difference read beside the common-set difference, with
      the reading that movement surviving on the common set is steadiness
      and movement that vanishes was selection. Its addenda of 2026-10-18
      record that reading performed on M3's pairs, for the mechanism only.*

      *This adds what #153 established. When a treatment's whole effect is
      to remove frames from its own arm, a removed frame's media time is not
      in the two arms' intersection, so the common-set difference is zero by
      construction (#153, step 4, second part). For such a treatment the
      pair is therefore not an enrichment of a readable comparison: it is
      the only form in which the treatment is readable at all, and the
      whole-set half carries all of it.*

      *The common-media-times rule is not changed. "That each comparison is
      read on common media times is not open" stands as ruled on 2026-10-14.
      The pair is additive: the common-set half remains the comparison of
      record, and what is added beside it, for a treatment of this kind, is
      the whole-set half and the statement of which half carries the
      effect.*

      *This does not design round 1's comparison. Which arms are paired, the
      basis each half is read on, and what refuses the pair remain the
      campaign milestone's registrations.*
  - *No block gate is defined for a non-static block. The clause's gate
    reads static blocks only, for the reason above, and round 1 runs
    hand-held blocks. A gate must be defined and registered before round
    1's first counted run; none is proposed here. It comes after the
    decomposition: a validity gate for a metric whose reading is not yet
    decomposed would be calibrated on a quantity that cannot be
    interpreted.*
    - *Addendum, 2026-10-18, the maintainer's ruling of that day. As this
      entry stood, no counted run could occur: the decomposition it waits
      on was registered on round 1's exports, this gate "comes after the
      decomposition", and it "must be defined and registered before round
      1's first counted run". The ruling above opens the circularity: the
      decomposition answered on M3's exports supplies what this entry
      asked of it, interpretability, "a validity gate for a metric whose
      reading is not yet decomposed would be calibrated on a quantity that
      cannot be interpreted", and nothing else. The path is open; the
      gate's own quantity and its basis remain undesigned, and nothing
      here proposes either. The text above stands as registered.*

**#104's state, settled (report, 2026-10-15).** Two commits reference #104,
`136f143` and `d92a203` of 2026-10-13, both documentation of #113: the first
makes each tracking default's comment in `src/tracker.ts` say what M3's pass
did to it, and names #104 as where #92's question goes; the second corrects
three lines of the package README the same way. Neither adds code. No part of
the conditioning signal, `d_scale` or `d_orth`, exists in the tree: the only
occurrence of the word is a comment in `src/tracker.ts` (line 274) pointing
at the issue. #104 is specified and unimplemented. One fact from #105's
characterisation bears on its specification: the sweep's second view is not a
plane homography for the camera, and the signal reads `d_scale` 0.0084 and
`d_orth` 0.031 on its exact `H`, so a threshold derived on that view would be
inflated; the separation has to be shown per view.

**#104's state, Stage 1's item 3 (2026-10-17).** Stage 1's item 3 is
complete for #104: four candidates measured on the probe's instrument,
`d_scale`, `d_orth`, the inlier count and the inlier-scaled residual limit,
and the fifth, the single-step scale-change bound, settled by definition
([`2026-10-17-104-stage1-probe-item3.md`](./2026-10-17-104-stage1-probe-item3.md),
its §4, merged in [#144](https://github.com/webarkit/webarkit/pull/144)).
Nothing else about #104's state changes.

**The common-media-times rule is more load-bearing than it was, not less
(2026-10-15).** The resample it exists to neutralise, two runs processing
different frames of the same clip, is now known to be partly RNG-driven:
RANSAC draws from an unseeded `Math.random` through the contract (#24), so
which frames re-detect moves between runs (#137, its seeded measurement).
The rule is unchanged; the source is named.

**The instrument does not change, and no pose metric is proposed here.**
Round 0's calibration is valid only while the served files stay
byte-identical, and #104 may still be measurable under this instrument. Any
pose metric ends this campaign; that sequencing decision is the maintainer's,
and it is not taken in a PR.

- *Addendum, 2026-10-19: no such metric is proposed on this day either.
  The ruling that moves One Euro to M5 rests on there being none: "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)",
  entry 3, below.*

**The milestone is renamed going forward (2026-10-15):** "M4: pose
correctness and homography steadiness", its description saying "homography
steadiness" where it said "steadiness". The reason, in one sentence: no
exported value is a function of the pose, measured on 2026-10-15, so the
device half measures homography steadiness and not pose steadiness. The
rename is not applied to the record behind it; no file, commit or
never-amended text carried the old title.

- *Addendum, 2026-10-19: the title stands. The device reading it names,
  homography steadiness on Tab_9_WiFi, closes the campaign milestone
  (milestone 7) and not M4 (milestone 5), by the maintainer's rulings of
  that day: "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)", entries 1 and 2, below.*

### Counts of LOST frames and of `trackLoss` declare what they count (2026-10-17)

[#143](https://github.com/webarkit/webarkit/issues/143)'s two no-code
items, implemented here and in [the glossary](./glossary.md#lost-never-acquired-or-a-lock-lost);
the reasoning is the issue's and is not restated.

- **The rule.** Every count of LOST frames or of `trackLoss` in the record
  declares which of the two conditions it counts, a frame never yet acquired
  or a lock lost after it was held. A count that does not declare it is not
  a readable figure.
- **The glossary entry** states that LOST covers both conditions and gives
  the sequence rule that separates them from the export alone, pointing at
  the state machine rather than restating it.
- **The rename** to a distinct ACQUIRING state stays deferred to the
  post-campaign window, as #143's body says.

### #137's fix follows the campaign, and what stays open before round 1 of #104 (2026-10-18)

Registered on 2026-10-18, before round 1 and before any counted run of a
treatment, from the maintainer's rulings of that day, taken after #137's
Stage 1 probe
([`2026-10-18-137-stage1-probe.md`](./2026-10-18-137-stage1-probe.md),
merged in [#149](https://github.com/webarkit/webarkit/pull/149)). Each is
his decision, dated and attributed, not a derivation from the probe. The
rulings that answer an entry already in this plan are written beside that
entry as dated addenda, the original text standing, and are not restated
here:

- the registered decomposition, answered on M3's exports for the
  mechanism only, and its result: the entry "The treatment's effect on
  `jitterPx` is not yet decomposed", under "#104: a joint claim, or none"
  (above);
- the circularity at the non-static block gate, opened: the entry "No
  block gate is defined for a non-static block", beside it;
- round 1 of #104 on the wall clip only: the entry "The calibration of
  the outcome comparison on the hand-held clips", the first of those
  three;
- the metric's limitation on hand-held footage: the null control's jitter
  clause, item 1 ("What it rejects"), as an addendum under its first
  sub-bullet, the one that reads "Only static blocks", the shorthand #104's
  probe's item 8 also uses for it.

Four rules the same rulings add to the step protocol are in
[`step-protocol.md`](./step-protocol.md), under "Every check is exercised
both ways", the paragraph beginning "Four rules on the record's figures and
their bases".

**#137's fix follows the campaign.** #137 is a correctness defect
independent of any measurement: a homography fitted on 4 correspondences
has zero residual on its own points by construction and the detection path
accepts it on `h.ok`, while `minTrackedPatches` (8) and the 0.6 px fit RMS
gate belong to the tracking step and never see a detection. It does not
enter M4, for two reasons. The ruling that round 1 runs on the wall clip
only removes the need, for the reason recorded at that entry. And the gate
lives in `packages/*/src/`, the subject ("The instrument, the subject and
the inputs", item 2), so changing it mid-campaign would put the runs
before and after it on different subjects.

- *Addendum, 2026-10-19: this rule concerns a fix applied to every run,
  not a registered arm. #104's implementation lands as the campaign's
  treatment arm and does not fall under it: "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)",
  entry 1, below.*

**#137's measured standing, from #149, beside the ruling so that whoever
takes the fix does not re-derive it.** `X8` is the probe's reading that
matches the gate #137 names, `minTrackedPatches` (8). Under `X8` all eight
replicate groups sit at or below 3.07 whole-set and 2.16 on their group
common media times, and the two groups the probe's first draft called the
table clip's pathology collapse under it, M3's sync table from 17.95 to
1.04 whole-set and from 19.49 to 1.11 on its group common media times, the
2026-09-26 tracking table from 5.50 to 1.00 whole-set (the probe's own
sentence calls the two "the two lowest" under `X8`; its table has the sync
table group at 1.04 against 1.00, 1.02 and 1.03 for the other three table
groups, so the figures are registered and the phrase is not); on the 20 M3
pairs `X8` moves no common-set figure. The exactly-4-inlier detections
number 1,246 over the 37 runs the probe read, 77 with corners, 2 in a
window that was eligible before the exclusion, and `X4` moves `jitterPx`
in 2 runs of 37; where it does, one frame carries the amount, so rare is
not negligible: they leave the common-set comparisons unchanged and can
dominate a whole-set figure. Two things this does not establish, recorded
with it. First, an exclusion from the metric is not a gate in the
pipeline: a refused fit leaves the tracker without a lock at that frame,
and every later frame of the run differs, which frames detect, which
track, which pose at all. Second, and following from it, the 1.46 is
conditional on the current gate: a changed gate also changes which media
times the two arms share, so the common set itself would differ. Settling
what the fix produces needs the fixed pipeline run.

**What stays open: round 1's effect-size statement.** No document states
what change in `jitterPx` #104's refusal would produce; #104's body does
not name the metric, and #107's names it and no magnitude. Registered as
required before round 1 can be scoped: it is to be read on common media
times, against a replicate ratio of 1.46 on the wall clip, and it must be
posed against this plan's own statement that `jitterPx` "measures
steadiness only where the target stays in view and every pose is right …
on a hand-held clip it computes but does not measure that" (the
decomposition entry, above). This is not a decision taken here, and
nothing here proposes a value.

- *Addendum, 2026-10-19: the campaign milestone's closing criterion,
  registered in "M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)",
  entry 2, below, names this statement first among the eight
  registrations round 1 waits on, and says whose it is: "the statement
  is the maintainer's". It is unwritten on that day.*

Beside the entry above, from the maintainer's ruling of 2026-10-20, his
words verbatim and the entry's text standing. #153's derivation is
[`2026-10-19-104-stage1-effect-size-probe.md`](./2026-10-19-104-stage1-effect-size-probe.md),
merged in [#153](https://github.com/webarkit/webarkit/pull/153); every
passage this rests on was read at `34c3ea0`, the head of `dev` on
2026-10-20.

**Round 1's effect-size statement (ruled 2026-10-20).** The entry "What
stays open: round 1's effect-size statement" registers this as required
before round 1 can be scoped, and says that nothing there proposes a value.
This supplies it, from #153's derivation and on the basis that derivation
states.

**The basis.** The figure is read on the wall clip's M3 sync replicate
group, on the group's common media times, kind E on DETECT frames, above the
floor on τ of 0.031 — below which the record's own measurement of this
signal on a correct fit, 0.0084 and 0.031, says the criterion refuses right
fits. It is read against both values of the replicate floor: the registered
1.46 ratio with its 2.24 px range, and the 1.76 and 3.08 px that a single
media-key deletion gives. Where the record has measured its own floor's
fragility, that fragility is part of the basis a ruling names.

**The statement.** The refusal's predicted change in `jitterPx` is of the
same order as the measurement's own instability. Above the floor on τ, two
of the four replicates move by ratios of 1.55 to 1.59 and 1.71 to 1.74, and
by 2.25 to 2.33 and 2.94 to 3.01 px; the other two move by at most 1.09 and
by at most 0.40 px. Against the floor as registered, those two clear the
ratio; `sync-wall-4` clears the px range with room and `sync-wall-1` ties it
at one least-significant digit. Against the floor's jackknifed value, none
of the four clears either. The probe's document says the same of its own
comparison, in step 3, "A floor on τ, and the curve re-read above it
(2026-10-19)", the paragraph "Against both values of the floor": "So the
alternative the review offered, restricting the claim to the replicate that
clears the jackknifed floor, leaves nothing above the floor on τ, and the
comparison is stated at both values instead: yes against 1.46 and 2.24 px,
no against 1.76 and 3.08 px."

So: detectable against the floor as registered; not detectable against the
floor as it behaves when one media key is removed. No single number is
declared as "the effect size", because the derivation does not support one.
What it supports is this interval and its two bases.

**What this does not decide.** Whether round 1 runs. That is held by the
other seven registrations of the campaign milestone's criterion, and in
particular by the comparison's redefinition for an exclusion treatment: the
registered comparison would read this effect as zero by construction
whatever its size. This statement says what the record holds the effect to
be; it is not permission to measure it.

**What supersedes it.** The derivation is post-hoc, on four replicates of
one clip, read as two readings of one arm rather than two real arms. When
the redefinition is registered and round 1 runs, the statement is re-derived
from that round, and this one is superseded rather than amended.

### M4's closing criterion, the campaign milestone's, One Euro's move to M5, and the window's end point (2026-10-19)

Registered on 2026-10-19, before round 1 and before any counted run of a
treatment, from the maintainer's rulings of that day. Four entries, each
his decision, dated and attributed. Where one answers an entry already in
this plan, a dated addendum beside that entry points here, the original
text standing; nothing already in the plan is edited or removed. The
milestones are cited by number and never by title, because a title can
change and a number cannot: M4 is
[milestone 5](https://github.com/webarkit/webarkit/milestone/5), the
campaign is [milestone 7](https://github.com/webarkit/webarkit/milestone/7),
and M5 is [milestone 6](https://github.com/webarkit/webarkit/milestone/6).
The milestone descriptions on GitHub are the maintainer's, and the moves
they record were made before this entry, not by it. Every passage quoted
below was read at `11e6797`, the head of `dev` on 2026-10-19, and is
quoted, not paraphrased.

**1. M4's closing criterion.** M4 (milestone 5) closes on three things:

- IPPE in place of the homography decomposition, with its synthetic
  acceptance: [#105](https://github.com/webarkit/webarkit/issues/105), its
  criteria in
  [`2026-10-15-m4-step3-ippe-acceptance.md`](./2026-10-15-m4-step3-ippe-acceptance.md)
  and their verdicts in that file's dated addendum, as "#105's criteria,
  and the pose stage on tracker arms from round 1 (2026-10-15)", above,
  registers them;
- [#104](https://github.com/webarkit/webarkit/issues/104)'s conditioning
  signal existing and refusing an ambiguous fit where the residual limit
  cannot, with its synthetic acceptance, which includes #104's own
  condition that it refuses none of today's right fits on
  [#90](https://github.com/webarkit/webarkit/issues/90)'s sweep. This plan
  already names that condition, under "#104: a joint claim, or none"
  (2026-10-15): "the share of right fits the signal refuses on #90's sweep
  (the step's "refuses none of today's right fits" condition), measured on
  the shipped target and on M2's 64 patches";
- jsfeatNext standing as the numeric oracle for both. The role is the
  one "The instrument, the subject and the inputs" (2026-10-14) gives it
  at item 3: "**#105's oracle:** `packages/cv-backend-jsfeatnext/src/`".

Homography steadiness and cost on Tab_9_WiFi are not M4's: they close the
campaign milestone, entry 2 below. One Euro is not M4's: entry 3 below.

*The structure that makes this coherent.* #104's implementation lands as
the campaign's treatment arm, so it does not fall under the rule that
deferred [#137](https://github.com/webarkit/webarkit/issues/137)'s fix.
That rule, in "#137's fix follows the campaign, and what stays open before
round 1 of #104 (2026-10-18)", above, reads: "the gate lives in
`packages/*/src/`, the subject ("The instrument, the subject and the
inputs", item 2), so changing it mid-campaign would put the runs before
and after it on different subjects." It concerns a fix applied to every
run, baseline and treatment alike, not a registered arm: the campaign's
design already has "the instrument, frozen for the campaign, and the
subject, which changes every round" (the same 2026-10-14 entry, "The
ruling"), and a treatment arm is the subject changing on one side of a
registered comparison. So M4 closes when #104's code exists and passes its
synthetic acceptance; the campaign closes later, when the device reading
is made or is ruled unobtainable, under entry 2. M4 therefore does not
wait on the campaign's close. The synthetic halves are where M4's results
live, as the 2026-10-15 entry "What M4's device half measures, and which
steps reach it" already says of #105 and #106: "Their synthetic halves
stand and are where their results live".

**2. The campaign milestone's closing criterion.** The maintainer's
approved text, registered here word for word. The milestone's description
on GitHub carries the same text with two additions, line references into
this file read at that day's head, and a pointer at entry 3 below after
"unmeasurable by this instrument"; neither is reproduced, because a line
number does not survive the next edit and the pointer's target is on this
page. Below the quotation, each of its eight registrations is placed in
this plan by the name of the entry that holds it.

> **Milestone: M4 campaign — the device measurement**
>
> What it is. The registered device measurement of #104's conditioning
> signal on Tab_9_WiFi, under #107's plan: round 0 as the baseline, round
> 1 as the treatment, read on the bundled clips.
>
> It closes when either holds, whichever comes first:
>
> 1. Round 1 of #104 has run and been read, on the basis its registration
>    names, and its result is recorded — a joint jitter-and-coverage
>    result, or a refusal under the coverage-loss bound.
> 2. The maintainer rules that round 1's registered comparison cannot be
>    read, in a dated entry giving the reason. The release note then
>    states that M4's device steadiness claim was not obtained, and why.
>
> Either way, the campaign's last exports are named in that entry, which
> is what closes the window `AGENTS.md` opens ("from its first device run
> until its last device exports are committed"). Under 2, round 0's
> exports are the last.
>
> Round 1 cannot be run until all of these are registered — each is
> unwritten today:
>
> - the effect-size statement, from #153's derivation (the statement is
>   the maintainer's);
> - the pre-stated bound on coverage loss, with its derivation, which
>   needs the signal implemented;
> - the gate for a non-static block, whose own quantity and basis remain
>   undesigned;
> - the run order, the predictions with what would refuse each, and the
>   campaign's stopping rules;
> - the comparison's own redefinition for an exclusion treatment: the
>   whole-set difference read beside the common-set difference, as the
>   decomposition registered for #137 prescribes, because the common-set
>   difference is zero by construction on a treatment whose effect is to
>   remove frames;
> - the coverage half's wording, so that "the clip's frames on the same
>   media times" cannot be read as the common set, on which coverage is 1
>   by construction;
> - a resolution of s_r for a round with no static block: the jitter
>   clause's per-round readings require a within-block spread that round
>   1, on the wall clip only, does not produce;
> - an answer to #137's comment of 2026-10-16T07:59Z, which says that
>   while the gate stands, `jitterPx` on the hand-held clips cannot carry
>   a counted comparison. If the record supersedes it, the entry that
>   does so is written; if it stands, round 1 is not run under condition
>   1.
>
> What this milestone does not contain. One Euro's device claim:
> unmeasurable by this instrument. #137's gate fix, #24's code, #143's
> rename: the post-campaign window. Pose correctness on the synthetic
> renders: M4's.

Where each of the eight lives in this plan, at `11e6797`:

- *the effect-size statement:* "What stays open: round 1's effect-size
  statement", the last paragraph of the 2026-10-18 entry above, which
  registers it "as required before round 1 can be scoped" and says
  "nothing here proposes a value"; #153's derivation is
  [`2026-10-19-104-stage1-effect-size-probe.md`](./2026-10-19-104-stage1-effect-size-probe.md);
- *the bound on coverage loss:* "#104: a joint claim, or none"
  (2026-10-15), its second bullet, "**a pre-stated bound on coverage
  loss,** with its derivation, to be stated here before round 1's first
  counted run of #104", and its last sentence there: "The number does not
  exist today, because the signal does not";
- *the gate for a non-static block:* the entry "No block gate is defined
  for a non-static block", under the same heading, whose addendum of
  2026-10-18 reads "the gate's own quantity and its basis remain
  undesigned, and nothing here proposes either";
- *the run order, the predictions and the stopping rules:* the opening
  of "2026-10-13 — M4: the plan's first entries, the setup and the
  pre-flight run": "The rest of what #107 asks of the plan is not written
  yet: predictions with what would refuse each, the adoption rule, the
  run order, the validity checks beyond those three, and the stopping
  rules";
- *the comparison's redefinition for an exclusion treatment:* the entry
  "The treatment's effect on `jitterPx` is not yet decomposed", under
  "#104: a joint claim, or none", which registers the reading "set the
  whole-set difference beside the common-set difference", and whose
  2026-10-18 addenda record that reading performed on M3's pairs for the
  mechanism only;
- *the coverage half's wording:* the claim's first bullet under "#104: a
  joint claim, or none": "read **beside** the treatment arm's coverage,
  its posed frames over the clip's frames on the same media times";
- *the resolution of s_r:* "The null control's jitter clause
  (2026-10-14)", item 3, "The reading of record, at the round's end":
  "The same pool over the blocks admitted is the round's within-block
  spread, s_r, which the round's jitter readings are set against; how the
  predictions use it is theirs to register";
  - *Addendum, 2026-10-20, the maintainer's correction of that day, the
    maintainer's words verbatim, this bullet's text standing. Every
    passage it rests on was read at `1362a4b`, the head of `dev` on
    2026-10-20.*

    ***`s_r` has two locations, not one (2026-10-20).** The bullet above
    locates the resolution of `s_r` at "The null control's jitter clause
    (2026-10-14)", item 3, "The reading of record, at the round's end",
    which is where `s_r` is defined: "The same pool over the blocks
    admitted is the round's within-block spread, s_r, which the round's
    jitter readings are set against; how the predictions use it is theirs
    to register."*

    *Item 6, "When it is read, and revisited", is where the per-round
    readings require it: "Read at each round's end: … the round's
    within-block spread against round 0's: F = (s_r ÷ s₀)²". A round with
    no static block leaves the first undefined and the second
    unsatisfiable. Both locations are part of the open item.*
- *the answer to #137's comment:* the comment is on GitHub, at
  2026-10-16T07:59:05Z, by the maintainer; no entry of this plan
  supersedes it at `11e6797`.

This criterion decides when the machine rule of "The instrument, the
subject and the inputs", item 5, expires ("Campaign-scoped: it expires
when the campaign closes"), and it is what entry 4 below rests on.

**3. One Euro's move out of M4, to M5.**
[#106](https://github.com/webarkit/webarkit/issues/106), M4's step 4,
moves from M4 (milestone 5) to M5 (milestone 6). The move was the
maintainer's, made on GitHub before this entry. The reason, which is this
entry's substance:

One Euro's device claim is not deferred — it is unmeasurable by this
instrument. `jitterPx` is read from `H`, and One Euro filters the
rotation, so the registered metric does not respond to the treatment. A
device claim for One Euro requires a metric that responds to a pose
treatment, which is a design that does not exist. Rescheduling it without
that metric meets the same wall.

The characterisation this rests on is the third addendum of
[`2026-10-15-m4-step3-ippe-c4-characterisation.md`](./2026-10-15-m4-step3-ippe-c4-characterisation.md),
"the jitter dry run. Round 1's registered metric cannot see the
treatment": "`jitterPx` and `spreadPx` are computed from the target's
corners under each frame's `H` (`frameRecord`: `corners:
reprojectCorners(result.H, …)`), and the treatment changes the pose and
not `H`", and, of what a metric that could see the pose would be, "A
steadiness measurement that could see the pose would have to read the
pose: for example the reprojection of the target's corners through
`K · [R | t]` rather than through `H`, which is a new metric, outside
METRICS_VERSION 1, and so outside this campaign's instrument." How that
addendum is read is governed by the correction of the same date that
follows it, "a zero from a metric that cannot respond is no measurement,
not no effect": "the registered metric does not respond to this treatment
by construction; the split prediction, read as a jitter prediction, is
void, not refuted; no statement about the treatment's effect follows from
the zero", and "Wherever the third addendum says "no effect", read "no
measurement"". That correction puts the structural claim on the frozen
module's own lines, and this plan took it up on 2026-10-15 for #106 by
name, under "What M4's device half measures, and which steps reach it":
"#105 replaces the decomposition of `H`, #106 filters `R` and `t`. No
exported value is a function of the pose, so the registered device metric
cannot respond to either, by construction." The same section says "Any
pose metric ends this campaign; that sequencing decision is the
maintainer's, and it is not taken in a PR": no such metric is proposed
here, and the ruling rests on there being none.

M5 (milestone 6) has no description at `11e6797`'s date, so the reason
for the move cannot rest on the destination's scope: it rests on this
entry and on #106 itself. What the 2026-10-15 entry says of #106's
synthetic half, "#106's lag measurement on synthetic sequences, when it
is written", stands as registered.

**4. An end point for the campaign window.** `AGENTS.md`'s bullet on
`examples/targets/pinball.wnft` opens the window and, at `11e6797`, says
this of its extent: "**When a campaign is open:** from its first device
run until its last device exports are committed. M4's opened with its
pre-flight run of 2026-10-13." No text in that file or in this plan said
which exports are the last, so the window had an opening and no end point
a check could read. The campaign milestone's criterion, entry 2 above,
now names them: "Either way, the campaign's last exports are named in that
entry, which is what closes the window `AGENTS.md` opens ("from its first
device run until its last device exports are committed"). Under 2, round
0's exports are the last." So the window closes with the dated entry that
closes milestone 7, and under its condition 2 the last exports are round
0's, committed on 2026-10-14. `AGENTS.md` is not edited by this entry;
this plan's own reference to that bullet, under validity rule 3 of the
2026-10-13 entry ("The parameters are the pinned string's, exactly"), at
the target's bytes ("The rule this check reads is on the file's state:
while a campaign is open, the target's SHA-256 stays the one recorded at
its start (`AGENTS.md`)"), carries a dated addendum pointing here.

### The campaign closes under its condition 2: round 1 of #104 is ruled unreadable (2026-10-23)

**Ruling.** Round 1's registered comparison cannot be read. This is the
dated entry milestone 7's condition 2 asks for, and it closes the M4
campaign.

**The reason.**
- The comparison the campaign milestone defines reads the treatment arm's
  coverage, its posed frames over the clip's frames. The two arms'
  coverages differ only if the treatment arm stops posing frames the
  baseline poses, and only the conditioning signal's refusing state can
  make it do so. In `"off"` and `"report"` no frame is refused, so the
  treatment arm poses exactly the frames the baseline poses, and its
  coverage cannot differ from the baseline's.
- The refusing state takes both thresholds from the caller and is a
  `RangeError` without them. No threshold is registered. The derivation's
  registered result is two per-view intervals, [0.003526, 0.01564) and
  [0.03265, 0.04174), which no single value spans (#104, comment of
  2026-10-21). A value chosen so that round 1 can run would be chosen in
  order to measure, not derived.
- The weighing that could choose the signal's form and its thresholds is
  #92's, in milestone 6, which cannot open while this campaign is open.
  Bringing it forward could make the treatment arm a signal other than the
  one M4 delivered.
- The instrument cannot pass the signal's options.
  `TUNABLE_TRACKER_OPTIONS` in `examples/js/bench-metrics.mjs` has no
  `conditioning`, and the instrument is frozen for the whole campaign.

**The last exports.** Under condition 2 the campaign's last exports are
round 0's, committed on 2026-10-14:

- `docs/benchmarks/2026-10-14-tab9-m4-calibration-sync-static-1.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-worker-static-1.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-worker-static-2.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-sync-static-2.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-sync-static-3.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-worker-static-3.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-worker-static-4.json`
- `docs/benchmarks/2026-10-14-tab9-m4-calibration-sync-static-4.json`

added by `e9396df`. The window `AGENTS.md` opens ("from its first device
run until its last device exports are committed") closes with this entry.
`AGENTS.md` is not edited, as entry 4 of 2026-10-19 already provides.

**What this does not decide.** This entry neither meets nor withdraws any
of round 1's eight preconditions, nor any part listed in #107's comment of
2026-10-16 (the adoption rule, the zero invariant on the `pose` stage, the
ambiguous-frame refusal threshold). They were preconditions of a round that
will not run. They pass, open, to whatever campaign next measures #104's
signal, and this entry does not register that campaign. The addenda of
2026-10-20 stand as written.

**The instrument stayed frozen to the end.** #166's two defects in the
bench page's run lifecycle are not fixed inside this campaign. #166 moves
to milestone 6. It is to be fixed before the next campaign's first device
run, not before round 1.

**The release note.** v0.5.1, a documentation-only release, states that
M4's device steadiness claim was not obtained, and why.

## 2026-11-14 — The references are per machine (#271)

R-replay and R-truth, the two references
[`2026-11-06-228-133-stage3-references.mjs`](./2026-11-06-228-133-stage3-references.mjs)
recomputes (defined in
[`2026-11-06-228-133-stage3-registration.md`](./2026-11-06-228-133-stage3-registration.md),
"The references"), are hashes of what a machine produced, not constants of
the code. #262's Stage 1 (#270) found R-replay different on two machines at
the same commits, from clean trees with the same bundle, and the same on one
machine across two commits: the cause is the environment, not the code.

**The maintainer's ruling of 2026-11-14:** a reference belongs to a machine.
An identity check compares base and tip **on one machine**, and names that
machine's reference. A hash from another machine is not a failure of the
check; it is a different reference.

| Machine | Environment | R-replay (`--v1-projection`) | R-truth |
| --- | --- | --- | --- |
| the desktop | Windows 11 Pro, Intel Core i7-9700, ffmpeg 9.0.2 gyan.dev essentials build | `98323f06…` (the registration's, at `d09cdad`) | `d1d427f3…`, 6,026,097 bytes (the registration's) |
| `nitro-walt` | Windows 11 Home, Intel Core i7-11800H, ffmpeg 9.0.2 gyan.dev full build | `6cdfcb85…` (#270, at `d9092e4` and `6bccf51`; and at `6059587`, before and after #271's change) | `d1d427f3…`, 6,026,097 bytes (#271, at `6059587`) |

**R-truth does not depend on the machine,** on these two: its frames are
rendered by the ground truth's own code, not decoded by ffmpeg, and it
hashes the same. R-replay's frames are decoded, and it does not.

**What the script now does about it** (#271):

- It prints the 19 per-output hashes, each with its output's name, above
  the aggregate. It always has (`ef4506c`); #270's
  [`2026-11-13-262-rreplay-nitro-walt.txt`](./2026-11-13-262-rreplay-nitro-walt.txt)
  is that output on `nitro-walt`. Comparing those lines between two
  machines localises a mismatch to an output; #270's
  [`2026-11-13-262-frame-hashes-nitro-walt.txt`](./2026-11-13-262-frame-hashes-nitro-walt.txt)
  then localises it to a decoded frame.
- It names the machine on stderr before any hash: the host name, the OS
  edition, the CPU, ffmpeg's version and build lines, and Node. Stdout is
  unchanged, so the checks that read its last line or count its lines
  (`2026-11-07-228-133-stage3-metric-check.mjs`, `2026-11-08-239-probe.mjs`)
  read the same text.
- It refuses to run under a Node version other than the one `.nvmrc` pins,
  printing both, before it reads anything; the pin is the script's own
  repository's, and `--root`, accepted with `--ground-truth` only, must pin
  the same. On `nitro-walt` the nvm shim
  resolves `.nvmrc` only in the current directory: from the repository's
  root `node` is v24.21.0, from `docs/`, `docs/benchmarks/` or `scripts/` it
  is v24.18.0, silently. Run every `node` command from the root
  (`CONTRIBUTING.md`, "Testing").

**The difference is not in decoding** (#271, on the desktop at `33d56bf`).
The desktop's decoded frames,
[`2026-11-30-271-frame-hashes-desktop.txt`](./2026-11-30-271-frame-hashes-desktop.txt),
are byte-identical to `nitro-walt`'s on all four clips: `pinball-static.mp4`
(363 frames), `pinball-bench.mp4` (298), `pinball-bench-table.mp4` (267)
and `pinball-tilt-cross.mp4` (417). Every clip's aggregate is equal, and no
frame differs. The desktop's R-replay,
[`2026-11-30-271-rreplay-desktop.txt`](./2026-11-30-271-rreplay-desktop.txt),
is `98323f06…` again, from a clean tree. Of its 19 outputs, 18 are equal to
`nitro-walt`'s, among them the `def/` and `ext/` replays of the static, wall
and table clips. One differs: `seq.stdout`, the `--sequence` replay of the
wall clip against `2026-10-13-tab9-m4-preflight-sync-wall.json`
(`5fd8ad38…` on the desktop, `a25e3be6…` on `nitro-walt`). This record does
not locate the cause. The two machines' CPUs and ffmpeg builds differ, but
nothing here tests either.
