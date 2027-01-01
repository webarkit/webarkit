/*
 *  tracker.ts
 *  nft-tracker
 *
 *  This file is part of nft-tracker - WebARKit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  nft-tracker is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  nft-tracker is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with nft-tracker.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  As a special exception, the copyright holders of this library give you
 *  permission to link this library with independent modules to produce an
 *  executable, regardless of the license terms of these independent modules, and to
 *  copy and distribute the resulting executable under terms of your choice,
 *  provided that you also meet, for each linked independent module, the terms and
 *  conditions of the license of that module. An independent module is a module
 *  which is neither derived from nor based on this library. If you modify this
 *  library, you may extend this exception to your version of the library, but you
 *  are not obligated to do so. If you do not wish to do so, delete this exception
 *  statement from your version.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *             Thorsten Bux @ThorstenBux https://github.com/ThorstenBux
 *
 */

/**
 * The NFT tracker: find a trained planar target in a camera frame, then follow it.
 *
 * **LOST → DETECT → TRACK (milestone M2).** A frame without a lock runs the
 * detection pipeline of M1 — detect the frame at one level, describe, match
 * the target one pyramid level at a time, optionally filter, estimate a
 * homography, decompose it — and a detection that succeeds locks the tracker
 * on its homography. A frame with a lock runs none of detect, describe or
 * match: it predicts this frame's homography from the last two
 * (`predictHomography`), aligns the target's patches (§5.7) where the
 * prediction puts them (`alignPatch`, on a frame pyramid built once and only
 * as deep as the patches start), fits a homography to them
 * (`robustHomography`) and judges it (`trackFrame`). A step that fails drops
 * the lock, says why (`trackLoss`), and the same frame is detected again; a
 * detection that fails is `"LOST"`. Before the lock drops, a refused step
 * whose lock had a previous pose is tried once more from the last one, by
 * default: the `secondTry` option turns it off ({@link SecondTryOptions}).
 *
 * **Detection-only.** With `detectionOnly`, or a target that cannot be
 * tracked — no patches ("the tracker then runs in detection-only mode",
 * §5.7), fewer than `minTrackedPatches`, or smaller than 3 × 3 — every frame
 * is detected from scratch and nothing is carried between frames: exactly
 * M1, which the parity test checks unchanged. `detectionOnly` says which.
 *
 * **External detection (M3).** The detection pipeline costs about 79 ms p50
 * on the reference device (docs/benchmarks/README.md, "Results
 * (2026-09-26)") against a 33 ms frame budget, and in the default mode a
 * frame without a lock pays it on the thread that called `process`. The
 * pipeline is exported as `prepareDetection` and `detectTarget`
 * (detection.ts) so that the application can run it where it likes — in a
 * worker it owns, with a setup built from the same target — and hand the
 * `Detection` back to `process` as its third argument. With
 * `externalDetection: true` the tracker never detects itself: a frame
 * without a lock and without a handed-in detection is `"LOST"` with
 * `reason: "no-detection"`, makes no backend call, and says
 * `needsDetection`. A handed-in detection is of an earlier frame, so its
 * homography is not this frame's pose: the tracker locks on it and runs a
 * tracking step **on the same frame**, which carries the pose to this frame
 * and checks it — `"TRACK"` if it holds, `"LOST"` with
 * `reason: "unconfirmed"` and the step's `trackLoss` if not. A detection
 * handed in while a lock holds is ignored (`detectionUse`). The tracker
 * keeps no request state and no frame: how many detections are in flight,
 * and of which frames, is the application's policy, and the worker is the
 * application's (ADR-0001 point 7). Without the option the tracker is M2's,
 * but for the second try, which M2 did not have.
 *
 * **What tracking survives**, measured on synthetic camera-path frames with
 * the second try off (270 × 360, pinball at 0.45; track_frame.test.ts,
 * tracker_state_machine.test.ts). One step recovers the pose — within 0.5 px
 * RMS at the patch centres — from a prediction up to 4 px, 3.5° of roll or 5%
 * of scale off, on every render measured. Past 4 px of translation it refuses
 * rather than accept a wrong pose (pinned to 6 px, measured to 20 px). From
 * 4° of roll, or past 8% of scale, it may accept one: 0.55–1.6 px off at
 * 4–5° of roll (−4° already, on both views), up to 9.4 px off when the
 * target shrinks 8–11% in one frame, and 3.65 px off when it grows 9% (one
 * view). That takes such a change on a step with no velocity to predict it —
 * a lock's first, or a second try, which starts from the last pose. After the 8–10% changes of scale and −4.5° of roll
 * measured (5 renders × 2 views), the next step came within 0.9 px or
 * refused, and the one after within 0.25 px or re-detected; but the wrong
 * pose is returned as `"TRACK"` meanwhile, with a quality of 0.12–0.20. Right
 * fits on as few patches reach 0.20, so quality flags it without separating
 * it, and so far no rule does ({@link DEFAULT_MAX_FIT_RMS} has the
 * measurements). A sequence survives a sudden change of velocity of 4 px per
 * frame. The first prediction after a detection has no velocity, and the
 * second's carries the detection's own error (about 1 px RMS on those
 * frames), so faster motion re-detects every frame until it slows. As a
 * target leaves the frame, the last tracked frames fit the few patches still
 * in view and extrapolate to the rest: up to 1.2 px RMS off over the patch
 * centres, 2.5 px at the far end.
 *
 * **Patch levels are a lever M3's tuning pass did not try** (its rounds were
 * the iteration cap, the patch count, the lock minimum and the patch size). All
 * but one patch of `examples/targets/pinball.wnft` come from level 0 (47 of
 * 48; the other is from level 1), and on the camera path the target is seen
 * at about half level 0's scale: each patch is sharper than the frame it is
 * aligned in. That is why the basin is the narrow one — on this suite's
 * frames (one blur pass, noise σ = 2, and M2's 64 level-0 patches, which the
 * tests' fixture keeps), 84% of
 * alignments converge from 2 px off and 68% from 3, 78% and 61% within
 * 0.5 px of the truth; unblurred, 92% and 72% (measured in review, not
 * pinned) — why a right alignment's gain sits near 0.5, and why its residual
 * cannot tell it from a wrong one — only its correlation with the patch can
 * (`DEFAULT_MIN_PATCH_ZNCC`), and that still costs 1% of right alignments.
 * Patches at the level the target is viewed at measured a wider basin on
 * unblurred frames (97% from 3 px at σ = 1; align_patch_basin.test.ts) and a
 * residual that separates.
 *
 * Portability rules it keeps (ADR-0001 point 7): no DOM, no timers, no
 * `requestAnimationFrame`, no camera access and no clock — the application
 * owns the loop, hands in a `GrayImage` and a timestamp, and may hand in a
 * `clock` to have each result timed; results are explicit `{ ok, ... }`
 * values, never exceptions (a frame that is not a `GrayImage` while locked,
 * and options out of their domain, are contract violations, and throw).
 *
 * **On determinism.** Point 7 also asks that every random choice go through an
 * injectable RNG. This class makes none: the one random choice in the pipeline
 * is the minimal-sample draw inside `estimateHomography`, which is below the
 * contract and seedable through its `RansacOptions.rng`
 * (webarkit/webarkit#24). The `rngFor` option reaches it: for each detection
 * the tracker runs itself, it asks the factory for a generator, with the
 * frame's `timestampMs`, and `detectTarget` passes the answer to the
 * estimate (#188). The tracker chooses no policy: a caller seeding a whole
 * run returns the same generator every time, and one seeding each frame
 * builds one from the frame (#151 decides which the bench uses). Absent, or
 * answering `undefined`, the backend draws from its own source, as before
 * #188. The tracker does not read `capabilities.deterministicRansac`, since
 * a backend that does not honour the option ignores it as the contract
 * allows; a caller that relies on the draws checks the flag first
 * (#137, "Usage rule, 2026-10-15"). The
 * tracking state draws nothing: a sequence of frames gives the same states
 * and homographies, bit for bit, for the same RANSAC draws in its
 * detections.
 */

import type { CvBackend, GrayImage, Keypoint, Mat3, Pose } from "@webarkit/cv-backend-spec";
import { POSE_AMBIGUITY_SIGMA_TRACK_PX, selectPose, targetGrid } from "./pose/select_pose.js";
import type { PoseSelection } from "./pose/select_pose.js";
import { conditioning, conditioningRefuses } from "./pose/conditioning.js";
import type { ConditioningReading, ConditioningThresholds } from "./pose/conditioning.js";
import { PoseFilter } from "./pose/pose_filter.js";
import type { PoseFilterLayers } from "./pose/pose_filter.js";
import { guardPose } from "./pose/pose_guard.js";
import type { PoseGuardReading } from "./pose/pose_guard.js";
import {
    DEFAULT_MAX_SCENE_KEYPOINTS,
    DEFAULT_RANSAC_THRESHOLD,
    DEFAULT_RATIO,
    DEFAULT_SCENE_LEVELS,
    detectTarget,
    prepareDetection,
} from "./detection.js";
import type { Detection, DetectionSetup } from "./detection.js";
import type { TargetDb } from "./target/types.js";
import { trackFrame, trackTarget } from "./tracking/track_frame.js";
import type {
    TrackFrameOptions,
    TrackFrameResult,
    TrackLoss,
    TrackStats,
    TrackStepTimings,
    TrackTarget,
} from "./tracking/track_frame.js";
import type { DetectionUse, TrackingState } from "./tracking/types.js";

