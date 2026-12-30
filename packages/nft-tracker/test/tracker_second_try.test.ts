/*
 *  tracker_second_try.test.ts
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

// The second try's tracker option (#320, M18): what it does to a frame's
// result, checked against `trackFrame` itself, called here on the same frame
// with the poses the lock should hold. The lock is private, so each case is
// read through the next frame's result. A step is counted by the injected
// clock's reads and not by the option's own field, which the code under test
// writes. The measurement behind the option is on recorded clips
// (docs/benchmarks/2026-12-25-319-m18-second-try.md); no clip is read here.

import { describe, it, expect, beforeAll } from "vitest";
import type { CvBackend, GrayImage, Mat3 } from "@webarkit/cv-backend-spec";
import { createJsfeatNextBackend, intrinsics } from "@webarkit/cv-backend-jsfeatnext";
import * as index from "../src/index.js";
import {
    DEFAULT_ALIGN_EPSILON,
    DEFAULT_ALIGN_MAX_ITERATIONS,
    DEFAULT_FIT_EPSILON,
    DEFAULT_FIT_MAX_ITERATIONS,
    DEFAULT_MAX_FIT_RMS,
    DEFAULT_MAX_FRAME_LEVELS,
    DEFAULT_MAX_OUTLIER_SHARE,
    DEFAULT_MIN_PATCH_ZNCC,
    DEFAULT_MIN_TRACKED_PATCHES,
    DEFAULT_PHOTOMETRIC,
    DEFAULT_SECOND_TRY,
    DEFAULT_TUKEY_C,
    NftTracker,
} from "../src/tracker.js";
import type { NftTrackerOptions, TrackResult } from "../src/tracker.js";
import { detectTarget, prepareDetection } from "../src/detection.js";
import type { Detection } from "../src/detection.js";
import type { TargetDb } from "../src/target/types.js";
import { trackFrame, trackTarget } from "../src/tracking/track_frame.js";
import type { TrackFrameOptions, TrackTarget } from "../src/tracking/track_frame.js";
import { seededSource, withSeededRng } from "../ground-truth/fixtures/seeded_rng.js";
import {
    CAMERA,
    centreRms,
    frameAt,
    leaveAndReturn,
    run,
    SEED,
    shippedTarget,
    velocityStep,
    wander,
} from "../ground-truth/tracker_sequences.js";
import type { Pose } from "../ground-truth/tracker_sequences.js";

let cv: CvBackend;
let K: Mat3;
let target: TargetDb;
let track: TrackTarget;

const ON = { secondTry: { mode: "last-pose" } } as const;
/** The tracker without the second try. The default is `ON`, so an arm without it names it. */
const OFF = { secondTry: { mode: "off" } } as const;

/** The step's options at the package's defaults, written out: what the second try must run with too. */
const STEP: TrackFrameOptions = {
    maxFrameLevels: DEFAULT_MAX_FRAME_LEVELS,
    align: {
        maxIterations: DEFAULT_ALIGN_MAX_ITERATIONS,
        epsilon: DEFAULT_ALIGN_EPSILON,
        photometric: DEFAULT_PHOTOMETRIC,
    },
    fit: {
        maxIterations: DEFAULT_FIT_MAX_ITERATIONS,
        tukeyC: DEFAULT_TUKEY_C,
        epsilon: DEFAULT_FIT_EPSILON,
    },
    minTrackedPatches: DEFAULT_MIN_TRACKED_PATCHES,
    maxOutlierShare: DEFAULT_MAX_OUTLIER_SHARE,
    maxFitRms: DEFAULT_MAX_FIT_RMS,
    minPatchZncc: DEFAULT_MIN_PATCH_ZNCC,
};

/** A path along x by its steps, px: frame `i` is `steps[i - 1]` from frame `i - 1`. */
const sliding =
    (...steps: number[]) =>
    (i: number): Pose => ({
        scale: 0.45,
        angle: 0,
        shift: [steps.slice(0, i).reduce((x, v) => x + v, 0), 0],
    });

/**
 * A target that gathers speed and then brakes. On frame 6 it moves 3 px where
 * the last two poses predict 9: the prediction is 6 px off, past the 4 px a
 * step recovers, and the last pose 3 px. On frame 7 it moves 6: with the
 * velocity of frames 5 to 6 the prediction is 3 px off, and without one 6.
 */
const braking = sliding(0, 0, 3, 6, 9, 3, 6, 6);
const BRAKES_AT = 6;
const BRAKING_FRAMES = 9;

/** The braking path, seen tilted on the frame the second try saves. */
const tilted = (i: number): Pose => ({
    ...braking(i),
    perspective: i === BRAKES_AT ? [0.0002, -0.0002] : [0, 0],
});

/** At rest, then 5 px a frame: past what a step recovers from the last pose, and so from a lock's first. */
const starting = velocityStep(5);
const STARTS_AT = 5;
const STARTING_FRAMES = 15;

const timeOf = (i: number) => i * 33;

