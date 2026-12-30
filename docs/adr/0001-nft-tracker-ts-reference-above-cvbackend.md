# ADR-0001: NFT tracker — TypeScript reference above `CvBackend`, measured Rust port, shared target format

**Status:** Accepted
**Date:** 2026-09-10
**Deciders:** @kalwalt

## Context

WebARKit needs a natural-feature-tracking (NFT) layer for planar image targets: find a trained image in the camera feed, keep tracking it frame to frame with a stable pose, and recover when it is lost.

Where the org stands today:

- `@webarkit/cv-backend-spec` defines a **stateless, synchronous** CV contract (`detect`, `describe`, `match`, optional `filterMatches`, `estimateHomography`, `poseFromHomography`) with capability negotiation. Its header comment explicitly places target training, the tracking loop, pose refinement, validation and temporal filtering **above** the contract, written once against it.
- `@webarkit/cv-backend-jsfeatnext` implements the contract end to end. Today it has the FAST detector, ORB descriptors, ratio/cross-check matching and RANSAC homography with restarts; it has no match filter yet. It is the org's numeric oracle.
- The webcam example runs the pipeline **stateless per tick**: every frame is detected from scratch and nothing carries over. That is repeated detection, not tracking — every frame pays full detection cost and produces an independent, noisy pose estimate.
- Per-level target matching (`buildLevelIndex` + `matchPerLevel` in `examples/js/pinball-shared.mjs`) finds roughly 2.5× the matches of pooled matching. This is high-level logic that currently lives in an example.
- **WebARKitLib-rs, with PureCV as its CV layer, is the planned production WASM backend.** It does not speak `CvBackend` yet; an adapter package is expected, the way `cv-backend-jsfeatnext` wraps jsfeatNext. WebARKitLib-rs also contains its own port of the ARToolKit NFT/KPM engine, kept for jsartoolkitNFT marker compatibility; this ADR does not touch it.
- The org's established porting practice is reference-first — OpenCV → jsfeatNext (TS) → PureCV (Rust) — with the TS implementation acting as the oracle for the Rust one.

Forces at play:

- The tracker is stateful and algorithmically dense, and it will change a lot while it is tuned. Iteration speed and debuggability matter more than raw speed at first.
- It should run on every backend that implements the contract, not on one.
- Real-time budget on mid-range mobile: 33 ms per frame at 30 fps, shared with camera acquisition and rendering.
- A target trained once must be usable by every implementation of the tracker, now and after a possible port.

## Decision

1. **Placement.** A new workspace package, `packages/nft-tracker` (package name TBD, e.g. `@webarkit/nft-tracker`), implements the tracker in TypeScript, above the contract.

2. **Dependencies.** The only runtime dependency is `@webarkit/cv-backend-spec`. Backend packages (`cv-backend-jsfeatnext` today, the WebARKitLib-rs adapter later) are **devDependencies**, used by tests and examples. The backend is injected by the caller:

   ```ts
   const cv = await createJsfeatNextBackend();  // later: the WebARKitLib-rs adapter
   const tracker = new NftTracker(cv, target, K);
   ```

   The dependency arrow stays one-directional: nothing depends on `nft-tracker` except applications and examples.

3. **Division of labour.** Work proportional to the pixels of a whole frame goes through the backend (detection, description, matching, homography estimation). Work on tens of points or on small patches lives in the tracker (patch tracking, pose from homography with ambiguity resolution, temporal filtering, the state machine). If profiling shows a tracker-side step is too slow, it moves down into the contract as a new **optional** method with a capability flag — the pattern already used for `filterMatches`. Expected candidates, in order: the frame pyramid for tracking, synthetic-view warping in the target compiler, patch alignment.

4. **TypeScript is the reference implementation.** If a Rust port (inside WebARKitLib-rs) ever happens, it is a *port of the TS reference*, validated against it through shared fixtures. Algorithm changes land in TS first and are then ported. The two implementations never evolve independently.