/*
 * The tracking state's defaults. M3's tuning pass (#93;
 * docs/benchmarks/README.md, "The pass (2026-09-29): not tunable above the
 * contract") changed none of them. It tuned two and kept both,
 * `alignMaxIterations` (round 1) and `minTrackedPatches` (round 4); round 5,
 * on `alignEpsilon`, did not run; and the rest were outside its scope ("What
 * this plan does not test"). Each comment below says which. Where one was
 * measured, the measurement is cited; the others are the configurations #63
 * and #64 measured their functions under.
 */

/**
 * Most frame pyramid levels a tracking frame builds. Fewer are built when the
 * patches start on fewer (`frameLevelsFor`): on the camera path, pinball's
 * patches need one, the frame itself. Four covers a level-0 patch seen at up
 * to twice its scale. Outside M3's tuning pass (the pyramid).
 */
export const DEFAULT_MAX_FRAME_LEVELS = 4;

/**
 * `alignPatch`'s iteration cap per level: #63's measured configuration, kept
 * by M3's tuning pass (round 1: a lower cap bought 11–17% of the step on
 * moving footage by cutting right alignments short).
 */
export const DEFAULT_ALIGN_MAX_ITERATIONS = 30;

/**
 * `alignPatch`'s convergence step, frame px: #63's measured configuration.
 * Untested by M3's tuning pass: round 5, its round, did not run.
 */
export const DEFAULT_ALIGN_EPSILON = 0.01;

/**
 * Estimate gain and bias with each patch's translation: camera exposure
 * changes, and a lost patch then ends `"singular"`, which the tracker reads
 * (align_patch.ts, point 6). Outside M3's tuning pass: the ZNCC gate reads the
 * least-squares gain, which only photometric alignment has.
 */
export const DEFAULT_PHOTOMETRIC = true;

/**
 * Tukey's cutoff, frame px: the detection state's RANSAC threshold, and #64's
 * configuration for its 45% breakdown. It also bounds the prediction error a
 * step survives: 4 px measured on the camera path (track_frame.test.ts),
 * since `robustHomography` starts weighting at the prediction. Outside M3's tuning pass
 * (the fit's options).
 */
export const DEFAULT_TUKEY_C = 4;

/**
 * `robustHomography`'s iteration cap: #64's measured configuration. A fit that
 * reaches it is reported (`TrackStats.fitConverged`), not refused; on the
 * camera path only a fit the other rules refused has (`TrackStats`).
 * Outside M3's tuning pass (the fit's options).
 */
export const DEFAULT_FIT_MAX_ITERATIONS = 20;

/**
 * `robustHomography`'s convergence tolerance, px: #64's measured
 * configuration. Outside M3's tuning pass (the fit's options).
 */
export const DEFAULT_FIT_EPSILON = 1e-6;

/**
 * Fewest correspondences a tracking frame may fit, and fewest the fit may
 * keep with a weight. The second is the bound that decides: every accepted
 * fit keeps at least 8 inliers, twice the 4 a homography needs. Up to 12
 * correspondences it refuses before {@link DEFAULT_MAX_OUTLIER_SHARE} would
 * (10 with 3 weighed 0 ends `"too-few-patches"`, not `"too-many-outliers"`);
 * at 13 and 14 the two refuse at the same count, reported as
 * `"too-many-outliers"`, which is checked first; from 15 the share binds
 * first.
 * Measured with every rule in place, on pinball at the camera path's scale
 * (2 views × 5 renders, predictions to 8 px, 6° and 12% off;
 * track_frame.test.ts pins one render): right fits kept 12 inliers or more,
 * and the wrong fits the rules let through 8–13. So 8 narrows the wrong fits
 * without separating them; 12 would refuse 15 of those 24, every one over
 * 1.6 px off among them, at no margin to the right fits. M3's tuning pass
 * kept 8 (round 4): lowering the minimum won no right fit, and every fit it
 * let through was wrong.
 */
export const DEFAULT_MIN_TRACKED_PATCHES = 8;

/**
 * Largest share of correspondences the fit may weigh 0 before the frame is
 * lost: #64's measured breakdown (every outlier rejected in 2000 seeds of
 * 2000 up to 45%; failures from 50%, 40 patches, a prediction 3 px off).
 * Outside M3's tuning pass (the fit's options).
 */
export const DEFAULT_MAX_OUTLIER_SHARE = 0.45;

/**
 * Largest weighted RMS residual, frame px, of a fit the frame may keep. A
 * wrong fit's correspondences are mostly right, which is why this and not the
 * outlier share catches it (track_frame.ts). Measured with the ZNCC gate and
 * the other rules in place, on pinball at the camera path's scale (2 views ×
 * 5 renders, 137 predictions each, to 8 px, 6° and 12% off;
 * track_frame.test.ts pins one render): right fits had at most 0.370 px. Of
 * the 38 wrong fits the other rules let through, 0.52–10.9 px off, this
 * refuses the 14 over 0.6 px; the other 24 had 0.23–0.56 px, among the
 * right fits' own, and are accepted — up to 9.4 px off, from a prediction
 * 9–10% too large in scale. 0.4 px would have refused every one more than
 * 1.5 px off, 0.03 px above the right fits: too thin a margin to set on
 * synthetic frames, since the residual scales with the alignment noise and
 * real frames may need more. Outside M3's tuning pass (the fit's options): the wrong
 * fits it lets through are #92's question, which M4's conditioning signal
 * (#104) is weighed against.
 */
export const DEFAULT_MAX_FIT_RMS = 0.6;

/**
 * Smallest zero-normalised cross-correlation a converged patch may have with
 * its window and still reach the fit (track_frame.ts), for a patch that
 * "converged" on something unlike it — above all on flat background, where
 * its gain collapses without reaching `"singular"`. Measured on pinball at
 * the camera path's scale (2 views × 5 renders, predictions to 6 px, 4° and
 * 8% off; not pinned): 0.6 turns away 1.0% of right alignments (within
 * 0.5 px of the truth) and 72% of those more than 2 px off; from the exact
 * pose, where weak patches converge too, 4.5% of right ones. On the
 * leave-and-return sequence it is what refuses a pose 232 px off, and holds
 * every TRACK frame to 1.2 px RMS (tracker_state_machine.test.ts); 0.5 and
 * 0.7 left TRACK frames 2.1 and 2.3 px RMS off there (measured once, not
 * pinned). The right alignments it turns away cost some accuracy: from the
 * exact pose, the suite's H went from 0.064 to 0.073 px off on one view, 0.134
 * to 0.190 px with half the patches culled, and 0.085 to 0.109 px with some
 * covered (track_frame.test.ts pins the values with the gate). It reads the
 * alignment's gain and bias as least-squares estimates, so with
 * `photometric: false` it is not a correlation. Outside M3's tuning pass, which names
 * it among what it does not test.
 */
export const DEFAULT_MIN_PATCH_ZNCC = 0.6;

/**
 * The conditioning signal's state (#104; M4's step 2): the two quantities
 * `d_scale` and `d_orth` of `src/pose/conditioning.ts`, read on a fit's `H`
 * under the tracker's `K` before the pose step.
 *
 * - `"off"`: nothing is computed, and the pose path is the one the campaign's
 *   baseline measures. A `K⁻¹H` that cannot be read cannot throw here,
 *   because it is never formed.
 * - `"report"`: both quantities are computed and carried on every result
 *   with a pose, as `conditioning`, separately and uncombined. Nothing is
 *   refused.
 * - `"refuse"`: computed, carried, and a fit whose `|d_scale|` exceeds
 *   `maxDScale` or whose `|d_orth|` exceeds `maxDOrth` — or whose reading
 *   could not be taken — gets no pose: a detection ends `"LOST"` with
 *   `reason: "conditioning"`, a tracking step drops its lock with
 *   `trackLoss: "conditioning"` and the frame is detected again, as after
 *   any loss, its reading in `trackLossConditioning`. Both thresholds are
 *   the caller's and both are required, numbers `≥ 0`, `+Infinity` leaving
 *   that quantity unbounded: no default exists, because the derivation of record
 *   (`docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md`) found
 *   no single value that separates right fits from gross wrong fits pooled
 *   over the sweep's two views, and M4 registers none. A refusing state
 *   without thresholds is refused at construction rather than passing
 *   everything.
 */
export type ConditioningOptions =
    | { readonly mode: "off" }
    | { readonly mode: "report" }
    | ({ readonly mode: "refuse" } & ConditioningThresholds);

/** Which of the three states a tracker's conditioning signal is in. */
export type ConditioningMode = ConditioningOptions["mode"];

/**
 * Off. Forced by the campaign, not a preference: its baseline arm is today's
 * pipeline, so the default must not change it (M4's milestone, appended
 * 2026-10-21: "switchable, default off"). `test/tracker_conditioning.test.ts`
 * asserts it, so that the baseline cannot change silently.
 */
export const DEFAULT_CONDITIONING: ConditioningOptions = Object.freeze({ mode: "off" });

/**
 * A layer of the pose filter: `minCutOff` in Hz, finite and `> 0`; `beta`
 * per unit of the layer's derivative per second (per rad/s for the rotation,
 * per model unit/s for the translation), finite and `≥ 0`. An omitted
 * parameter takes its `DEFAULT_POSE_FILTER_` constant.
 */