/** Frame `i` of a path, rendered once: the arms of a comparison read the same buffers. */
const rendered = new Map<(i: number) => Pose, ReturnType<typeof frameAt>[]>();
function framesOf(path: (i: number) => Pose, n: number) {
    const known = rendered.get(path) ?? [];
    for (let i = known.length; i < n; i++) known.push(frameAt(path(i), i));
    rendered.set(path, known);
    return known.slice(0, n);
}

interface Played {
    readonly results: TrackResult[];
    readonly frames: GrayImage[];
    readonly truths: Mat3[];
}

/** A path through one tracker under one seeded RANSAC; `clock` a clock that ticks once per read. */
function play(
    path: (i: number) => Pose,
    n: number,
    options: NftTrackerOptions = {},
    detections: (i: number) => Detection | null = () => null,
): Played {
    const seeded = seededSource(cv);
    const tracker = new NftTracker(cv, target, K, { ...options, rngFor: seeded.rngFor });
    const known = framesOf(path, n);
    const frames = known.map((r) => r.frame);
    const { value: results } = seeded.run(SEED, () =>
        frames.map((f, i) => tracker.process(f, timeOf(i), detections(i))),
    );
    return { results, frames, truths: known.map((r) => r.H) };
}

/** A clock that ticks once per read, so that a time is a count of reads: exact, and more for more steps. */
function ticking(): () => number {
    let ticks = 0;
    return () => ++ticks;
}

/** One step on `frame` from the poses a lock would hold: `trackFrame`, on the tracker's own arguments. */
const stepFrom = (frame: GrayImage, previous: Mat3 | null, current: Mat3) =>
    trackFrame(frame, track, previous, current, STEP, ticking());

const states = (rs: readonly TrackResult[]) => rs.map((r) => r.state[0]).join("");

function poseOf(r: TrackResult): Mat3 {
    if (!r.ok) throw new Error(`no pose: ${r.reason}`);
    return r.H;
}

/** A result without the option's key: what the tracker with the option off may be held to. */
function withoutKey(r: TrackResult): Omit<TrackResult, "secondTry"> {
    const { secondTry: _s, ...rest } = r;
    return rest;
}

/** The first path at which two values differ, every leaf by `Object.is`; `null` when none does. */
function firstDifference(a: unknown, b: unknown, path = "$"): string | null {
    if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
        if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b)) return path;
        const x = a as unknown as ArrayLike<number>;
        const y = b as unknown as ArrayLike<number>;
        if (x.length !== y.length) return `${path}.length`;
        for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return `${path}[${i}]`;
        return null;
    }
    if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
        return Object.is(a, b) ? null : path;
    }
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.join("|") !== kb.join("|")) return `${path}{${ka.join(",")} / ${kb.join(",")}}`;
    for (const k of ka) {
        const d = firstDifference(
            (a as Record<string, unknown>)[k],
            (b as Record<string, unknown>)[k],
            `${path}.${k}`,
        );
        if (d !== null) return d;
    }
    return null;
}

/** A detection of a path's frame `i`, computed outside the tracker, as a worker's would be. */
function detectionOf(path: (i: number) => Pose, i: number): Detection {
    const { frame } = framesOf(path, i + 1)[i];
    return withSeededRng(cv, SEED, (rng) =>
        detectTarget(cv, prepareDetection(cv, target), frame, timeOf(i), rng),
    ).value;
}

beforeAll(async () => {
    cv = await createJsfeatNextBackend();
    K = intrinsics(CAMERA.width, CAMERA.height);
    target = shippedTarget();
    track = trackTarget(target.patches!, target.pyramid.scaleStep);
}, 120_000);

describe("the secondTry option: its default", () => {
    it("is the last pose, frozen, and exported from the package's index", () => {
        expect(DEFAULT_SECOND_TRY).toEqual({ mode: "last-pose" });
        expect(Object.isFrozen(DEFAULT_SECOND_TRY)).toBe(true);
        expect(index.DEFAULT_SECOND_TRY).toBe(DEFAULT_SECOND_TRY);
    });
});

/** Four sequences: a second try kept (braking), refused (starting, leaveAndReturn), and never run (wander). */
const SEQUENCES: [string, (i: number) => Pose, number][] = [
    ["leaveAndReturn", leaveAndReturn, 106],
    ["wander", wander, 40],
    ["starting", starting, STARTING_FRAMES],
    ["braking", braking, BRAKING_FRAMES],
];