5. **The Rust port is conditional on a measured criterion, not scheduled.** It is triggered when, on the reference device (TBD — a mid-range Android phone), over a recorded test sequence, **either**:

   - the JS↔WASM boundary overhead (marshalling and copies across the contract) exceeds **10% of the frame budget at p95** (> 3.3 ms per frame), **or**
   - tracker-side TypeScript compute in the tracking state exceeds **8 ms per frame at p95**,

   **and** moving individual steps into the backend (point 3) has not brought it back under the threshold. The thresholds are proposals, to be confirmed or revised after the first measurements.

6. **The target format is shared from day one.** Trained targets use a binary, versioned, language-neutral format, specified in [`docs/specs/nft-target-format.md`](../specs/nft-target-format.md) before any code reads or writes it. The format — not the TS source — is the contract between the TS and Rust implementations.

   The format has two codecs. The TypeScript codec in `packages/nft-tracker` is the one the tracker requires. A Rust codec, `crates/wnft-format` in this monorepo, is written from this specification — not ported from the TypeScript source — so that two independent implementations expose ambiguities in the specification, and so that WebARKitLib-rs and Rust tooling can read targets. It is a stateless, fully specified component, so it is neither the tracker port of point 5 nor Option C: points 4 and 5 govern the tracker only. Both codecs consume the same fixtures, which only the TypeScript generator produces.