export interface PoseFilterLayerOptions {
    readonly minCutOff?: number;
    readonly beta?: number;
}

/**
 * One Euro filtering of the pose (#106; M5), the rotation in its tangent
 * space, on every result after the pose is selected
 * (`src/pose/pose_filter.ts`; the treatment registered in
 * `docs/benchmarks/2026-10-29-106-stage3-registration.md`).
 *
 * - `"off"`, the default: nothing is computed, and `pose` is
 *   `poseSelection.pose` on every result (with the `poseGuard` option on, the
 *   guarded pose instead).
 * - `"one-euro"`: `pose` is filtered: the guarded pose with the `poseGuard`
 *   option on, else the selected one. `poseSelection.pose` stays the selected,
 *   unfiltered pose, and `H`, the state and every other field are what the
 *   tracker computes without the filter, which feeds nothing back. Cutoffs
 *   are in Hz and `timestampMs` is read as **milliseconds**: the period is
 *   the difference of two frames' `timestampMs` divided by 1000. An omitted
 *   parameter takes the registered derived value, its `DEFAULT_POSE_FILTER_`
 *   constant; both layers are always on.
 *
 * With the filter on, a `timestampMs` that is not finite is a contract
 * violation: `process` throws a `RangeError` naming it, before the frame is
 * processed (the maintainer's ruling of 2026-10-30 on #199); it is not a
 * reset cause, and the reset rule is the registered one. A cutoff that
 * overflows — extreme finite parameters, or a period that overflows between
 * finite timestamps — makes the filter follow its input on that frame (the
 * smoothing factor takes its limit, 1). Two increasing finite timestamps so
 * close that their period underflows to 0 (about 1e-320 ms apart) are not
 * guarded, and give a `NaN` pose on that frame.
 * A key the option does not read, in it or in `rotation` or `translation`,
 * is refused by name.
 *
 * The filter resets, and the frame's pose passes through unfiltered, on a
 * result that is not `"TRACK"` (a `"DETECT"` frame does not seed it; the
 * next `"TRACK"` does), on `pose.good === false`, and on a `timestampMs` that
 * does not exceed the previous frame's, whatever that frame was; the frame
 * after a reset seeds the filter with its own pose. Its state lives on the
 * tracker, so a new tracker starts unseeded. It reads no clock, and its step
 * is not in `timings`.
 */
export type PoseFilterOptions =
    | { readonly mode: "off" }
    | {
          readonly mode: "one-euro";
          readonly rotation?: PoseFilterLayerOptions;
          readonly translation?: PoseFilterLayerOptions;
          /** The derivative's cutoff, Hz, shared by both layers. */
          readonly dCutOff?: number;
      };

/**
 * Off: the pose is the tracker's as it was before the filter existed (the
 * ruling of 2026-10-29 on #106, decision 2).
 */
export const DEFAULT_POSE_FILTER: PoseFilterOptions = Object.freeze({ mode: "off" });

/**
 * The guard of #133: the closed form below a tilt threshold, the selection at
 * it and above it, on `"TRACK"` and `"DETECT"` frames alike
 * (`src/pose/pose_guard.ts`; the treatment registered in
 * `docs/benchmarks/2026-11-06-228-133-stage3-registration.md`, "Stage 3, A").
 *
 * - `"off"`, the default: nothing is computed, and a result has no
 *   `poseGuard` key.
 * - `"closed-form-below"`: the tilt is `acos(clamp(R[8], −1, 1))`, degrees, of
 *   the closed form on the frame's own `H` and the tracker's `K`. Below
 *   `thresholdDeg`, `pose` is that closed form; at it and above it, the
 *   selection, including its own fallbacks, so IPPE is what a tilt of exactly
 *   the threshold gets. A closed form with `good: false` has no tilt, and the
 *   frame keeps its selection. An omitted `thresholdDeg` takes
 *   {@link DEFAULT_POSE_GUARD_THRESHOLD_DEG}. At 0 no frame is guarded.
 *
 * `poseSelection` stays the selection on every frame, IPPE's pose included;
 * `H`, the state and every other field are what the tracker computes without
 * the guard, which feeds nothing back. A frame guarded is counted by
 * {@link NftTracker.fallbackFrames}, and each `ok` result's `poseGuard` reads
 * the tilt and says whether it was. The pose filter, with its option on, reads
 * the guarded pose.
 *
 * **The scope.** The default threshold was derived from a construction that
 * renders and estimates with the same `K`, and the crossover moves under a
 * focal-length mismatch, in opposite directions on two readings (#233,
 * question E). So it is a parameter, no claim is made that 10° suits any real
 * camera, and the guard's adoption, and its threshold for a calibrated camera,
 * wait for #109.
 *
 * A threshold given with the guard off, one that is not finite or lies outside
 * `[0, 180]`, an unknown mode, and a key the option does not read are each a
 * `RangeError` at construction.
 */
export type PoseGuardOptions =
    | { readonly mode: "off" }
    | { readonly mode: "closed-form-below"; readonly thresholdDeg?: number };

/** Off: the pose is the tracker's as it was before the guard existed. */
export const DEFAULT_POSE_GUARD: PoseGuardOptions = Object.freeze({ mode: "off" });

/**
 * A second try from the last pose (#320, M18): `"last-pose"`, the default
 * (#321), or `"off"`. When `trackFrame` refuses the step of a lock with a
 * `previous` pose, the step runs once more on the same frame with
 * `previous = null`, so it starts from the last pose instead of the
 * prediction, with the same options.
 *
 * - **Accepted,** its result is the frame's result, and the lock is what any
 *   accepted step leaves: the old current pose, then the new one.
 * - **Refused,** by the step or by `conditioning` after it, the lock drops and
 *   the frame goes on as with the option off. When the second step itself is
 *   refused, `trackLoss` and `tracking` are the first step's. When the step
 *   accepts and `conditioning` refuses it, `trackLoss` is `"conditioning"` and
 *   `tracking` is the second try's.
 *
 * It never follows an accepted step; nor a lock's first step or the step that
 * confirms a consumed detection, which have no prediction to be wrong; nor a
 * refusal by the `conditioning` option, which reads an accepted step. A second
 * try the step accepts is read by `conditioning` like any accepted step. Each
 * result carries what became of it as `secondTry` ({@link SecondTryReading}).
 *
 * With `"off"` a refused step drops the lock at once, as before the option
 * existed, and no result has the `secondTry` key. A tracker that only detects
 * holds no lock and never tries again: by default its results carry the key,
 * `null`, and nothing else of them changes.
 *
 * **On by default for what a tablet measured**
 * (docs/benchmarks/2026-12-29-321-m18-tablet-session.md): 52% fewer
 * interruptions of the lock a minute over three clips, from 16% to 91% by clip,
 * and on a frame that tries twice the two steps take 23 to 30 ms more than one.
 * One target, one tablet, recorded video; the gain is large on the two clips on
 * which the idea was first seen, and small on the third; a faster device was not
 * measured.
 *
 * An unknown mode, and a key the option does not read, are each a
 * `RangeError` at construction.
 */
export type SecondTryOptions = { readonly mode: "off" } | { readonly mode: "last-pose" };

/** On (#321): a refused step of a lock with a previous pose is tried once more, from the last pose. */
export const DEFAULT_SECOND_TRY: SecondTryOptions = Object.freeze({ mode: "last-pose" });

/**
 * What became of a frame's second try, with the `secondTry` option on.
 * `kept: true` says the frame's result is the second try's. `kept: false`
 * says it is not, and `loss` why: the step's own reason, or
 * `"conditioning"` when the step accepted it and that option refused it.
 */
export type SecondTryReading =
    | { readonly kept: true; readonly loss: null }
    | { readonly kept: false; readonly loss: TrackLoss };

/**
 * `"closed-form-below"`'s threshold, degrees, when it is omitted: where both
 * rules first hold at the grid of the characterisation's table, a construction
 * that renders and estimates with the same `K` (see {@link PoseGuardOptions}).
 */
export const DEFAULT_POSE_GUARD_THRESHOLD_DEG = 10;

/**
 * The derived values, `"one-euro"` mode's defaults: each layer's from its own
 * sweep in #197's probe, by the derivation rule the maintainer ruled on
 * 2026-10-29 (`docs/benchmarks/2026-10-29-106-stage3-registration.md`, "The
 * derived parameters"). Three are near what selected them: the translation's
 * step ratio at rest, 0.244 against 0.25; the rotation's `wander` difference,
 * 0.4789 against 0.5 px; and `beta` 0.1 for the translation is the probe
 * grid's largest value, so it is set by the grid's edge.
 */
export const DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF = 1;
/** Per rad/s. See {@link DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF}. */
export const DEFAULT_POSE_FILTER_ROTATION_BETA = 10;
/** Hz. See {@link DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF}. */
export const DEFAULT_POSE_FILTER_TRANSLATION_MIN_CUTOFF = 1;
/** Per model unit/s. See {@link DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF}. */
export const DEFAULT_POSE_FILTER_TRANSLATION_BETA = 0.1;
/** Hz, shared by both layers: the probe did not vary it. See {@link DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF}. */
export const DEFAULT_POSE_FILTER_D_CUTOFF = 1;