describe("the secondTry option absent (#321)", () => {
    it.each(SEQUENCES)(
        "gives what last-pose gives, recursively, Object.is on each leaf, times included: %s",
        (name, path, n) => {
            const absent = play(path, n, { clock: ticking() }).results;
            const on = play(path, n, { clock: ticking(), ...ON }).results;
            expect(absent.length).toBe(n);
            absent.forEach((r, k) => {
                expect("secondTry" in r, `${name}[${k}]`).toBe(true);
                expect(firstDifference(r, on[k], `${name}[${k}]`)).toBeNull();
            });
        },
        120_000,
    );

    it("keeps a second try on the braking path's frame, and refuses one on the starting path's", () => {
        const kept = play(braking, BRAKING_FRAMES).results;
        expect(states(kept)).toBe("DTTTTTTTT");
        expect(kept[BRAKES_AT].secondTry).toEqual({ kept: true, loss: null });
        const refused = play(starting, STARTING_FRAMES).results;
        expect(states(refused)).toBe("DTTTTDDDDDDDDDD");
        expect(refused[STARTS_AT].secondTry?.kept).toBe(false);
    }, 60_000);

    it("runs it in external mode too, on the same frames", () => {
        for (const [path, n, at, kept] of [
            [braking, BRAKING_FRAMES, BRAKES_AT, true],
            [starting, STARTS_AT + 2, STARTS_AT, false],
        ] as [(i: number) => Pose, number, number, boolean][]) {
            const d0 = detectionOf(path, 0);
            const run = (o: NftTrackerOptions) =>
                play(path, n, { ...o, externalDetection: true, clock: ticking() }, (i) =>
                    i === 0 ? d0 : null,
                ).results;
            const absent = run({});
            const on = run(ON);
            expect(absent[at].secondTry?.kept).toBe(kept);
            absent.forEach((r, k) => expect(firstDifference(r, on[k], `[${k}]`)).toBeNull());
        }
    }, 60_000);

    // A tracker that holds no lock was asked for no second try, and must not be refused for a
    // default: it works as with the option off, and says `null` on every frame.
    it.each([
        ["detectionOnly", { detectionOnly: true }, () => target],
        ["a target with no patches", {}, () => ({ ...target, patches: undefined })],
    ] as [string, NftTrackerOptions, () => TargetDb][])(
        "changes nothing on a tracker that only detects but the key, null: %s",
        (_, o, db) => {
            const run = (secondTry: NftTrackerOptions) => {
                const seeded = seededSource(cv);
                const tracker = new NftTracker(cv, db(), K, {
                    ...o,
                    ...secondTry,
                    clock: ticking(),
                    rngFor: seeded.rngFor,
                });
                expect(tracker.detectionOnly).toBe(true);
                const frames = framesOf(braking, 3).map((r) => r.frame);
                return seeded.run(SEED, () => frames.map((f, i) => tracker.process(f, timeOf(i))))
                    .value;
            };
            const absent = run({});
            const off = run(OFF);
            expect(states(absent)).toBe("DDD");
            absent.forEach((r, k) => {
                expect(r.secondTry).toBeNull();
                expect("secondTry" in off[k]).toBe(false);
                expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
            });
        },
    );
});

describe("the secondTry option off (#321)", () => {
    it.each(SEQUENCES)(
        "puts the key on no result: %s",
        (_, path, n) => {
            const off = play(path, n, OFF).results;
            expect(off.length).toBe(n);
            for (const r of off) expect("secondTry" in r).toBe(false);
        },
        120_000,
    );

    it("drops the lock on the frame whose held step is refused, saved or not by a second try", () => {
        for (const [path, n, at] of [
            [braking, BRAKING_FRAMES, BRAKES_AT],
            [starting, STARTING_FRAMES, STARTS_AT],
        ] as [(i: number) => Pose, number, number][]) {
            const off = play(path, n, OFF);
            const first = stepFrom(
                off.frames[at],
                poseOf(off.results[at - 2]),
                poseOf(off.results[at - 1]),
            );
            if (first.ok) throw new Error("the held step of that frame is not refused");
            const r = off.results[at];
            expect(states(off.results.slice(0, at + 1))).toBe("D" + "T".repeat(at - 1) + "D");
            expect(r.trackLoss).toBe(first.loss);
            expect(r.tracking).toEqual(first.stats);
            expect(r.detectionUse).toBe("internal");
        }
        // Must fire: the same comparison against the option on, whose braking
        // frame is another result even without its key.
        const off = play(braking, BRAKING_FRAMES, OFF).results[BRAKES_AT];
        const on = play(braking, BRAKING_FRAMES, ON).results[BRAKES_AT];
        expect(firstDifference(off, withoutKey(on))).not.toBeNull();
    }, 60_000);

    it("in external mode, waits for a detection on that frame: LOST no-detection, no lock left", () => {
        const d0 = detectionOf(braking, 0);
        const off = play(braking, BRAKING_FRAMES, { ...OFF, externalDetection: true }, (i) =>
            i === 0 ? d0 : null,
        ).results;
        expect(states(off)).toBe("TTTTTTLLL");
        const r = off[BRAKES_AT];
        expect(r.ok ? null : r.reason).toBe("no-detection");
        expect(r.trackLoss).not.toBeNull();
        expect(off[BRAKES_AT + 1].tracking).toBeNull();
        for (const f of off) expect("secondTry" in f).toBe(false);
    });
});