7. **Portability rules for the TS code**, so that a port stays cheap:

   - **Pure core.** Input: a `GrayImage` and a timestamp. Output: a pose result. No DOM, timers, `requestAnimationFrame`, workers or camera access inside the package; the application owns the loop.
   - **Explicit result types** (`{ ok, ... }`, as `HomographyResult` already does). Exceptions are reserved for contract violations, never used for control flow.
   - **Fixed-shape data.** Typed arrays and plain structs; no dynamic property bags.
   - **Determinism.** Every random choice goes through an injectable RNG (as jsfeatNext's RANSAC already allows), so fixtures are reproducible.
   - **Float64 geometry**, as the contract requires.
   - **Fixtures are data files** (frame sequences, expected homographies and poses) in a shared directory, readable by both `vitest` and `cargo test`.

## Options considered

### Option A — TS reference above the contract, conditional Rust port (chosen)

| Dimension | Assessment |
|---|---|
| Complexity | Medium |
| Backends supported | Every contract implementation |
| Debuggability | High — readable TS, jsfeatNext as oracle |
| Performance | Unknown until measured; tracking-state frames make no backend calls |
| Fit with existing practice | Same shape as OpenCV → jsfeatNext → PureCV |

**Pros:** First real consumer of the contract, so it validates the contract's design. Works today on jsfeatNext. No commitment to Rust until data justifies it.
**Cons:** Detection-state frames make several boundary crossings on a WASM backend. If the port is triggered, two implementations must be kept aligned under the reference/port discipline.

### Option B — Tracker in Rust, inside WebARKitLib-rs only

| Dimension | Assessment |
|---|---|
| Complexity | High |
| Backends supported | WebARKitLib-rs only |
| Debuggability | Low–medium |
| Performance | Best — one boundary crossing per frame |
| Fit with existing practice | Skips the TS reference step |

**Pros:** Maximum performance; a single implementation.
**Cons:** The contract becomes irrelevant for NFT, which is its main use case. No jsfeatNext path and no oracle. Slow iteration during the tuning-heavy phase.

### Option C — TS and Rust developed in parallel, independently

**Pros:** Both exist early.
**Cons:** Two stateful implementations of the same algorithm drift apart, and effort goes into reconciling them rather than into tracking quality. **Rejected.**

### Option D — Stateful tracking primitives inside the contract

**Cons:** Breaks the stateless, synchronous contract that both backends and the negotiation rules are built on. Stateless optional primitives (point 3) already cover the performance need. **Rejected.**

## Trade-off analysis

The deciding trade-off is **iteration speed and backend neutrality now** versus **peak performance later**. Option A does not give up peak performance permanently: point 3 moves hot steps into the backend, and point 5 keeps a full port available. Option B gives up backend neutrality permanently.

The expected cost of Option A on a WASM backend is small but unmeasured: tracking-state frames make no backend call at all, while detection-state frames make about five calls with frame-sized copies. Point 5 exists precisely to replace this expectation with a number.

## Consequences

**Easier:**

- NFT works on jsfeatNext immediately, and on WebARKitLib-rs as soon as its adapter exists, with no tracker changes.
- New descriptors (TEBLID) and filters (GMS) are picked up through capability negotiation, with no tracker changes.
- The contract gets a real consumer, which surfaces its gaps early.

**Harder:**

- If the port is triggered, two implementations must be kept aligned.
- The target format has to be designed carefully up front.
- The monorepo gains a Cargo workspace and a Rust job in CI, which raises the prerequisites for contributors touching the format.

**Contract gaps surfaced by this ADR** (to be filed as separate `cv-backend-spec` issues):

- **`Keypoint.level` is ambiguous across backends.** A level index only has meaning together with the pyramid scale step that produced it, and that step is an internal constant of each backend (`Math.cbrt(2)` in `cv-backend-jsfeatnext`), not part of the contract. Passing stored keypoints to another backend's `describe` — for example to re-describe a target on the runtime backend — silently computes descriptors at the wrong scale if the steps differ. Proposal: declare the step (e.g. as a capability). The target format already records it.
- **Same `DescriptorKind`, different bits.** Two backends that both declare `"orb"` (or `"teblid"`) may produce different bits because of the sampling pattern, the smoothing or the orientation quantisation. The `kind` guard from jsfeatNext#128 cannot see this. Proposal: a cross-backend descriptor conformance test on a fixture image, or a variant/version field on `Descriptors`.
- **No k-nearest matching.** `match` exposes the best match or an internal ratio test, but not the k nearest neighbours. Multi-view target descriptors need a ratio test where the second-best candidate belongs to a *different keypoint*, which the tracker cannot do without the neighbours.
- **Missing selectors.** `DetectOptions` has no detector selector and no spatial-distribution control (grid or bucketing); `RansacOptions` has no estimator selector (e.g. PROSAC). All are non-breaking additions.
- **Single pose.** `poseFromHomography` returns one pose. Planar ambiguity resolution (IPPE, two candidates) is done in the tracker for now.

**To revisit:**

- The point 5 thresholds, after the first measurements on the reference device.
- Whether `nft-tracker` should be split (e.g. the target compiler as its own package) once it grows.
- The 33 ms/frame real-time budget itself: the M1 stateless baseline, measured
  **on the reference device** ([`docs/benchmarks/README.md`](../benchmarks/README.md#2026-09-19--adr-0001-action-item-6-baseline)),
  exceeds it by roughly 3× **at p50**, not just at p95 (101.1 ms median
  against a 33 ms budget; `match` alone is 62.7 ms), before M2 adds any
  tracking-state cost on top. Whether that means the budget was optimistic,
  the reference device is on the slow end of "mid-range," or M2's savings (no
  detection on tracking-state frames) bring the number back under budget even
  though M1 does not, is open until M2 has its own on-device numbers to
  compare. The same device against the harder, oblique `pinball-bench-table.mp4`
  clip is worse still: 119.3 ms p50, roughly 3.6× the budget, with `acquire`
  alone roughly doubling on the larger native frame — see that same
  benchmarks file's follow-on section.
- Point 5's tracker-side condition, first measured **on the reference device**,
  `Tab_9_WiFi` ([`docs/benchmarks/README.md`](../benchmarks/README.md#results-2026-09-26)):
  tracking-state compute (`trackStepMs`) was 20.4 / 25.0 / 24.2 ms at p95 on
  the static / wall / table clips (repeats 20.5 / 25.2 / 25.6), against 8 ms,
  so the condition is met. That alone does not trigger the port: point 5 also
  requires that moving steps into the backend (point 3) has not brought that
  compute back under 8 ms, and no step has been moved yet. The step to move is
  patch alignment, point 3's last candidate, at 94–98% of `trackStepMs` p50.
  The frame pyramid, its first, was one level on every tracking-state frame
  (`pyramidMs` p95 0.1 ms); the pyramid probe put four levels of 270×360 at
  6.4 ms, a cost the tracker pays only when it builds them.
- What M3 — detection off the frame loop — did to point 5, measured **on the
  reference device** on 2026-10-01
  ([the session's record](../benchmarks/2026-10-01-m3-device-session.md)).
  M3's plan did not test point 5's number: it moved detection, which is not
  tracking-state compute, into a worker the application owns, as point 7
  requires, and its table's row six registered `trackStepMs` at p50 — within
  1.1% of the synchronous runs' in every bracketed block, against that row's
  10%. The p95 that point 5 reads was not a registered row's result; it is
  recorded here as a measurement read from the session's exports, on the
  adopted 48-patch target: 14.0–15.3 / 18.3–18.9 / 17.9–18.5 ms on the static
  / wall / table clips, in both modes, against 8 ms — below M2's 20.4 / 25.0
  / 24.2 (2026-09-26, before tuning round 2 cut the patches from 64 to 48),
  and still over the threshold. This session does not change the
  tracker-side condition as M2 found it. Point 5's other half is unchanged
  too: no step has moved into the backend, and the one to move is still
  patch alignment ([#84](https://github.com/webarkit/webarkit/issues/84)),
  whose own p95, read from the exports the same way, was 13.2–18.4 ms of
  those.
- What M9 — the pose campaign on the device — measured, recorded on
  2026-11-13 from **the reference device**, `Tab_9_WiFi`
  ([the closing addendum](../benchmarks/2026-11-12-243-closing.md),
  [#243](https://github.com/webarkit/webarkit/issues/243)). Action item 7's
  "measured against the previous one on the same recorded sequences" is met
  for the ADR's "M3", IPPE and the One Euro filter, **for stability only**:
  32 counted runs at `?seed=1`, 8 per clip, each comparison on the same
  frames of the same run, read as d = J(Y) − J(X) in `poseJitterPx` per run.
  All seven registered criteria were held by the registered rules (d̄
  [interval], count of the predicted sign, then the same without the most
  influential media time; P2 and P3 also on their TRACK frames):
  - **P1**, static, CF − IPPE below 10°: −0.1791 [−0.1830, −0.1752], 8 of 8;
    −0.1735 [−0.1768, −0.1701], 8 of 8.
  - **P2**, table, CF − IPPE below 10°: −0.8749 [−0.9641, −0.7857], 8 of 8;
    −0.8261 [−0.9193, −0.7329], 8 of 8. Its TRACK frames: −0.8362
    [−0.9265, −0.7458], 8 of 8; −0.7966 [−0.8891, −0.7040], 8 of 8.
  - **P3**, cross, CF − IPPE below 10°: −0.1232 [−0.1254, −0.1210], 8 of 8;
    −0.1099 [−0.1123, −0.1075], 8 of 8. Its TRACK frames: −0.1105
    [−0.1131, −0.1079], 8 of 8; −0.1144 [−0.1172, −0.1117], 8 of 8.
  - **P4**, cross, GUARD − IPPE, the whole clip: +0.0923 [+0.0885, +0.0961],
    8 of 8; +0.0688 [+0.0623, +0.0754], 8 of 8.
  - **P5**, cross, GUARD − CF, the whole clip: +0.1793 [+0.1750, +0.1835],
    8 of 8; +0.1559 [+0.1483, +0.1635], 8 of 8.
  - **P6**, cross: exactly one switch of the guard in each of the 32 counted
    loops, inside [7.797, 8.831] s; no loop with three or more.
  - **P7**, static, FILTER − IPPE, the whole clip: −0.0683 [−0.0700,
    −0.0665], 8 of 8; −0.0857 [−0.0871, −0.0843], 8 of 8. Without the first
    second after each wrap: −0.0943 [−0.0955, −0.0931], 8 of 8; −0.0987
    [−0.1002, −0.0972], 8 of 8.

  The wall clip carries no criterion; its CF − IPPE below 10° is
  descriptive, +0.0128 [−0.0700, +0.0956], 3 below 0 and 5 above, and no
  outcome is read from it. What a held criterion says, in the registration's
  words: "A held P1 says IPPE's pose moves more about its own line below 10°
  on this device, with this `K`. It does not say IPPE's pose is further from
  the truth."; of P4 and P5, "They do not claim that the guard is less
  stable at rest."; "A held P7 says the filtered pose moves less. It says
  nothing of the delay the filter adds." Its limits, as the closing addendum
  states them: stability only, with no accuracy and no lag; an assumed `K`,
  `intrinsics(w, h)`; one seed, `?seed=1`; and one block per clip, in one
  session: "a held result covers one block in one session. It cannot say
  whether the direction holds in another state of the device". v0.9.0 changes
  no default: the closed form, the guard (`poseGuard`) and the filter
  (`poseFilter`) are not adopted, by the maintainer's ruling of 2026-11-13.
  Their adoption is decided with
  [#109](https://github.com/webarkit/webarkit/issues/109), in a later ADR.
  This entry changes no decision of this ADR.
- What M10's Stage 1 — TEBLID-256 against ORB on seeded desktop replays of
  the table and wall clips — found, recorded on 2026-11-14
  ([the probe's record](../benchmarks/2026-11-13-262-stage1-probe.md),
  [#262](https://github.com/webarkit/webarkit/issues/262)). Two facts:
  - "Easier" says new descriptors (TEBLID) "are picked up through capability
    negotiation, with no tracker changes". On the code at `d9092e4` this does
    not hold: `detectTarget` describes the scene with no `kind`, and
    `chooseDescriptorSet` takes the first usable set, so a second descriptor
    family needs the tracker to pass its choice through
    ([#265](https://github.com/webarkit/webarkit/issues/265)). #262's probe
    worked around it with a wrapper backend, not a tracker change.
  - #262's Stage 1 measured TEBLID-256 against ORB: no lock-rate change at
    the same ratio, a small gain at a looser ratio bought with more wrong
    acceptances, and added locks dropping at their first tracking step.
    TEBLID is deferred until the first step after a detection holds better,
    by the maintainer's ruling of 2026-11-14.

  This entry changes no decision of this ADR.
- What M11's Stage 1 — the first tracking step after a detection, on seeded
  desktop replays of the table and wall clips and on synthetic frames —
  found, recorded on 2026-11-14
  ([the probe's record](../benchmarks/2026-11-14-272-m11-stage1-probe.md),
  [#272](https://github.com/webarkit/webarkit/issues/272)). Two facts:
  - No first-step lever of the six tried (V, R1, R2, R3, S and T) changes the count of lasting locks
    on the table and wall clips. For every lever but the retry (T), whose
    retries are not counted as first steps, every lock a first step adds is
    lost again at a held step. So the lock rate on these clips is set by the
    held steps after the first.
  - A velocity seeded from an earlier detection (V) removes the zero-velocity
    fault on synthetic frames: on #262's easy grid at 8 px a frame, the
    shipped first step confirms 0 of 1,079 right detections, and V confirms
    360 of 719. V is deferred until a corpus with fast motion and ground truth
    ([#109](https://github.com/webarkit/webarkit/issues/109)), by the
    maintainer's ruling of 2026-11-14.

  This entry changes no decision of this ADR.
- What M12's Stage 1 — the velocity at a lock's start, V and F, on seeded
  desktop replays of the fast, table and wall clips, on synthetic frames and
  on M9's recorded device states — found, recorded on 2026-11-28
  ([the probe's record](../benchmarks/2026-11-28-280-m12-stage1-probe.md),
  [#280](https://github.com/webarkit/webarkit/issues/280)). Two facts:
  - F, the first held step's velocity in its three forms (zero, scaled to
    the interval it is applied over, and a zero-velocity fallback on a
    refusal), could not be read. On the fast clip every form is void on
    every cell: every lock its discordant events kept, whichever arm kept
    it, was lost within 1 to 11 steps. F is deferred until a corpus where a
    lock decided at its first held step after a fast move can last 50
    steps, with the fast clip's device acquisition measured if the scaled
    form is pursued, by the maintainer's ruling of 2026-11-28.
  - V moved the fast clip's every-frame cell, 28 paired wins against 0. The
    wins are one moment of the clip, four consecutive frames, where V locks
    one to four frames before the shipped first step does. On the modelled
    device schedule it lost, 0 against 8. Its carries held one wrong lock
    where the shipped arm's held none, which excludes it by the registered
    conditions. V stays deferred under its condition of 2026-11-14: the fast
    clip supplies fast motion, not ground truth.

  This entry changes no decision of this ADR.
- What M13's Stage 1 — the residual limit's form (fixed, C1a, C1b and a
  form scaled by the target's apparent scale) on #90's sweep and on seeded
  desktop replays of six clips, three of them new — found, recorded on
  2026-12-10 ([the probe's record](../benchmarks/2026-12-10-290-m13-stage1-probe.md),
  [#290](https://github.com/webarkit/webarkit/issues/290)). Three facts:
  - On the bench clips, three values keep more locks than the shipped
    step on the fast clip: a bare minimum of 11 inliers, and the scaled
    form at τ 0.42 with γ 1.5 or 2. On the clips each acts as a limit
    looser than 0.6. On the less compressed sources every deciding cell is
    void or inconclusive, so the result depends on the bench encoding.
  - The sweep judges these forms only at its own scale, about 0.45. The
    clips sit at 0.10–0.41, where no fit has been judged. No form goes on
    to a registration until the sweep is rendered at the clips' scales
    and #291 says a reference can judge 6–9 px, by the maintainer's ruling
    of 2026-12-10.
  - The residual follows the poster's apparent size when the poster is
    central, and sits about 0.1 px higher at the frame's right edge at
    matched size. The limit's right form is not settled by scale alone.

  This entry changes no decision of this ADR.
- What #90's sweep at the clips' apparent scales (0.10–0.45, eleven
  scales, both targets, 30,140 steps) found, recorded on 2026-12-11
  ([the record](../benchmarks/2026-12-11-294-m13-sweep-scales.md),
  [#294](https://github.com/webarkit/webarkit/issues/294)). Three facts:
  - No form of the residual limit alone separates right fits from wrong
    ones (11 target px or more off) across the clips' scales: no fixed
    value, no inlier-scaled form and no form scaled by the apparent
    scale. M13 registers no form, by the maintainer's ruling of
    2026-12-11.
  - The shipped limit, 0.6 px, holds only near the scale it was set at.
    At 0.10–0.305 it refuses right fits (two thirds at 0.10), and on the
    shipped target it keeps wrong ones at every scale from 0.10 to 0.38.
    It stays as shipped: no residual-only value does better on both
    sides.
  - #92 stays open with a new reopening condition: a step-verdict
    signal other than the residual alone, which first separates on this
    sweep at every scale. The implied motion's plausibility, #92's own
    second direction, has not been measured.

  This entry changes no decision of this ADR.
- What M14's Stage 1 — six step-verdict signals beyond the residual, on
  #90's sweep at the clips' apparent scales (30,140 steps) — found,
  recorded on 2026-12-18
  ([the record](../benchmarks/2026-12-18-300-m14-stage1-signals.md),
  [#300](https://github.com/webarkit/webarkit/issues/300)). Three facts:
  - None separates right fits from wrong ones (11 target px or more off)
    at every scale from 0.10 to 0.45, alone, scaled or beside the
    residual, so #92's reopening condition is not met. `maxFitRms` stays
    at 0.6 px.
  - The implied motion's plausibility, #92's second direction, is now
    measured on the sweep: it separates at no scale, and beside the
    residual it changes almost nothing.
  - The patches' appearance at the fit (the median ZNCC over all the
    attempted patches) separates at every scale but 0.10, with a
    threshold that has to fall with the scale. That form was read after
    the results, so it is tested next on frames it has not been read on,
    by the maintainer's ruling of 2026-12-18.

  This entry changes no decision of this ADR.
- What M14's second Stage 1 — the patches' appearance at the fit, with a
  threshold that falls with the scale and one point fixed beforehand, on
  new frames of two images (60,280 steps) — found, recorded on
  2026-12-18
  ([the record](../benchmarks/2026-12-18-303-m14-stage1b-aall.md),
  [#303](https://github.com/webarkit/webarkit/issues/303)). Three facts:
  - The rule fails. On the image it was set on it keeps wrong fits; on
    the second image it refuses more than half of the right ones. A
    threshold set on one image did not hold on the other. M14 closes on
    its two Stage 1s, by the maintainer's ruling of 2026-12-19.
  - The shipped limit, 0.6 px, is wrong both ways on the second image
    too. It stays as shipped: no signal tried in M13 or M14 does better
    on every target.
  - #92 stays open with a new reopening condition: a step verdict that
    says where its threshold comes from, and holds on at least two
    images, one of them not used to set it.

  This entry changes no decision of this ADR.
- What M15's Stage 1 — five ways to choose the pyramid levels of the
  tracking patches, on synthetic frames of four images, one of them held
  out (383,600 steps) — found, recorded on 2026-12-20
  ([the record](../benchmarks/2026-12-20-306-m15-stage1-levels.md),
  [#306](https://github.com/webarkit/webarkit/issues/306)). Three facts:
  - No arm passes. Cutting every patch from a coarse level makes the
    step up to 20 times slower when the target is close. S, a band of
    patches chosen by the apparent scale, tracks from 0.10 on all four
    images at the step's present speed, but on the held-out image it
    keeps 28 large wrong fits where 12 were allowed. M15 closes on its
    Stage 1, by the maintainer's ruling of 2026-12-20.
  - Today's patches set where tracking starts, and it depends on the
    image: from the true pose, every step is right from 0.15 on pinball,
    0.235 on the flower bed, 0.305 on the frozen lake and 0.33 on the
    Alterra ticket.
  - The held-out image changed a verdict that three development images
    agreed on. S's wrong fits there have 8 to 10 inliers and a residual
    under 0.6 px: evidence for #92, not a reopening.

  This entry changes no decision of this ADR.
- What M16's Stage 1 — today's selection of the tracking patches against
  the selection per grid cell that #89 proposes, on five development
  images with views that put part of the target out of the frame
  (822,000 steps) — found before its registration, recorded on
  2026-12-21
  ([the record](../benchmarks/2026-12-21-313-m16-development.md),
  [#313](https://github.com/webarkit/webarkit/issues/313)). Three facts:
  - None of eighteen options of the per-cell selection holds on the
    development images, and the default one gives fewer right fits than
    today's selection on partial views. The stage stopped there, by the
    maintainer's ruling of 2026-12-21, and the held-out image was never
    read.
  - The large wrong fits follow the patches' spacing, not the coverage.
    Over the five images today's selection accepts 40. The six options
    that keep its spacing accept 25 to 31, and the twelve that let
    patches lie closer accept 53 to 82. Why is not known.
  - A 64-patch table gains the most on partial views, but in the
    sensitivity reading it keeps twice as many large wrong fits, 80
    against 40.

  This entry changes no decision of this ADR.
- What M17 — the target leaving the frame, first in a study of the
  step's large wrong fits on synthetic frames, then in two readings of
  real footage replayed on a desktop — found, recorded on 2026-12-24
  ([the study](../benchmarks/2026-12-21-316-ar2-study.md),
  [the readings](../benchmarks/2026-12-24-316-m17-exit-readings.md),
  [#316](https://github.com/webarkit/webarkit/issues/316)). Four facts:
  - On synthetic frames, most of the step's large wrong fits rest on 8 to
    13 inliers in a small part of the target: 30 of the 45 of today's
    selection.
  - On real footage of the pinball target leaving the frame, that case is
    rare. With every frame processed it is in 3 of 2,118 frames with the
    reading's seed, and in 3 to 7 over eight seeds. At the modelled pace
    of the tablet it is in under 0.5% of the frames processed during the
    exits, in the median of eight seeds; one seed, on one schedule,
    reaches 1.02%. Where a reference exists, the largest error measured
    is 5.38 target px against a limit of 11.11, with some steps undecided
    because of the reference's own error.
  - So a check on the fit's geometry was not tried further, and the
    step's verdict stays as shipped.
  - A fit with six parameters instead of eight needs a calibrated camera:
    with the focal length 10% off, it turned 5% to 7% of the right fits
    into large wrong ones.

  This entry changes no decision of this ADR.
- What M18 — a second try from the last pose when a held step is refused,
  first on desktop replays, then in a session on the tablet — found,
  recorded on 2026-12-30
  ([the desktop checks](../benchmarks/2026-12-25-319-m18-second-try.md),
  [the session](../benchmarks/2026-12-29-321-m18-tablet-session.md),
  [#321](https://github.com/webarkit/webarkit/issues/321)). Five facts:
  - Of two desktop checks, the first said no by its rule, and the second,
    on new footage and with another measure, said yes.
  - On the tablet, over 48 runs of three clips and by a rule registered
    before them, with the second try the tracking is interrupted 8.06 times a
    minute instead of 16.78, and the wait for a new pose is 11.35 seconds a
    minute instead of 15.06, each loop read from the moment both runs of a
    pair track. No second try that was kept, on 70 different clip frames, gave a
    wrong pose.
  - The second try goes on by default, by the maintainer's ruling of
    2026-12-29, in a pull request of its own.
  - The gain is large on the two clips on which the idea was first seen,
    54% and 91% fewer interruptions, and 16% on the third. It is one
    target, one tablet, one day and recorded video; a faster device was
    not measured.
  - For point 5's 8 ms: on this tablet, without the second try and over the
    frames that end in `TRACK`, the eight runs of a clip put together, the
    step's 95th percentile is 22.7 ms on the table clip, 23.7 on the wall
    clip and 23.6 on the third. Its median on the same frames is 17.2, 18.7
    and 19.3 ms, where M9 had 12.6 on the table clip and 14.5 on the wall
    clip. On a frame that tries twice, the two steps take 23 to 30 ms more
    than one, between the medians of all the frames that ran a step.

  This entry changes no decision of this ADR.

## Action items

1. [x] Review and accept this ADR; add a pointer to `docs/adr/` in `AGENTS.md`.
2. [x] Review and accept [`docs/specs/nft-target-format.md`](../specs/nft-target-format.md) (v0).
3. [x] Scaffold `packages/nft-tracker` (package.json, tsconfig, vitest, LGPL headers) and append it to the root `build` script **after** the spec — the build order is load-bearing.
4. [x] **M1 — parity:** a detection-only `NftTracker` equivalent to the webcam demo; move `buildLevelIndex` / `matchPerLevel` from `examples/js/pinball-shared.mjs` into the package, with tests.
5. [x] File the contract issues listed under "Contract gaps".
6. [x] Pick the reference device; record baseline numbers for the stateless demo. Reference device: a Samsung-class Android tablet, model `Tab_9_WiFi`. See [`docs/benchmarks/README.md`](../benchmarks/README.md#2026-09-19--adr-0001-action-item-6-baseline) (2026-09-19) — measured **on-device**, not on a desktop browser against tablet-sourced footage, a distinction that matters here (see that file's own note on why).
7. [ ] **M2** patch tracker + state machine → **M3** IPPE + One Euro filter → **M4** target compiler with synthetic views. Each milestone is measured against the previous one on the same recorded sequences.

## References

- `packages/cv-backend-spec/src/cv_backend.ts` — the contract and its layering statement.
- `examples/README.md` — per-level matching, the stateless webcam demo, the single-scale live-frame limitation.
- jsfeatNext#96 (contract), jsfeatNext#128 (descriptor selection and capabilities), jsfeatNext#129 (`filterMatches`); webarkit/webarkit#11 (RANSAC restarts).
- D. Wagner, G. Reitmayr, A. Mulloni, T. Drummond, D. Schmalstieg, *Real-Time Detection and Tracking for Augmented Reality on Mobile Phones*, IEEE TVCG 16(3), 2010 — the detection + patch-tracker architecture.
- F. Göttl, P. Gagel, J. Grubert, *Efficient Pose Tracking from Natural Features in Standard Web Browsers*, Web3D 2018 (arXiv:1804.08424) — the same architecture in WebAssembly.
- T. Collins, A. Bartoli, *Infinitesimal Plane-Based Pose Estimation*, IJCV 109(3), 2014.