/** Why a frame produced no homography. */
export type TrackFailure =
    /** Fewer than the 4 correspondences a homography needs. */
    | "too-few-matches"
    /** Enough matches, but RANSAC found no model they agree on. */
    | "no-consensus"
    /**
     * RANSAC accepted a model on fewer than `MIN_DETECTION_INLIERS` inliers,
     * a minimal fit, and the detection refused it: no lock was set and no
     * pose computed. `numInliers` is the fit's own count.
     */
    | "too-few-inliers"
    /**
     * RANSAC accepted a model on enough inliers whose `H` does not show the
     * target facing the camera (`targetSide`, webarkit/webarkit#202), and the
     * detection refused it: no lock was set and no pose computed.
     * `numInliers` is the fit's own count.
     */
    | "not-facing"
    /**
     * No lock, and no detection: with `externalDetection`, the tracker runs
     * none itself, and none was handed to `process` this frame. The result
     * says `needsDetection`.
     */
    | "no-detection"
    /**
     * A detection was handed in and consumed, but the tracking step that
     * carries its homography to this frame refused it — `trackLoss` says
     * why. The detection is of an earlier frame, and the target moved past
     * what one step recovers, or the detection was wrong to begin with.
     */
    | "unconfirmed"
    /**
     * A detection's homography was refused by the conditioning signal under
     * the caller's thresholds (the `conditioning` option, refusing state
     * only): no lock was set and no pose computed. The result carries the
     * reading as `conditioning`.
     */
    | "conditioning";

export interface NftTrackerOptions {
    /** See {@link DEFAULT_SCENE_LEVELS}. */
    readonly sceneLevels?: number;
    /** See {@link DEFAULT_MAX_SCENE_KEYPOINTS}. */
    readonly maxSceneKeypoints?: number;
    /** See {@link DEFAULT_RATIO}. */
    readonly ratio?: number;
    /** See {@link DEFAULT_RANSAC_THRESHOLD}. */
    readonly ransacThreshold?: number;
    /** Never track: every frame runs detection, and nothing is carried between frames (M1). Default `false`. */
    readonly detectionOnly?: boolean;
    /**
     * Never detect: the application runs `detectTarget` where it likes — in
     * a worker it owns, typically — and hands the result to {@link
     * NftTracker.process}. A frame without a lock and without one is
     * `"LOST"` with `reason: "no-detection"`, costs no backend call, and
     * says `needsDetection`. Default `false`: the tracker detects itself on
     * a frame without a lock, as in M2. Either way, a detection handed in is
     * consumed. May be combined with `detectionOnly`.
     */
    readonly externalDetection?: boolean;
    /** See {@link DEFAULT_MAX_FRAME_LEVELS}. Integer in `[1, 256]`. */
    readonly maxFrameLevels?: number;
    /** See {@link DEFAULT_ALIGN_MAX_ITERATIONS}. Integer `≥ 1`. */
    readonly alignMaxIterations?: number;
    /** See {@link DEFAULT_ALIGN_EPSILON}. Finite, `> 0`. */
    readonly alignEpsilon?: number;
    /** See {@link DEFAULT_PHOTOMETRIC}. */
    readonly photometric?: boolean;
    /** See {@link DEFAULT_TUKEY_C}. Finite, `> 0`. */
    readonly tukeyC?: number;
    /** See {@link DEFAULT_FIT_MAX_ITERATIONS}. Integer `≥ 1`. */
    readonly fitMaxIterations?: number;
    /** See {@link DEFAULT_FIT_EPSILON}. Finite, `> 0`. */
    readonly fitEpsilon?: number;
    /** See {@link DEFAULT_MIN_TRACKED_PATCHES}. Integer `≥ 4`. */
    readonly minTrackedPatches?: number;
    /** See {@link DEFAULT_MAX_OUTLIER_SHARE}. In `[0, 1)`. */
    readonly maxOutlierShare?: number;
    /** See {@link DEFAULT_MAX_FIT_RMS}. Finite, `> 0`. */
    readonly maxFitRms?: number;
    /** See {@link DEFAULT_MIN_PATCH_ZNCC}. In `[0, 1)`; 0 turns the gate off. */
    readonly minPatchZncc?: number;
    /**
     * See {@link ConditioningOptions} and {@link DEFAULT_CONDITIONING}. In the
     * refusing state both thresholds are required, numbers `≥ 0`, `+Infinity`
     * leaving that quantity unbounded: the shape the derivation of record found
     * on the sweep's second view, where "τ_s must stay below 0.04174 there
     * while τ_o may rise without limit"
     * (`docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md`, "Two
     * separate thresholds", the bullet "Per view, both separate").
     */
    readonly conditioning?: ConditioningOptions;
    /**
     * See {@link PoseFilterOptions} and {@link DEFAULT_POSE_FILTER}. In
     * `"one-euro"` mode `timestampMs` is read as milliseconds and the cutoffs
     * are in Hz; a parameter given with `mode: "off"` is refused, as
     * `conditioning` refuses a threshold outside its refusing state.
     */
    readonly poseFilter?: PoseFilterOptions;
    /**
     * See {@link PoseGuardOptions} and {@link DEFAULT_POSE_GUARD}. A threshold
     * given with `mode: "off"` is refused, as `poseFilter` refuses a parameter.
     */
    readonly poseGuard?: PoseGuardOptions;
    /** See {@link SecondTryOptions} and {@link DEFAULT_SECOND_TRY}. */
    readonly secondTry?: SecondTryOptions;
    /**
     * A clock in milliseconds, e.g. `() => performance.now()`. When given,
     * every result carries {@link TrackTimings}; the tracker reads no clock of
     * its own (ADR-0001 point 7).
     */
    readonly clock?: () => number;
    /**
     * The RANSAC generator for a detection the tracker runs itself: called
     * once per such detection, with the frame's `timestampMs` as given to
     * {@link NftTracker.process} and nothing else, never on a frame that
     * tracks. The generator it returns, a uniform source in [0, 1), is passed
     * to {@link detectTarget} and from there to `estimateHomography` as
     * `RansacOptions.rng` (webarkit/webarkit#24). Returning the same
     * generator every time seeds the run as a whole; the tracker has no
     * per-frame policy of its own. `undefined`, or no option, leaves the
     * draw to the backend, as before webarkit/webarkit#188. An option that is
     * not a function is a `RangeError` at construction; an answer that is
     * neither a function nor `undefined` is a `RangeError` from the
     * `process` call that gets it, after which the tracker's state is
     * unspecified, as after any contract violation.
     *
     * A detection handed in from outside (`externalDetection`, or the third
     * argument of `process`) is the caller's: it passes its own `rng` to
     * `detectTarget`, and this factory is not called for it.
     */
    readonly rngFor?: (frame: { readonly timestampMs: number }) => (() => number) | undefined;
}

/** Where a frame's time went, ms, by the `clock` option. */
export interface TrackTimings {
    /** The whole `process` call, the pose filter's step excepted (the `poseFilter` option). */
    readonly totalMs: number;
    /** The detection pipeline, pose included, when it ran this frame; else 0. */
    readonly detectMs: number;
    /**
     * The tracking step when it ran — prediction, cull, pyramid, alignment,
     * fit, judgement; the pose (a backend call) is not in it. On `"TRACK"`
     * frames, ADR-0001 point 5's "tracker-side TypeScript compute in the
     * tracking state". Else 0. A frame may run more than one step, and this
     * is the sum of those that ran (as are the three parts below): a second
     * one when it drops its lock and then confirms a consumed detection, and
     * one more when the `secondTry` option tried its refused step again,
     * whether or not that was kept. Three at most.
     */
    readonly trackMs: number;
    /** Part of `trackMs` building the frame pyramid: ADR-0001 point 3's first candidate for the backend. */
    readonly pyramidMs: number;
    /**
     * Part of `trackMs` in `alignPatch`: each patch's warp and its alignment.
     * Choosing the pyramid's depth, the cull, the prediction and the
     * judgement are in `trackMs` only.
     */
    readonly alignMs: number;
    /** Part of `trackMs` in `robustHomography`. */
    readonly fitMs: number;
}

/** Fields every result carries in M2, on both branches. */
interface TrackingFields {
    /**
     * Why this frame's tracking step dropped its lock; `null` if it held, or
     * no step ran. A frame that drops its lock is detected again at once, so
     * this can accompany a `"DETECT"` result as well as a `"LOST"` one. On a
     * frame that drops its lock and then confirms a consumed
     * detection (see `consume`), this and `tracking` describe the confirming
     * step, and its `"TRACK"` result has `null` here. On a frame the
     * `secondTry` option tried again, both describe the second try if the
     * step accepted it, and the first step if not: {@link secondTry} has the
     * second one's reason.
     */
    readonly trackLoss: TrackLoss | null;
    /**
     * The reading a `trackLoss` of `"conditioning"` was refused on: the two
     * quantities of the step's fit, so that a refusal is observable even
     * when the detection that follows on the same frame carries its own
     * `conditioning`. `null` whenever `trackLoss` is anything else.
     */
    readonly trackLossConditioning: ConditioningReading | null;
    /**
     * The patch counts of the tracking step {@link trackLoss} describes, when
     * one ran this frame; else `null`.
     */
    readonly tracking: TrackStats | null;
    /**
     * What became of the frame's second try ({@link SecondTryReading}):
     * `null` when none ran. It is about the step the frame's lock ran, so on
     * a frame that then confirmed a consumed detection it still says why the
     * second try was refused, beside the confirming step's `trackLoss`.
     * Absent with the `secondTry` option off.
     */
    readonly secondTry?: SecondTryReading | null;
    /** `null` without the `clock` option. */
    readonly timings: TrackTimings | null;
    /**
     * Whether the application should produce a detection and hand it to a
     * later `process` call: `true` iff the frame ended without a lock and the
     * tracker has `externalDetection`. Always `false` without it. The tracker
     * keeps no request state — how many detections are in flight, and of
     * which frames, is the application's policy.
     */
    readonly needsDetection: boolean;
    /** What became of a detection this frame. */
    readonly detectionUse: DetectionUse;
    /**
     * `timestampMs` minus the consumed detection's own, in the caller's
     * units, when one was consumed this frame; else `null`. 0 for a
     * detection of this very frame, and negative if the caller stamped the
     * detection later than the frame: trusted, not checked.
     */
    readonly detectionLatencyMs: number | null;
}