describe("the secondTry option on: a refused held step that the second try saves", () => {
    let off: Played;
    let on: Played;
    beforeAll(() => {
        off = play(braking, BRAKING_FRAMES, OFF);
        on = play(braking, BRAKING_FRAMES, ON);
    }, 60_000);

    it("changes nothing before that frame but the key, which is null", () => {
        expect(states(on.results.slice(0, BRAKES_AT))).toBe("DTTTTT");
        on.results.slice(0, BRAKES_AT).forEach((r, k) => {
            expect(r.secondTry).toBeNull();
            expect(firstDifference(withoutKey(r), off.results[k], `[${k}]`)).toBeNull();
        });
    });

    it("gives the frame the second try's result: TRACK from the last pose, no loss, its own stats and pose", () => {
        const h4 = poseOf(on.results[BRAKES_AT - 2]);
        const h5 = poseOf(on.results[BRAKES_AT - 1]);
        const first = stepFrom(on.frames[BRAKES_AT], h4, h5);
        const second = stepFrom(on.frames[BRAKES_AT], null, h5);
        expect(first.ok).toBe(false);
        if (first.ok || !second.ok) throw new Error("the braking frame is not a saved one");
        // Without the option: the first step's loss, and a detection.
        expect(off.results[BRAKES_AT].state).toBe("DETECT");
        expect(off.results[BRAKES_AT].trackLoss).toBe(first.loss);

        const r = on.results[BRAKES_AT];
        expect(r.state).toBe("TRACK");
        expect(r.secondTry).toEqual({ kept: true, loss: null });
        expect(r.trackLoss).toBeNull();
        expect(r.trackLossConditioning).toBeNull();
        expect(r.detectionUse).toBe("none");
        expect(r.sceneKeypoints.length).toBe(0);
        expect(firstDifference(r.H, second.H)).toBeNull();
        expect(r.tracking).toEqual(second.stats);
        expect(r.tracking).not.toEqual(first.stats);
        expect(r.quality).toBe(second.quality);
        expect(centreRms(poseOf(r), on.truths[BRAKES_AT])).toBeLessThan(0.12);
    });

    it("leaves the lock on the old current pose and the new one: the next frame is predicted with that velocity", () => {
        const h5 = poseOf(on.results[BRAKES_AT - 1]);
        const h6 = poseOf(on.results[BRAKES_AT]);
        const next = on.frames[BRAKES_AT + 1];
        const held = stepFrom(next, h5, h6);
        if (!held.ok) throw new Error("the frame after the braking one does not hold");
        const r = on.results[BRAKES_AT + 1];
        expect(r.state).toBe("TRACK");
        expect(firstDifference(r.H, held.H)).toBeNull();
        expect(r.secondTry).toBeNull();
        // The two locks it could have been left with instead refuse that frame.
        const h4 = poseOf(on.results[BRAKES_AT - 2]);
        expect(stepFrom(next, null, h6).ok).toBe(false);
        expect(stepFrom(next, h4, h6).ok).toBe(false);
        expect(states(on.results)).toBe("DTTTTTTTT");
    });

    it("ignores a detection handed in with that frame, as on any frame whose lock holds", () => {
        const d = detectionOf(braking, BRAKES_AT);
        const handed = play(braking, BRAKING_FRAMES, ON, (i) => (i === BRAKES_AT ? d : null));
        const r = handed.results[BRAKES_AT];
        expect(r.detectionUse).toBe("ignored");
        expect(firstDifference({ ...r, detectionUse: "none" }, on.results[BRAKES_AT])).toBeNull();
    });
});

describe("the secondTry option on: a refused held step that the second try does not save", () => {
    it("goes on as with the option off: the first step's loss and stats, a detection, and a lock with no velocity", () => {
        const off = play(starting, STARTING_FRAMES, OFF).results;
        const on = play(starting, STARTING_FRAMES, ON);
        expect(states(on.results)).toBe("DTTTTDDDDDDDDDD");
        on.results.forEach((r, k) => {
            expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
        });
        const h3 = poseOf(on.results[STARTS_AT - 2]);
        const h4 = poseOf(on.results[STARTS_AT - 1]);
        const first = stepFrom(on.frames[STARTS_AT], h3, h4);
        const second = stepFrom(on.frames[STARTS_AT], null, h4);
        if (first.ok || second.ok) throw new Error("the starting frame is not a lost one");
        const r = on.results[STARTS_AT];
        expect(r.secondTry).toEqual({ kept: false, loss: second.loss });
        expect(r.trackLoss).toBe(first.loss);
        expect(r.tracking).toEqual(first.stats);
    }, 60_000);

    // The one refused step of the paths ground truth is pinned on: those runs name the option
    // off (below), so this is what holds their figures to the tracker as it ships.
    it("changes nothing but the key on leaveAndReturn, whose one second try is refused", () => {
        const off = play(leaveAndReturn, 106, OFF).results;
        const on = play(leaveAndReturn, 106, ON).results;
        expect(on.filter((r) => r.secondTry).map((r) => r.secondTry?.kept)).toEqual([false]);
        on.forEach((r, k) => {
            expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
        });
    }, 60_000);

    it("is not what ground truth's `run` measures, unless its options name it", () => {
        const { results } = run(cv, K, target, starting, STARTING_FRAMES);
        for (const r of results) expect("secondTry" in r).toBe(false);
        const on = run(cv, K, target, starting, STARTING_FRAMES, ON).results;
        expect(on[STARTS_AT].secondTry?.kept).toBe(false);
    }, 60_000);

    it("says why the second try was refused, beside the first step's own loss and stats", () => {
        // 15 px predicted and 5 moved: 10 px off, and then 5.
        const path = sliding(0, 0, 3, 6, 9, 12, 15, 5);
        const on = play(path, 9, ON);
        expect(states(on.results.slice(0, 8))).toBe("DTTTTTTT");
        const h6 = poseOf(on.results[6]);
        const h7 = poseOf(on.results[7]);
        const first = stepFrom(on.frames[8], h6, h7);
        const second = stepFrom(on.frames[8], null, h7);
        if (first.ok || second.ok) throw new Error("the frame is not a lost one");
        expect(second.loss).not.toBe(first.loss);
        expect(second.stats).not.toEqual(first.stats);
        expect(on.results[8].trackLoss).toBe(first.loss);
        expect(on.results[8].tracking).toEqual(first.stats);
        expect(on.results[8].secondTry).toEqual({ kept: false, loss: second.loss });
    });

    it("in external mode, waits for a detection: LOST no-detection, the lock dropped, the reading carried", () => {
        const d0 = detectionOf(starting, 0);
        const on = play(starting, STARTS_AT + 2, { ...ON, externalDetection: true }, (i) =>
            i === 0 ? d0 : null,
        ).results;
        expect(states(on)).toBe("TTTTTLL");
        const r = on[STARTS_AT];
        expect(r.ok ? null : r.reason).toBe("no-detection");
        expect(r.trackLoss).not.toBeNull();
        expect(r.secondTry?.kept).toBe(false);
        // No lock: no step ran on the next frame, and so no second try.
        expect(on[STARTS_AT + 1].tracking).toBeNull();
        expect(on[STARTS_AT + 1].trackLoss).toBeNull();
        expect(on[STARTS_AT + 1].secondTry).toBeNull();
    });

    it("consumes a failed detection handed in with that frame, and still carries the reading", () => {
        const failed: Detection = {
            ok: false,
            reason: "too-few-matches",
            timestampMs: timeOf(STARTS_AT),
            numMatches: 0,
            numInliers: 0,
            sceneKeypoints: [],
        } as Detection;
        const r = play(starting, STARTS_AT + 1, ON, (i) => (i === STARTS_AT ? failed : null))
            .results[STARTS_AT];
        expect(r.ok ? null : r.reason).toBe("too-few-matches");
        expect(r.detectionUse).toBe("consumed");
        expect(r.trackLoss).not.toBeNull();
        expect(r.secondTry?.kept).toBe(false);
    });
});

describe("the secondTry option on: the frames it leaves alone, by the clock's own count", () => {
    /** The two arms on one path, each with its own ticking clock: equal but for the key, times included. */
    function sameWork(path: (i: number) => Pose, n: number, o: NftTrackerOptions = {}) {
        const off = play(path, n, { ...o, ...OFF, clock: ticking() }).results;
        const on = play(path, n, { ...o, ...ON, clock: ticking() }).results;
        return { off, on };
    }

    it("an accepted step: a whole wander is the same work, frame by frame, and says so", () => {
        const { off, on } = sameWork(wander, 40);
        expect(states(on)).toBe("D" + "T".repeat(39));
        on.forEach((r, k) => {
            expect(r.secondTry).toBeNull();
            expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
        });
    }, 60_000);

    it("a lock's first step: refused on ten frames running, and never tried again", () => {
        const { off, on } = sameWork(starting, STARTING_FRAMES);
        for (let k = STARTS_AT + 1; k < STARTING_FRAMES; k++) {
            expect(on[k].trackLoss).not.toBeNull();
            expect(on[k].secondTry).toBeNull();
            expect(on[k].timings!.trackMs).toBe(off[k].timings!.trackMs);
        }
        // Must fire: the held step's frame, which is tried again, reads more.
        expect(on[STARTS_AT].timings!.trackMs).toBeGreaterThan(off[STARTS_AT].timings!.trackMs);
    }, 60_000);

    it("the step that confirms a detection: refused, unconfirmed, and never tried again", () => {
        // A detection of frame 0, handed in on a frame 25 px away.
        const path = sliding(25, 0);
        const d0 = detectionOf(path, 0);
        expect(d0.ok).toBe(true);
        const arm = (o: NftTrackerOptions) =>
            play(path, 3, { ...o, externalDetection: true, clock: ticking() }, (i) =>
                i === 1 ? d0 : null,
            ).results;
        const off = arm(OFF);
        const on = arm(ON);
        const r = on[1];
        expect(r.ok ? null : r.reason).toBe("unconfirmed");
        expect(r.trackLoss).not.toBeNull();
        expect(r.secondTry).toBeNull();
        on.forEach((s, k) => {
            expect(firstDifference(withoutKey(s), off[k], `[${k}]`)).toBeNull();
        });
        expect(on[2].tracking).toBeNull();
    });

    it("a held step that conditioning refuses: accepted by the step, and never tried again", () => {
        // Frame 5 is seen tilted, and its fit reads above every one before it.
        const tilted = (i: number): Pose => ({
            ...sliding(0, 0, 2, 2, 2)(i),
            perspective: i === 5 ? [0.0002, -0.0002] : [0, 0],
        });
        const { off, on } = sameWork(tilted, 7, { conditioning: REFUSING });
        expect(states(on.slice(0, 5))).toBe("DTTTT");
        expect(on[5].trackLoss).toBe("conditioning");
        expect(on[5].secondTry).toBeNull();
        on.forEach((r, k) => {
            expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
        });
    });

    it("a detection-only tracker: no step, and null on every frame", () => {
        const { off, on } = sameWork(wander, 3, { detectionOnly: true });
        on.forEach((r, k) => {
            expect(r.secondTry).toBeNull();
            expect(firstDifference(withoutKey(r), off[k], `[${k}]`)).toBeNull();
        });
    });
});