/**
 * What one frame produced. `ok` narrows the union.
 *
 * `state` says how the frame's result was obtained (see `TrackingState`):
 * a pose comes from `"DETECT"` or `"TRACK"`, no pose is `"LOST"`.
 */
export type TrackResult =
    | (TrackingFields & {
          readonly ok: true;
          /** Detection or patch tracking produced this pose. */
          readonly state: Exclude<TrackingState, "LOST">;
          /**
           * Share of the frame's correspondences the final estimate kept, in
           * `[0, 1]`. `"DETECT"`: `numInliers / numMatches`. `"TRACK"`: the sum
           * of the robust fit's weights divided by the number of patches
           * passed to `alignPatch` this frame (patches culled before alignment
           * do not count).
           */
          readonly quality: number;
          /** Echoed back from `process`; the tracker reads no clock. */
          readonly timestampMs: number;
          /** `"DETECT"`: matches after filtering. `"TRACK"`: patch correspondences fitted. */
          readonly numMatches: number;
          /** `"DETECT"`: RANSAC inliers. `"TRACK"`: correspondences the fit weighed above 0. */
          readonly numInliers: number;
          /**
           * Row-major 3x3 mapping target level-0 pixels into the frame — this
           * frame, with one exception: a detection-only tracker cannot carry
           * a consumed detection forward, so its `"DETECT"` result for one is
           * the DETECTED frame's `H` (and `pose`), `detectionLatencyMs` old.
           */
          readonly H: Mat3;
          /**
           * The frame's pose. With the `poseFilter` and `poseGuard` options
           * off, the defaults, the decomposition of {@link H},
           * `poseSelection.pose` itself. With the guard on, the closed form on
           * a frame it guards (see {@link poseGuard}). With the filter on,
           * that pose filtered over the frames before it, except on a frame
           * the filter passes through — a reset frame, and the seeding frame
           * after it — where it is that pose itself. Present whenever `ok`,
           * but check `pose.good`: a homography RANSAC agreed on can still be
           * geometrically degenerate.
           */
          readonly pose: Pose;
          /**
           * What the `poseGuard` option read on this frame, and its decision,
           * taken before the filter: `guarded` says the unfiltered pose is the
           * guard's closed form, so with the `poseFilter` option on {@link pose}
           * is the filter's output on it. On a frame whose selection fell back,
           * `guarded` is `true` only when the closed form's tilt is below the
           * threshold; otherwise it is `false`, and the unfiltered pose is the
           * selection's own closed form. See {@link PoseGuardReading}. Absent
           * with the option off.
           */
          readonly poseGuard?: PoseGuardReading;
          /**
           * How the frame's pose was chosen: IPPE's two candidates and the
           * selection rule's outcome (#105; M4's step 3). `poseSelection.pose`
           * is the decomposition of {@link H}, never filtered and never
           * guarded: it is {@link pose} itself with both options off, and on a
           * frame neither changes. The tracker makes no
           * `poseFromHomography` call: the pose is computed here, above the
           * contract, from `H` and the frame's correspondences.
           */
          readonly poseSelection: PoseSelection;
          /**
           * The conditioning signal on {@link H} under `K`, read before the
           * pose step (#104): `null` in the `"off"` state, the default; the
           * two quantities, separately, in the other two. A frame the
           * refusing state refuses is not on this branch.
           */
          readonly conditioning: ConditioningReading | null;
          /**
           * The frame's keypoints, as detected. For overlays. Empty on a
           * `"TRACK"` frame, where nothing is detected — except one that
           * consumed a detection, which carries the DETECTED frame's
           * keypoints, `detectionLatencyMs` old.
           */
          readonly sceneKeypoints: readonly Keypoint[];
      })
    | (TrackingFields & {
          readonly ok: false;
          readonly state: "LOST";
          /** Always 0: nothing was kept. */
          readonly quality: 0;
          readonly reason: TrackFailure;
          readonly timestampMs: number;
          readonly numMatches: number;
          readonly numInliers: number;
          readonly H: null;
          readonly pose: null;
          /**
           * The reading the refusing state refused a detection on, when
           * `reason` is `"conditioning"`; otherwise `null`. A tracking
           * step's refusal is `trackLoss: "conditioning"` with its reading
           * in `trackLossConditioning`.
           */
          readonly conditioning: ConditioningReading | null;
          readonly sceneKeypoints: readonly Keypoint[];
      });

/** A result as the detection pipeline builds it: M1's, without M2's fields. */
type Detected =
    | Omit<Extract<TrackResult, { ok: true }>, keyof TrackingFields>
    | Omit<Extract<TrackResult, { ok: false }>, keyof TrackingFields>;

/** A `"TRACK"` frame's keypoints: none, since nothing is detected. */
const NO_KEYPOINTS: readonly Keypoint[] = Object.freeze([]);

export class NftTracker {
    /** The detection pipeline's per-target half, built once (`prepareDetection`). */
    private readonly setup: DetectionSetup;
    /**
     * Whether every frame runs detection and none tracks: asked for with the
     * `detectionOnly` option, or forced by a target that cannot be tracked —
     * no patches (§5.7), fewer than `minTrackedPatches`, or smaller than
     * 3 × 3, which `alignPatch` cannot align.
     */
    readonly detectionOnly: boolean;
    /** Whether the tracker never detects itself: the `externalDetection` option. */
    readonly externalDetection: boolean;
    /** The conditioning signal's state: the `conditioning` option's `mode`, `"off"` by default. */
    readonly conditioningMode: ConditioningMode;
    private readonly conditioningOptions: ConditioningOptions;
    /** The pose filter and its state, with the `poseFilter` option on; else `null`. */
    private readonly poseFilter: PoseFilter | null;
    /** The guard's threshold, degrees, with the `poseGuard` option on; else `null`. */
    private readonly poseGuardThresholdDeg: number | null;
    /** Whether a refused held step is tried again from the last pose: the `secondTry` option. */
    private readonly triesAgain: boolean;
    /** The target's patches with their geometry, when this tracker tracks. */
    private readonly track: TrackTarget | null;
    private readonly trackOptions: TrackFrameOptions;
    private readonly clock: (() => number) | null;
    /** The `rngFor` option, or `null`. */
    private readonly rngFor: NonNullable<NftTrackerOptions["rngFor"]> | null;
    /** The last two homographies while locked: `previous` is `null` right after a detection. */
    private lock: { readonly previous: Mat3 | null; readonly current: Mat3 } | null = null;
    /** The target's 5 × 5 grid, level-0 px: the pose selection's depth rule reads it. */
    private readonly grid: Float64Array;
    private fallbacks = 0;

    /**
     * Frames so far whose pose is not IPPE's own estimate but the closed form,
     * for any reason: an ambiguous selection (#105's rule (c)), both
     * candidates putting the plane behind the camera, or a degenerate
     * homography. One counter, by the maintainer's ruling of 2026-10-15:
     * whenever the arm does not use IPPE's estimate it is a mixture of the two
     * decompositions, and the count bounds the mixture; a run in which it is
     * large is not a measurement of IPPE. Each result's `poseSelection.outcome`
     * says which reason fired on its frame.
     *
     * With the `poseGuard` option on, a frame the guard hands to the closed
     * form is the same mixture, by the ruling on #133, and counts here too,
     * once, whether or not its selection had also fallen back; its result's
     * `poseGuard.guarded` says it was the guard.
     */
    get fallbackFrames(): number {
        return this.fallbacks;
    }

    /**
     * @param cv      The backend. Injected, never imported: the tracker runs on
     *                any implementation of the contract (ADR-0001 point 2).
     * @param target  A trained target, e.g. from `buildTargetFromImage`, or a
     *                decoded `.wnft`; its §5.7 patches are what it tracks.
     * @param K       Camera intrinsics for the frames that will be passed to
     *                {@link process}, row-major 3x3. A parameter because the
     *                tracker never sees the camera.
     * @param options Every option has a documented default; the tracking
     *                state's are checked here, and one out of its domain
     *                throws a `RangeError` naming it.
     */
    constructor(
        private readonly cv: CvBackend,
        target: TargetDb,
        private readonly K: Mat3,
        options?: NftTrackerOptions,
    ) {
        const tracking = resolveTrackingOptions(options);
        // Throws on a target this backend cannot read, in the constructor
        // rather than on the first frame: it is a mismatch between target and
        // backend, not a frame that failed to track.
        this.setup = prepareDetection(cv, target, options);
        this.trackOptions = tracking.track;
        this.clock = tracking.clock;
        this.rngFor = tracking.rngFor;
        const p = target.patches;
        this.track =
            !tracking.detectionOnly &&
            p !== undefined &&
            p.patchSize >= 3 &&
            p.count >= tracking.track.minTrackedPatches
                ? trackTarget(p, target.pyramid.scaleStep)
                : null;
        this.detectionOnly = this.track === null;
        this.externalDetection = tracking.externalDetection;
        this.conditioningOptions = tracking.conditioning;
        this.conditioningMode = tracking.conditioning.mode;
        this.poseFilter = tracking.poseFilter === null ? null : new PoseFilter(tracking.poseFilter);
        this.poseGuardThresholdDeg = tracking.poseGuardThresholdDeg;
        this.triesAgain = tracking.triesAgain;
        const [width, height] = target.pyramid.levelSizes[0];
        this.grid = targetGrid(width, height);
    }