/** The test's own threshold, between the readings of the untilted frames here and the tilted one's. Not a proposal. */
const REFUSING = { mode: "refuse", maxDScale: Infinity, maxDOrth: 5e-3 } as const;

describe("the secondTry option on: the second step's arguments, and its failure", () => {
    it("runs with the options the tracker was built with, not the defaults", () => {
        // On the saved frame, a floor of patches above what the second step's fit keeps: that
        // step is refused by it, and by no default.
        const plain = play(braking, BRAKES_AT + 1, ON).results[BRAKES_AT];
        expect(plain.secondTry).toEqual({ kept: true, loss: null });
        const minTrackedPatches = plain.tracking!.inliers! + 1;
        const on = play(braking, BRAKES_AT + 1, { ...ON, minTrackedPatches });
        const h5 = poseOf(on.results[BRAKES_AT - 1]);
        const second = trackFrame(
            on.frames[BRAKES_AT],
            track,
            null,
            h5,
            { ...STEP, minTrackedPatches },
            ticking(),
        );
        if (second.ok) throw new Error("the floor does not refuse the second step");
        expect(on.results[BRAKES_AT].secondTry).toEqual({ kept: false, loss: second.loss });
    });

    it("leaves no lock when it throws, as a refused step does", () => {
        // The clock fails on the second step's first read: it is the step's only outside call.
        const reads = play(braking, BRAKES_AT + 1, { ...ON, clock: ticking() });
        const h4 = poseOf(reads.results[BRAKES_AT - 2]);
        const h5 = poseOf(reads.results[BRAKES_AT - 1]);
        let first = 0;
        trackFrame(reads.frames[BRAKES_AT], track, h4, h5, STEP, () => ++first);
        let left = Infinity;
        const clock = () => {
            if (left-- === 0) throw new Error("the clock failed");
            return 0;
        };
        const d0 = detectionOf(braking, 0);
        const tracker = new NftTracker(cv, target, K, { ...ON, externalDetection: true, clock });
        reads.frames
            .slice(0, BRAKES_AT)
            .forEach((f, i) => tracker.process(f, timeOf(i), i === 0 ? d0 : null));
        left = 1 + first; // process's own read, then the first step's.
        expect(() => tracker.process(reads.frames[BRAKES_AT], timeOf(BRAKES_AT))).toThrow(
            "the clock failed",
        );
        left = Infinity;
        const next = tracker.process(reads.frames[BRAKES_AT], timeOf(BRAKES_AT + 1));
        expect(next.ok ? null : next.reason).toBe("no-detection");
        expect(next.tracking).toBeNull();
    });
});

// A first or a confirming step that throws has not yet touched the lock it started from, and
// the option changes neither.
describe.each([
    ["off", OFF],
    ["on", ON],
] as [string, NftTrackerOptions][])("a step that throws, with the secondTry option %s", (_, o) => {
    /** An external tracker, and `failing`: a call whose step throws, on its first read of the clock. */
    function failable() {
        let left = Infinity;
        const clock = () => {
            if (left-- === 0) throw new Error("the clock failed");
            return 0;
        };
        const tracker = new NftTracker(cv, target, K, { ...o, externalDetection: true, clock });
        const failing = (call: () => TrackResult) => {
            left = 1; // process's own read comes first.
            expect(call).toThrow("the clock failed");
            left = Infinity;
        };
        return { tracker, failing };
    }

    it("a first step that throws leaves the lock the frame began with", () => {
        const d0 = detectionOf(braking, 0);
        const frames = framesOf(braking, BRAKES_AT).map((r) => r.frame);
        const last = BRAKES_AT - 1;
        const { tracker, failing } = failable();
        const undisturbed = failable().tracker;
        const run = (t: NftTracker, i: number) =>
            t.process(frames[i], timeOf(i), i === 0 ? d0 : null);
        for (let i = 0; i < last; i++) {
            run(tracker, i);
            run(undisturbed, i);
        }
        failing(() => run(tracker, last));
        // The same frame again gives what it gives a tracker whose step never threw: the
        // lock's two poses are both still there.
        const again = run(tracker, last);
        expect(again.state).toBe("TRACK");
        expect(firstDifference(again, run(undisturbed, last))).toBeNull();
    });

    it("a confirming step that throws leaves the detection's pose as the lock", () => {
        const d0 = detectionOf(braking, 0);
        if (!d0.ok) throw new Error("the braking path's first frame does not detect");
        const [f0, f1] = framesOf(braking, 2).map((r) => r.frame);
        const { tracker, failing } = failable();
        failing(() => tracker.process(f0, timeOf(0), d0));
        const next = tracker.process(f1, timeOf(1));
        const step = stepFrom(f1, null, d0.H);
        if (!step.ok) throw new Error("the detection's pose does not track the next frame");
        expect(next.state).toBe("TRACK");
        expect(firstDifference(poseOf(next), step.H)).toBeNull();
        expect(next.tracking).toEqual(step.stats);
    });
});

// The pose filter resets on every result that is not "TRACK", so what the second try saves is
// the filter's state too: with the default on, who turns the filter on gets the two together.
describe("the secondTry option on: with the pose filter", () => {
    it("filters a frame it saves like any tracked one, where a dropped lock resets the filter", () => {
        const filter = { poseFilter: { mode: "one-euro" } } as const;
        const at = (o: NftTrackerOptions) => {
            const r = play(braking, BRAKING_FRAMES, o).results[BRAKES_AT];
            if (!r.ok) throw new Error("no pose on the braking frame");
            return r;
        };
        const plain = at(ON);
        const on = at({ ...ON, ...filter });
        expect(on.secondTry).toEqual({ kept: true, loss: null });
        expect(firstDifference({ ...on, pose: plain.pose }, plain)).toBeNull();
        expect(firstDifference(on.pose, on.poseSelection.pose)).not.toBeNull();
        const off = at({ ...OFF, ...filter });
        expect(off.state).toBe("DETECT");
        expect(firstDifference(off.pose, off.poseSelection.pose)).toBeNull();
    }, 60_000);
});

describe("the secondTry option on: with conditioning", () => {
    it("reads a second try the step accepts like any accepted step, and its refusal drops the lock", () => {
        const plain = play(tilted, BRAKES_AT + 1, ON).results[BRAKES_AT];
        expect(plain.secondTry).toEqual({ kept: true, loss: null });

        const on = play(tilted, BRAKES_AT + 2, { ...ON, conditioning: REFUSING }).results;
        expect(states(on.slice(0, BRAKES_AT))).toBe("DTTTTT");
        const r = on[BRAKES_AT];
        expect(r.state).not.toBe("TRACK");
        expect(r.trackLoss).toBe("conditioning");
        expect(r.trackLossConditioning?.ok).toBe(true);
        if (r.trackLossConditioning?.ok) {
            expect(Math.abs(r.trackLossConditioning.dOrth)).toBeGreaterThan(REFUSING.maxDOrth);
        }
        // The step it describes is the second, whose fit conditioning read.
        expect(r.tracking).toEqual(plain.tracking);
        expect(r.secondTry).toEqual({ kept: false, loss: "conditioning" });
        // The detection of the same frame is refused on the same reading, so
        // no lock is left: no step runs on the next frame.
        expect(r.ok ? null : r.reason).toBe("conditioning");
        expect(on[BRAKES_AT + 1].tracking).toBeNull();
    });

    it("carries the reading of a second try it lets through", () => {
        const r = play(braking, BRAKES_AT + 1, { ...ON, conditioning: { mode: "report" } }).results[
            BRAKES_AT
        ];
        expect(r.secondTry).toEqual({ kept: true, loss: null });
        expect(r.conditioning?.ok).toBe(true);
    });
});