    /**
     * The frame's pose from `H` over the correspondences the estimate used,
     * by #105's selection rule, counting a fallback frame. `sigma` is the
     * correspondences' noise, frame px: the alignment's on a tracking step,
     * the RANSAC threshold on a detection.
     */
    private selected(H: Mat3, src: Float64Array, dst: Float64Array, sigma: number): PoseSelection {
        const s = selectPose(H, this.K, src, dst, sigma, this.grid);
        if (s.chosen === "fallback") this.fallbacks++;
        return s;
    }

    /**
     * The result's `pose`, and with the `poseGuard` option on its `poseGuard`
     * key, for the frame's `H` and {@link selected}'s selection; before the
     * filter, which reads `pose`. With the option off nothing is computed and
     * there is no key. A frame guarded counts in {@link fallbackFrames} unless
     * {@link selected} already counted it.
     */
    private guarded(
        H: Mat3,
        selection: PoseSelection,
    ): { readonly pose: Pose; readonly poseGuard?: PoseGuardReading } {
        const thresholdDeg = this.poseGuardThresholdDeg;
        if (thresholdDeg === null) return { pose: selection.pose };
        const { pose, reading } = guardPose(H, this.K, selection.pose, thresholdDeg);
        if (reading.guarded && selection.chosen !== "fallback") this.fallbacks++;
        return { pose, poseGuard: reading };
    }

    /**
     * The conditioning signal on a fit's `H` under the tracker's `K`, read
     * before {@link selected} runs on it (#104: "computed on the fit, before
     * the pose step"), and whether the refusing state refuses it. `null` in
     * the `"off"` state, where nothing is computed.
     */
    private condition(
        H: Mat3,
    ): { readonly reading: ConditioningReading; readonly refused: boolean } | null {
        const o = this.conditioningOptions;
        if (o.mode === "off") return null;
        const reading = conditioning(H, this.K);
        return { reading, refused: o.mode === "refuse" && conditioningRefuses(reading, o) };
    }

    /**
     * One frame.
     *
     * @param frame       The frame, a `GrayImage`.
     * @param timestampMs The frame's timestamp, in the caller's units; echoed
     *                    back, and the reference for `detectionLatencyMs`.
     *                    With the `poseFilter` option on, read as milliseconds,
     *                    and must be finite: one that is not is a
     *                    `RangeError`, thrown before the frame is processed
     *                    (see {@link PoseFilterOptions}).
     * @param detection   A detection computed elsewhere — by `detectTarget`,
     *                    in a worker the application owns — of an earlier
     *                    frame. Consumed when this frame ends without a lock
     *                    (see the class comment); ignored when the lock holds.
     *                    Trusted as `detectTarget` produced it.
     */
    process(frame: GrayImage, timestampMs: number, detection?: Detection | null): TrackResult {
        const f = this.poseFilter;
        // With the filter on, a timestamp that is not finite is a contract
        // violation, refused before the frame is processed (the maintainer's
        // ruling of 2026-10-30 on #199): not a reset cause, so the registered
        // reset rule is unchanged. With the filter off it is echoed, as before.
        if (f !== null && !Number.isFinite(timestampMs)) {
            throw new RangeError(
                `NftTracker: timestampMs must be finite with the poseFilter option on, got ${timestampMs}`,
            );
        }
        const r = this.processFrame(frame, timestampMs, detection);
        if (f === null) return r;
        // Every result reaches the filter, a "LOST" one included: its
        // timestamp is the reset rule's reference for the next frame. Here
        // `r.pose` is the unfiltered pose: the guarded one with the guard on.
        const pose = f.apply(r);
        return r.ok && pose !== r.pose ? { ...r, pose: pose! } : r;
    }

    /** {@link process} before the pose filter: every result's `pose` is its selection's, or the guard's. */
    private processFrame(
        frame: GrayImage,
        timestampMs: number,
        detection?: Detection | null,
    ): TrackResult {
        const clock = this.clock;
        const start = clock === null ? 0 : clock();
        let trackLoss: TrackLoss | null = null;
        let trackLossConditioning: ConditioningReading | null = null;
        let tracking: TrackStats | null = null;
        let secondTry: SecondTryReading | null = null;
        const steps: (TrackStepTimings | null)[] = [];
        const lock = this.lock;
        if (lock !== null && this.track !== null) {
            let r = this.step(frame, lock);
            steps.push(r.timings);
            if (this.triesAgain && !r.ok && lock.previous !== null) {
                // The same step, from the last pose: a lock with no previous
                // one predicts that pose. Accepted, the step leaves the lock
                // with the old current pose as its previous one, as ever.
                const second = this.step(frame, { previous: null, current: lock.current });
                steps.push(second.timings);
                secondTry = second.ok
                    ? { kept: true, loss: null }
                    : { kept: false, loss: second.loss };
                if (second.ok) r = second;
            }
            tracking = r.stats;
            // The conditioning signal reads the fit before the pose step; a
            // refusal is a loss of the step like any other below.
            const c = r.ok ? this.condition(r.H) : null;
            if (r.ok && !(c !== null && c.refused)) {
                return this.tracked(
                    r,
                    timestampMs,
                    NO_KEYPOINTS,
                    start,
                    steps,
                    {
                        detectionUse: detection ? "ignored" : "none",
                        detectionLatencyMs: null,
                        ...this.secondTryKey(secondTry),
                    },
                    c === null ? null : c.reading,
                );
            }
            if (r.ok && secondTry !== null) secondTry = { kept: false, loss: "conditioning" };
            // The lock goes, and this same frame gets whatever detection
            // there is below: a target moved out of the step's reach is
            // often still in view.
            if (r.ok) this.lock = null;
            trackLoss = r.ok ? "conditioning" : r.loss;
            trackLossConditioning = r.ok && c !== null ? c.reading : null;
        }
        if (detection) {
            return this.consume(
                detection,
                frame,
                timestampMs,
                start,
                trackLoss,
                trackLossConditioning,
                tracking,
                steps,
                this.secondTryKey(secondTry),
            );
        }
        if (this.externalDetection) {
            return {
                ok: false,
                state: "LOST",
                quality: 0,
                reason: "no-detection",
                timestampMs,
                numMatches: 0,
                numInliers: 0,
                H: null,
                pose: null,
                conditioning: null,
                sceneKeypoints: NO_KEYPOINTS,
                trackLoss,
                trackLossConditioning,
                tracking,
                ...this.secondTryKey(secondTry),
                timings: this.timings(start, 0, steps),
                needsDetection: true,
                detectionUse: "none",
                detectionLatencyMs: null,
            };
        }
        const detectStart = clock === null ? 0 : clock();
        const detected = this.detect(frame, timestampMs);
        const detectMs = clock === null ? 0 : clock() - detectStart;
        // A detection starts a lock with no velocity: `previous = null`, so
        // the next frame is predicted where this one was found.
        if (detected.ok && this.track !== null) {
            this.lock = { previous: null, current: detected.H };
        }
        const fields: TrackingFields = {
            trackLoss,
            trackLossConditioning,
            tracking,
            ...this.secondTryKey(secondTry),
            timings: this.timings(start, detectMs, steps),
            needsDetection: false,
            detectionUse: "internal",
            detectionLatencyMs: null,
        };
        return detected.ok ? { ...detected, ...fields } : { ...detected, ...fields };
    }

    /**
     * A detection of an earlier frame enters the state machine here, on a
     * frame that has no lock.
     *
     * When the tracker tracks, the detection's homography starts a lock with
     * no velocity and a tracking step runs on this frame at once — that step
     * is what carries a pose from the detected frame to this one, and what
     * checks it. A detection-only tracker returns it as `"DETECT"`, as M2
     * does its own; a failed detection is `"LOST"` with its reason. `first*`
     * describe what this frame's lock already ran and lost, for a result with
     * no confirming step to report: `firstSteps` the times of its step, and of
     * its second try when there was one. `second` is that try's key, on every
     * result with the option on.
     */
    private consume(
        d: Detection,
        frame: GrayImage,
        timestampMs: number,
        start: number,
        firstLoss: TrackLoss | null,
        firstLossConditioning: ConditioningReading | null,
        firstStats: TrackStats | null,
        firstSteps: readonly (TrackStepTimings | null)[],
        second: Pick<TrackingFields, "secondTry">,
    ): TrackResult {
        const use = {
            detectionUse: "consumed",
            detectionLatencyMs: timestampMs - d.timestampMs,
            ...second,
        } as const;
        if (d.ok && this.track !== null) {
            this.lock = { previous: null, current: d.H };
            const r = this.step(frame, this.lock);
            const steps = [...firstSteps, r.timings];
            const c = r.ok ? this.condition(r.H) : null;
            if (r.ok && !(c !== null && c.refused)) {
                return this.tracked(
                    r,
                    timestampMs,
                    d.sceneKeypoints,
                    start,
                    steps,
                    use,
                    c === null ? null : c.reading,
                );
            }
            if (r.ok) this.lock = null;
            return {
                ok: false,
                state: "LOST",
                quality: 0,
                reason: "unconfirmed",
                timestampMs,
                numMatches: d.numMatches,
                numInliers: d.numInliers,
                H: null,
                pose: null,
                conditioning: null,
                sceneKeypoints: d.sceneKeypoints,
                trackLoss: r.ok ? "conditioning" : r.loss,
                trackLossConditioning: r.ok && c !== null ? c.reading : null,
                tracking: r.stats,
                timings: this.timings(start, 0, steps),
                needsDetection: this.externalDetection,
                ...use,
            };
        }
        // `detected` stamps the detection's own timestamp, as M2's internal
        // path does for the frame it detected; here that is an earlier
        // frame, and every result echoes the timestamp `process` was given —
        // the detection's age is `detectionLatencyMs`.
        const detected = this.detected(d);
        const fields: TrackingFields & { timestampMs: number } = {
            timestampMs,
            trackLoss: firstLoss,
            trackLossConditioning: firstLossConditioning,
            tracking: firstStats,
            timings: this.timings(start, 0, firstSteps),
            needsDetection: this.externalDetection,
            ...use,
        };
        return detected.ok ? { ...detected, ...fields } : { ...detected, ...fields };
    }