describe("the secondTry option on: the frame's times are the sums of the steps that ran", () => {
    const PARTS = ["trackMs", "pyramidMs", "alignMs", "fitMs"] as const;
    const sum = (steps: { timings: Record<(typeof PARTS)[number], number> | null }[]) =>
        Object.fromEntries(PARTS.map((p) => [p, steps.reduce((s, r) => s + r.timings![p], 0)]));
    const parts = (r: TrackResult) => Object.fromEntries(PARTS.map((p) => [p, r.timings![p]]));

    it("two steps, on a frame the second try saves", () => {
        const on = play(braking, BRAKING_FRAMES, { ...ON, clock: ticking() });
        const h4 = poseOf(on.results[BRAKES_AT - 2]);
        const h5 = poseOf(on.results[BRAKES_AT - 1]);
        const first = stepFrom(on.frames[BRAKES_AT], h4, h5);
        const second = stepFrom(on.frames[BRAKES_AT], null, h5);
        const r = on.results[BRAKES_AT];
        expect(r.secondTry?.kept).toBe(true);
        expect(parts(r)).toEqual(sum([first, second]));
        expect(r.timings!.pyramidMs).toBe(2);
        expect(r.timings!.detectMs).toBe(0);
        expect(r.timings!.trackMs).toBeLessThanOrEqual(r.timings!.totalMs);
    });

    it("two steps, on a frame that loses both: detected again, waiting, or handed a failed detection", () => {
        const failed: Detection = {
            ok: false,
            reason: "too-few-matches",
            timestampMs: timeOf(STARTS_AT),
            numMatches: 0,
            numInliers: 0,
            sceneKeypoints: [],
        } as Detection;
        const d0 = detectionOf(starting, 0);
        for (const [name, o, handed] of [
            ["detected again", {}, () => null],
            ["waiting", { externalDetection: true }, (i: number) => (i === 0 ? d0 : null)],
            ["failed", {}, (i: number) => (i === STARTS_AT ? failed : null)],
        ] as [string, NftTrackerOptions, (i: number) => Detection | null][]) {
            const on = play(starting, STARTS_AT + 1, { ...ON, ...o, clock: ticking() }, handed);
            const h3 = poseOf(on.results[STARTS_AT - 2]);
            const h4 = poseOf(on.results[STARTS_AT - 1]);
            const first = stepFrom(on.frames[STARTS_AT], h3, h4);
            const second = stepFrom(on.frames[STARTS_AT], null, h4);
            const r = on.results[STARTS_AT];
            expect(r.secondTry?.kept, name).toBe(false);
            expect(r.state, name).not.toBe("TRACK");
            expect(parts(r), name).toEqual(sum([first, second]));
        }
    });

    it("two steps, on a frame whose second try conditioning refuses", () => {
        const on = play(tilted, BRAKES_AT + 1, {
            ...ON,
            conditioning: REFUSING,
            clock: ticking(),
        });
        const h4 = poseOf(on.results[BRAKES_AT - 2]);
        const h5 = poseOf(on.results[BRAKES_AT - 1]);
        const first = stepFrom(on.frames[BRAKES_AT], h4, h5);
        const second = stepFrom(on.frames[BRAKES_AT], null, h5);
        const r = on.results[BRAKES_AT];
        expect(r.secondTry).toEqual({ kept: false, loss: "conditioning" });
        expect(parts(r)).toEqual(sum([first, second]));
    });

    it("three steps, on a frame that loses both and then confirms a detection handed in", () => {
        const d = detectionOf(starting, STARTS_AT);
        if (!d.ok) throw new Error("the starting frame does not detect");
        const on = play(starting, STARTS_AT + 1, { ...ON, clock: ticking() }, (i) =>
            i === STARTS_AT ? d : null,
        );
        const h3 = poseOf(on.results[STARTS_AT - 2]);
        const h4 = poseOf(on.results[STARTS_AT - 1]);
        const frame = on.frames[STARTS_AT];
        const first = stepFrom(frame, h3, h4);
        const second = stepFrom(frame, null, h4);
        const confirming = stepFrom(frame, null, d.H);
        const r = on.results[STARTS_AT];
        expect(r.state).toBe("TRACK");
        expect(r.detectionUse).toBe("consumed");
        expect(parts(r)).toEqual(sum([first, second, confirming]));
        expect(r.timings!.pyramidMs).toBe(3);
        // The loss and the stats are the confirming step's, as without the
        // option; the reading is still the held step's second try's.
        expect(r.trackLoss).toBeNull();
        expect(r.tracking).toEqual(confirming.stats);
        expect(r.secondTry).toEqual({ kept: false, loss: second.ok ? null : second.loss });
    });
});

describe("the secondTry option: refusals, each by name", () => {
    const make = (secondTry: unknown) => () =>
        new NftTracker(cv, target, K, { secondTry } as unknown as NftTrackerOptions);

    it("accepts the documented shapes, on a detection-only tracker too", () => {
        expect(make(undefined)).not.toThrow();
        expect(make({ mode: "off" })).not.toThrow();
        expect(make({ mode: "last-pose" })).not.toThrow();
        expect(() => new NftTracker(cv, target, K, { ...ON, detectionOnly: true })).not.toThrow();
    });

    it("refuses an unknown mode, and a value that is not the option's object", () => {
        for (const mode of ["on", "lastPose", "Off", undefined, null, true]) {
            expect(make({ mode })).toThrow(RangeError);
            expect(make({ mode })).toThrow(
                `NftTracker: secondTry.mode must be "off" or "last-pose", got ${String(mode)}`,
            );
        }
        for (const v of ["last-pose", true, 1, {}]) {
            expect(make(v)).toThrow(/secondTry\.mode/);
        }
    });

    it("refuses a key it does not read, by name, in either mode", () => {
        expect(make({ mode: "last-pose", tries: 2 })).toThrow(
            /secondTry\.tries is not a known key; the keys are mode/,
        );
        expect(make({ Mode: "last-pose" })).toThrow(/secondTry\.Mode .*did you mean mode\?/);
        expect(make({ mode: "off", tries: 2 })).toThrow(/secondTry\.tries/);
    });
});