    /** The result's `secondTry` key; no key with the option off. */
    private secondTryKey(reading: SecondTryReading | null): Pick<TrackingFields, "secondTry"> {
        return this.triesAgain ? { secondTry: reading } : {};
    }

    /**
     * One tracking step from `lock`, the tracker's own or, for a second try,
     * its last pose alone. It leaves the tracker's lock advanced when the step
     * holds and dropped when it fails. Called only with a trackable target.
     */
    private step(frame: GrayImage, lock: NonNullable<NftTracker["lock"]>): TrackFrameResult {
        const r = trackFrame(
            frame,
            this.track!,
            lock.previous,
            lock.current,
            this.trackOptions,
            this.clock,
        );
        this.lock = r.ok ? { previous: lock.current, current: r.H } : null;
        return r;
    }

    /** A `"TRACK"` result from a step that held. */
    private tracked(
        r: Extract<TrackFrameResult, { ok: true }>,
        timestampMs: number,
        sceneKeypoints: readonly Keypoint[],
        start: number,
        steps: readonly (TrackStepTimings | null)[],
        use: Pick<TrackingFields, "detectionUse" | "detectionLatencyMs" | "secondTry">,
        reading: ConditioningReading | null,
    ): TrackResult {
        // The correspondences the fit weighed above 0, in the fit's order.
        const n = r.stats.inliers;
        const src = new Float64Array(2 * n);
        const dst = new Float64Array(2 * n);
        for (let i = 0, k = 0; i < r.weights.length; i++) {
            if (!(r.weights[i] > 0)) continue;
            src[2 * k] = r.correspondences.src[2 * i];
            src[2 * k + 1] = r.correspondences.src[2 * i + 1];
            dst[2 * k] = r.correspondences.dst[2 * i];
            dst[2 * k + 1] = r.correspondences.dst[2 * i + 1];
            k++;
        }
        const selection = this.selected(r.H, src, dst, POSE_AMBIGUITY_SIGMA_TRACK_PX);
        return {
            ok: true,
            state: "TRACK",
            quality: r.quality,
            timestampMs,
            numMatches: r.stats.observed,
            numInliers: r.stats.inliers,
            H: r.H,
            ...this.guarded(r.H, selection),
            poseSelection: selection,
            conditioning: reading,
            sceneKeypoints,
            trackLoss: null,
            trackLossConditioning: null,
            tracking: r.stats,
            timings: this.timings(start, 0, steps),
            needsDetection: false,
            ...use,
        };
    }

    /**
     * The detection pipeline, M1's `process` unchanged: detect, describe,
     * match per level, filter, estimate, decompose.
     */
    private detect(frame: GrayImage, timestampMs: number): Detected {
        const rng = this.rngFor === null ? undefined : this.rngFor({ timestampMs });
        if (rng !== undefined && typeof rng !== "function") {
            throw new RangeError(
                `NftTracker: rngFor returned ${String(rng)}, not a function or undefined`,
            );
        }
        return this.detected(detectTarget(this.cv, this.setup, frame, timestampMs, rng));
    }

    /** M1's result for a detection: its `state`, `quality` and `pose` added. */
    private detected(d: Detection): Detected {
        if (!d.ok) {
            return {
                ok: false,
                state: "LOST",
                quality: 0,
                reason: d.reason,
                timestampMs: d.timestampMs,
                numMatches: d.numMatches,
                numInliers: d.numInliers,
                H: null,
                pose: null,
                conditioning: null,
                sceneKeypoints: d.sceneKeypoints,
            };
        }
        // The conditioning signal reads the detection's fit before its pose.
        const cond = this.condition(d.H);
        if (cond !== null && cond.refused) {
            return {
                ok: false,
                state: "LOST",
                quality: 0,
                reason: "conditioning",
                timestampMs: d.timestampMs,
                numMatches: d.numMatches,
                numInliers: d.numInliers,
                H: null,
                pose: null,
                conditioning: cond.reading,
                sceneKeypoints: d.sceneKeypoints,
            };
        }
        // A handed-in detection is trusted as `detectTarget` produced it, its
        // inlier correspondences included (the type carries that contract).
        const c = d.correspondences;
        const selection = this.selected(d.H, c.src, c.dst, this.setup.ransacThreshold);
        return {
            ok: true,
            state: "DETECT",
            // numMatches >= 4 on an ok detection, so the division is safe.
            quality: d.numInliers / d.numMatches,
            timestampMs: d.timestampMs,
            numMatches: d.numMatches,
            numInliers: d.numInliers,
            H: d.H,
            ...this.guarded(d.H, selection),
            poseSelection: selection,
            conditioning: cond === null ? null : cond.reading,
            sceneKeypoints: d.sceneKeypoints,
        };
    }

    /** The frame's timings, the tracking steps it ran summed: none to three (see {@link TrackTimings.trackMs}). */
    private timings(
        start: number,
        detectMs: number,
        steps: readonly (TrackStepTimings | null)[],
    ): TrackTimings | null {
        if (this.clock === null) return null;
        const t = {
            totalMs: this.clock() - start,
            detectMs,
            trackMs: 0,
            pyramidMs: 0,
            alignMs: 0,
            fitMs: 0,
        };
        for (const s of steps) {
            if (s === null) continue;
            t.trackMs += s.trackMs;
            t.pyramidMs += s.pyramidMs;
            t.alignMs += s.alignMs;
            t.fitMs += s.fitMs;
        }
        return t;
    }
}

/**
 * The tracking state's options, defaulted and checked. A value out of its
 * domain is a contract violation, reported at construction with the option's
 * name, rather than a tracker that silently fails every tracking step.
 */
function resolveTrackingOptions(options: NftTrackerOptions | undefined): {
    readonly detectionOnly: boolean;
    readonly externalDetection: boolean;
    readonly clock: (() => number) | null;
    readonly rngFor: NonNullable<NftTrackerOptions["rngFor"]> | null;
    readonly track: TrackFrameOptions;
    readonly conditioning: ConditioningOptions;
    readonly poseFilter: PoseFilterLayers | null;
    readonly poseGuardThresholdDeg: number | null;
    readonly triesAgain: boolean;
} {
    const o = options ?? {};
    // A cutoff is a finite number > 0, Hz; a beta a finite number >= 0. NaN,
    // an infinity and a non-number are refused: an infinite cutoff makes
    // One Euro's α = ∞ / ∞, which no layer may reach through the option.
    const cutoff = (name: string, v: unknown): number => {
        if (!(typeof v === "number" && v > 0 && Number.isFinite(v))) {
            throw new RangeError(
                `NftTracker: poseFilter.${name} must be a finite number > 0 (Hz), got ${String(v)}`,
            );
        }
        return v;
    };
    const beta = (name: string, v: unknown): number => {
        if (!(typeof v === "number" && v >= 0 && Number.isFinite(v))) {
            throw new RangeError(
                `NftTracker: poseFilter.${name} must be a finite number >= 0, got ${String(v)}`,
            );
        }
        return v;
    };
    // A key the pose filter does not read is refused by name, inside
    // `poseFilter` and its `rotation` and `translation` (the maintainer's
    // ruling of 2026-10-30 on #199): a misspelt parameter would otherwise run
    // at its default without a word. There, in `poseGuard` and in
    // `secondTry`; the other options keep ignoring keys they do not read.
    const knownKeys = (path: string, v: object, keys: readonly string[]): void => {
        for (const k of Object.keys(v)) {
            if (keys.includes(k)) continue;
            const near = keys.find((x) => x.toLowerCase() === k.toLowerCase());
            throw new RangeError(
                `NftTracker: ${path}.${k} is not a known key; ${near === undefined ? `the keys are ${keys.join(", ")}` : `did you mean ${near}?`}`,
            );
        }
    };
    // An omitted layer takes both defaults. `null` is refused, not read as
    // omitted: on the filter module it means a layer that passes through,
    // which only the module may set (ruling C, the Stage 3 registration).
    const layer = (
        name: string,
        v: unknown,
        minCutOff: number,
        b: number,
    ): { readonly minCutOff: number; readonly beta: number } => {
        if (v === undefined) return { minCutOff, beta: b };
        if (typeof v !== "object" || v === null) {
            throw new RangeError(
                `NftTracker: poseFilter.${name} must be an object with minCutOff and beta, got ${String(v)}`,
            );
        }
        knownKeys(`poseFilter.${name}`, v, ["minCutOff", "beta"]);
        const l = v as { minCutOff?: unknown; beta?: unknown };
        return {
            minCutOff: cutoff(
                `${name}.minCutOff`,
                l.minCutOff === undefined ? minCutOff : l.minCutOff,
            ),
            beta: beta(`${name}.beta`, l.beta === undefined ? b : l.beta),
        };
    };
    const poseFilterLayers = (v: unknown): PoseFilterLayers | null => {
        const p =
            typeof v === "object" && v !== null
                ? (v as {
                      mode?: unknown;
                      rotation?: unknown;
                      translation?: unknown;
                      dCutOff?: unknown;
                  })
                : {};
        knownKeys("poseFilter", p, ["mode", "rotation", "translation", "dCutOff"]);
        if (p.mode === "off") {
            // A parameter given with the filter off would be dropped
            // silently, and a caller who gave one meant to filter.
            if (
                p.rotation !== undefined ||
                p.translation !== undefined ||
                p.dCutOff !== undefined
            ) {
                throw new RangeError(
                    'NftTracker: poseFilter.rotation, translation and dCutOff are only read in mode "one-euro", got one with mode "off"',
                );
            }
            return null;
        }
        if (p.mode === "one-euro") {
            return {
                rotation: layer(
                    "rotation",
                    p.rotation,
                    DEFAULT_POSE_FILTER_ROTATION_MIN_CUTOFF,
                    DEFAULT_POSE_FILTER_ROTATION_BETA,
                ),
                translation: layer(
                    "translation",
                    p.translation,
                    DEFAULT_POSE_FILTER_TRANSLATION_MIN_CUTOFF,
                    DEFAULT_POSE_FILTER_TRANSLATION_BETA,
                ),
                dCutOff: cutoff(
                    "dCutOff",
                    p.dCutOff === undefined ? DEFAULT_POSE_FILTER_D_CUTOFF : p.dCutOff,
                ),
            };
        }
        throw new RangeError(
            `NftTracker: poseFilter.mode must be "off" or "one-euro", got ${String(p.mode)}`,
        );
    };
    // The guard's threshold, refused as `poseFilter` refuses a parameter (the
    // ruling of 2026-10-30 on #199, which the registration applies here): a
    // key it does not read, an unknown mode, and a threshold with the guard
    // off, which would be dropped silently from a caller who meant to guard.
    const poseGuardThreshold = (v: unknown): number | null => {
        const p =
            typeof v === "object" && v !== null
                ? (v as { mode?: unknown; thresholdDeg?: unknown })
                : {};
        knownKeys("poseGuard", p, ["mode", "thresholdDeg"]);
        if (p.mode === "off") {
            if (p.thresholdDeg !== undefined) {
                throw new RangeError(
                    'NftTracker: poseGuard.thresholdDeg is only read in mode "closed-form-below", got one with mode "off"',
                );
            }
            return null;
        }
        if (p.mode === "closed-form-below") {
            const t =
                p.thresholdDeg === undefined ? DEFAULT_POSE_GUARD_THRESHOLD_DEG : p.thresholdDeg;
            if (!(typeof t === "number" && t >= 0 && t <= 180)) {
                throw new RangeError(
                    `NftTracker: poseGuard.thresholdDeg must be a finite number in [0, 180], got ${String(t)}`,
                );
            }
            return t;
        }
        throw new RangeError(
            `NftTracker: poseGuard.mode must be "off" or "closed-form-below", got ${String(p.mode)}`,
        );
    };
    // The second try's mode, its only key, refused as `poseGuard`'s is.
    const secondTryOn = (v: unknown): boolean => {
        const p = typeof v === "object" && v !== null ? (v as { mode?: unknown }) : {};
        knownKeys("secondTry", p, ["mode"]);
        if (p.mode === "off") return false;
        if (p.mode === "last-pose") return true;
        throw new RangeError(
            `NftTracker: secondTry.mode must be "off" or "last-pose", got ${String(p.mode)}`,
        );
    };
    // A threshold is a number >= 0; +Infinity leaves that quantity unbounded.
    // NaN, a negative number, -Infinity and a non-number are refused.
    const threshold = (name: string, v: unknown): number => {
        if (!(typeof v === "number" && v >= 0)) {
            throw new RangeError(
                `NftTracker: conditioning.${name} must be a number >= 0 (+Infinity for no bound) in the refusing state, got ${String(v)}`,
            );
        }
        return v;
    };
    const conditioningOptions = (v: unknown): ConditioningOptions => {
        const t =
            typeof v === "object" && v !== null
                ? (v as { mode?: unknown; maxDScale?: unknown; maxDOrth?: unknown })
                : {};
        const mode = t.mode;
        if (mode === "off" || mode === "report") {
            // A threshold given outside the refusing state would be dropped
            // silently, and a caller who gave one meant to refuse.
            if (t.maxDScale !== undefined || t.maxDOrth !== undefined) {
                throw new RangeError(
                    `NftTracker: conditioning.maxDScale and maxDOrth are only read in the refusing state, got them with mode "${mode}"`,
                );
            }
            return { mode };
        }
        if (mode === "refuse") {
            return {
                mode,
                maxDScale: threshold("maxDScale", t.maxDScale),
                maxDOrth: threshold("maxDOrth", t.maxDOrth),
            };
        }
        throw new RangeError(
            `NftTracker: conditioning.mode must be "off", "report" or "refuse", got ${String(mode)}`,
        );
    };
    const integer = (name: string, v: number, lo: number, hi = Infinity): number => {
        if (!(Number.isInteger(v) && v >= lo && v <= hi)) {
            throw new RangeError(
                `NftTracker: ${name} must be an integer in [${lo}, ${hi}], got ${v}`,
            );
        }
        return v;
    };
    const positive = (name: string, v: number): number => {
        if (!(v > 0 && Number.isFinite(v))) {
            throw new RangeError(`NftTracker: ${name} must be finite and > 0, got ${v}`);
        }
        return v;
    };
    const fraction = (name: string, v: number): number => {
        if (!(v >= 0 && v < 1)) {
            throw new RangeError(`NftTracker: ${name} must be in [0, 1), got ${v}`);
        }
        return v;
    };
    const flag = (name: string, v: unknown): boolean => {
        if (typeof v !== "boolean") {
            throw new RangeError(`NftTracker: ${name} must be a boolean, got ${String(v)}`);
        }
        return v;
    };
    if (o.clock !== undefined && typeof o.clock !== "function") {
        throw new RangeError(`NftTracker: clock must be a function, got ${String(o.clock)}`);
    }
    if (o.rngFor !== undefined && typeof o.rngFor !== "function") {
        throw new RangeError(`NftTracker: rngFor must be a function, got ${String(o.rngFor)}`);
    }
    return {
        detectionOnly: flag("detectionOnly", o.detectionOnly ?? false),
        externalDetection: flag("externalDetection", o.externalDetection ?? false),
        clock: o.clock ?? null,
        rngFor: o.rngFor ?? null,
        conditioning: conditioningOptions(o.conditioning ?? DEFAULT_CONDITIONING),
        poseFilter: poseFilterLayers(o.poseFilter ?? DEFAULT_POSE_FILTER),
        poseGuardThresholdDeg: poseGuardThreshold(o.poseGuard ?? DEFAULT_POSE_GUARD),
        triesAgain: secondTryOn(o.secondTry ?? DEFAULT_SECOND_TRY),
        track: {
            maxFrameLevels: integer(
                "maxFrameLevels",
                o.maxFrameLevels ?? DEFAULT_MAX_FRAME_LEVELS,
                1,
                256,
            ),
            align: {
                maxIterations: integer(
                    "alignMaxIterations",
                    o.alignMaxIterations ?? DEFAULT_ALIGN_MAX_ITERATIONS,
                    1,
                ),
                epsilon: positive("alignEpsilon", o.alignEpsilon ?? DEFAULT_ALIGN_EPSILON),
                photometric: flag("photometric", o.photometric ?? DEFAULT_PHOTOMETRIC),
            },
            fit: {
                maxIterations: integer(
                    "fitMaxIterations",
                    o.fitMaxIterations ?? DEFAULT_FIT_MAX_ITERATIONS,
                    1,
                ),
                tukeyC: positive("tukeyC", o.tukeyC ?? DEFAULT_TUKEY_C),
                epsilon: positive("fitEpsilon", o.fitEpsilon ?? DEFAULT_FIT_EPSILON),
            },
            minTrackedPatches: integer(
                "minTrackedPatches",
                o.minTrackedPatches ?? DEFAULT_MIN_TRACKED_PATCHES,
                4,
            ),
            maxOutlierShare: fraction(
                "maxOutlierShare",
                o.maxOutlierShare ?? DEFAULT_MAX_OUTLIER_SHARE,
            ),
            maxFitRms: positive("maxFitRms", o.maxFitRms ?? DEFAULT_MAX_FIT_RMS),
            minPatchZncc: fraction("minPatchZncc", o.minPatchZncc ?? DEFAULT_MIN_PATCH_ZNCC),
        },
    };
}
