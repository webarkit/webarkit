/*
 *  second-try-option.test.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */

/**
 * The bench page's `?secondTry=` (#320): what the URL may say, the option the
 * page builds its tracker with, the runs Start refuses it for, the field each
 * frame's record carries, and the arm a comparison of two exports names.
 *
 * Two trackers here are built as `runBenchmark` builds them, one per detection
 * path, on a drawn path of the pinball target whose held step is refused: what
 * the option does to a result is the package's own tests' to check
 * (`packages/nft-tracker/test/tracker_second_try.test.ts`).
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
    createJsfeatNextBackend,
    intrinsics,
} from "../../packages/cv-backend-jsfeatnext/dist/index.js";
import {
    DEFAULT_SECOND_TRY,
    detectTarget,
    NftTracker,
    prepareDetection,
} from "../../packages/nft-tracker/dist/index.js";
import { seededSource } from "../../packages/nft-tracker/ground-truth/fixtures/seeded_rng.ts";
import {
    CAMERA,
    frameAt,
    SEED,
    shippedTarget,
} from "../../packages/nft-tracker/ground-truth/tracker_sequences.ts";
import {
    compareExports,
    exportSecondTry,
    frameRecord,
    METRICS_VERSION,
    parseRunParams,
    SECOND_TRIES,
    secondTryOption,
    sequenceRefusal,
    sequenceSettings,
    startRefusal,
    targetCorners,
} from "../js/bench-metrics.mjs";

const CLI = fileURLToPath(new URL("../../scripts/compare-bench.mjs", import.meta.url));
const ON = { mode: "last-pose" };
const OFF = { mode: "off" };

const parse = (query) => parseRunParams(query, { bundledClips: [] });

describe("?secondTry=", () => {
    it("reads last-pose and off, and is null when absent or empty", () => {
        expect(SECOND_TRIES).toEqual(["last-pose", "off"]);
        expect(Object.isFrozen(SECOND_TRIES)).toBe(true);
        for (const [query, value] of [
            ["", null],
            ["?secondTry=", null],
            ["?secondTry=last-pose", "last-pose"],
            ["?secondTry=off", "off"],
        ]) {
            const p = parse(query);
            expect(p.secondTry, query).toBe(value);
            expect(p.paramErrors, query).toEqual([]);
        }
    });

    it("refuses, rather than drops, a value it cannot read", () => {
        for (const [query, raw] of [
            ["bogus", "bogus"],
            ["Last-Pose", "Last-Pose"],
            ["lastPose", "lastPose"],
            ["on", "on"],
            ["last-pose%2Cn%3A2", "last-pose,n:2"],
            ["%20off", " off"],
        ]) {
            const p = parse(`?secondTry=${query}`);
            expect(p.secondTry, raw).toBeNull();
            expect(p.paramErrors, raw).toEqual([
                `?secondTry=${raw}: expected last-pose or off, with no parameters`,
            ]);
        }
    });
});

describe("secondTryOption", () => {
    it("is the tracker's option, on for last-pose only", () => {
        expect(secondTryOption("last-pose")).toEqual(ON);
        expect(secondTryOption("off")).toEqual(OFF);
        expect(secondTryOption(null)).toEqual(OFF);
    });

    // The page's own default, by the maintainer's choice (#321): its exports stay comparable
    // with the older ones. The tracker's default is on, so the page must say off.
    it("is off without ?secondTry=, where the tracker's own default is on", () => {
        expect(DEFAULT_SECOND_TRY).toEqual(ON);
        for (const query of ["", "?secondTry="]) {
            expect(secondTryOption(parse(query).secondTry), query).toEqual(OFF);
        }
    });

    it("is a fresh frozen object each call", () => {
        const a = secondTryOption("last-pose");
        expect(a).not.toBe(secondTryOption("last-pose"));
        expect(Object.isFrozen(a) && Object.isFrozen(secondTryOption(null))).toBe(true);
    });
});

describe("startRefusal and ?secondTry=", () => {
    const wnft = { db: { patches: { count: 64, patchSize: 16 } }, record: { source: "wnft" } };
    const image = { db: { patches: null }, record: { source: "image" } };
    const start = (o) => startRefusal({ target: image, minTrackedPatches: 8, ...o });

    it("starts a tracking run on either detection path, and any run with it off", () => {
        for (const detection of ["sync", "worker"]) {
            expect(
                start({ mode: "tracking", target: wnft, detection, secondTry: "last-pose" }),
                detection,
            ).toBeNull();
        }
        for (const mode of ["stateless", "detection-only"]) {
            for (const secondTry of [null, "off"]) {
                expect(start({ mode, secondTry }), `${mode} ${secondTry}`).toBeNull();
            }
        }
    });

    it("refuses last-pose where there is no tracker and where no step is held, before reading the target", () => {
        for (const target of [image, null]) {
            expect(start({ mode: "stateless", target, secondTry: "last-pose" })).toBe(
                "?secondTry=last-pose tries NftTracker's refused step again, and the stateless mode has no tracker: choose tracking.",
            );
            expect(start({ mode: "detection-only", target, secondTry: "last-pose" })).toBe(
                "?secondTry=last-pose tries NftTracker's refused step again, and the detection-only mode holds no lock to step from: choose tracking.",
            );
        }
    });
});

/**
 * The target gathers speed, 3 px a frame more each frame, then brakes: on
 * frame 6 the step from the prediction is refused, and the one from the last
 * pose is not.
 */
const braking = (() => {
    const x = [0, 0, 0, 3, 9, 18, 21, 27, 33];
    return (i) => ({ scale: 0.45, angle: 0, shift: [x[i], 0] });
})();
const BRAKES_AT = 6;
const FRAMES = 9;

describe("each frame's record, on both detection paths", () => {
    const K = intrinsics(CAMERA.width, CAMERA.height);
    const runs = {};

    beforeAll(async () => {
        const cv = await createJsfeatNextBackend();
        const target = shippedTarget();
        const points = targetCorners(target.meta.widthPx, target.meta.heightPx);
        const frames = Array.from({ length: FRAMES }, (_, i) => frameAt(braking(i), i).frame);
        const setup = prepareDetection(cv, target);
        /** The page's tracker on `path`, over the frames; a worker's detection of frame 0 is handed to frame 1. */
        const record = (path, secondTry) => {
            const seeded = seededSource(cv);
            const tracker = new NftTracker(cv, target, K, {
                detectionOnly: false,
                externalDetection: path === "worker",
                secondTry: secondTryOption(secondTry),
                rngFor: seeded.rngFor,
            });
            return seeded.run(SEED, () =>
                frames.map((frame, i) => {
                    const handed =
                        path === "worker" && i === 1
                            ? detectTarget(cv, setup, frames[0], 0, seeded.rngFor(frames[0]))
                            : null;
                    return frameRecord({
                        mode: "tracking",
                        result: tracker.process(frame, i * 33, handed),
                        stageTimings: {},
                        timestampMs: i * 33,
                        mediaTimeSeconds: i * 0.033,
                        targetPoints: points,
                        K,
                    });
                }),
            ).value;
        };
        for (const path of ["sync", "worker"]) {
            runs[path] = { off: record(path, null), on: record(path, "last-pose") };
        }
    }, 120_000);

    it.each(["sync", "worker"])("says on every %s frame what became of a second try", (path) => {
        const { on } = runs[path];
        for (const [i, r] of on.entries()) {
            expect(Object.hasOwn(r, "secondTry"), `frame ${i}`).toBe(true);
            if (i !== BRAKES_AT) expect(r.secondTry, `frame ${i}`).toBeNull();
        }
        expect(on[BRAKES_AT]).toMatchObject({
            state: "TRACK",
            trackLoss: null,
            secondTry: { kept: true, loss: null },
        });
        // Must fire: without the option that frame's step is refused.
        expect(runs[path].off[BRAKES_AT].trackLoss).not.toBeNull();
    });

    it.each(["sync", "worker"])("carries no such key on a %s frame with the option off", (path) => {
        for (const [i, r] of runs[path].off.entries()) {
            expect(Object.hasOwn(r, "secondTry"), `frame ${i}`).toBe(false);
        }
    });

    it("copies the reading, never shares it", () => {
        const secondTry = { kept: false, loss: "poor-fit" };
        const r = frameRecord({
            mode: "tracking",
            result: { ok: false, reason: "too-few-matches", sceneKeypoints: [], secondTry },
            stageTimings: {},
            timestampMs: 0,
            mediaTimeSeconds: 0,
            targetPoints: [],
            K,
        });
        expect(r.secondTry).toEqual(secondTry);
        expect(r.secondTry).not.toBe(secondTry);
    });
});

describe("two exports that differ in the second try", () => {
    const corners = (dx) => [
        [dx, 0],
        [1 + dx, 0],
        [1 + dx, 1],
        [dx, 1],
    ];
    const TIMES = [0.1, 0.35, 0.6, 0.85];
    /** An export: `option` its recorded `secondTry`, `undefined` for one older than it; `field` its frames'. */
    const run = (option, field, o = {}) => ({
        metricsVersion: METRICS_VERSION,
        mode: "tracking",
        source: "bundled",
        bundledClip: "pinball-static.mp4",
        processingResolution: { width: 203, height: 360 },
        tracker: {
            detectionOnly: false,
            options: { ratio: 0.7, ...(option === undefined ? {} : { secondTry: option }) },
        },
        frames: TIMES.map((t) => ({
            mediaTimeSeconds: t,
            state: "TRACK",
            ok: true,
            corners: corners(0),
            ...(field === undefined ? {} : { secondTry: field }),
        })),
        ...o,
    });
    const off = run(OFF);
    const on = run(ON, null);
    const older = run(undefined);
    const stateless = run(undefined, undefined, { mode: "stateless", tracker: null });

    it("compare, each named by its arm", () => {
        const arms = (a, b) => compareExports(a, b).secondTry;
        expect(arms(off, on)).toEqual({ first: "off", second: "last-pose" });
        expect(arms(on, off)).toEqual({ first: "last-pose", second: "off" });
        expect(arms(on, on)).toEqual({ first: "last-pose", second: "last-pose" });
        expect(compareExports(off, on).commonMediaTimes).toBe(4);
    });

    it("read an export older than the option as off, and a stateless one as having none", () => {
        expect(exportSecondTry(older)).toEqual({ mode: "off", error: null });
        expect(exportSecondTry(stateless)).toEqual({ mode: null, error: null });
        // One with no frames to read is what its option says: nothing contradicts it.
        for (const frames of [undefined, null, {}]) {
            expect(exportSecondTry({ ...on, frames })).toEqual({ mode: "last-pose", error: null });
        }
        expect(compareExports(older, stateless).secondTry).toEqual({ first: "off", second: null });
    });

    it("are refused when an export's option and its frames disagree, or its option cannot be read", () => {
        expect(() => compareExports(off, run(OFF, null))).toThrow(
            "cannot compare these exports: the second records tracker.options.secondTry off, and 4 of its 4 frames carry a secondTry",
        );
        expect(() => compareExports(run(undefined, { kept: true, loss: null }), off)).toThrow(
            "cannot compare these exports: the first records no tracker.options.secondTry, and 4 of its 4 frames carry a secondTry",
        );
        const partial = run(ON, null);
        delete partial.frames[2].secondTry;
        expect(() => compareExports(partial, off)).toThrow(
            "cannot compare these exports: the first records tracker.options.secondTry last-pose, and 1 of its 4 frames carries no secondTry",
        );
        for (const option of [null, {}, "last-pose", { mode: "twice" }]) {
            expect(() => compareExports(off, run(option)), JSON.stringify(option)).toThrow(
                `cannot compare these exports: the second records a tracker.options.secondTry that cannot be read: ${JSON.stringify(option)}`,
            );
        }
    });

    /** Exports no page writes, each with what is wrong with it: a phrase whose subject is the export. */
    const refused = {
        "an option the tracker refuses at construction, on": [
            run({ mode: "last-pose", tries: 2 }, null),
            'records a tracker.options.secondTry with a key other than mode, which the tracker refuses: {"mode":"last-pose","tries":2}',
        ],
        "an option the tracker refuses at construction, off": [
            run({ mode: "off", tries: 2 }),
            'records a tracker.options.secondTry with a key other than mode, which the tracker refuses: {"mode":"off","tries":2}',
        ],
        ...Object.fromEntries(
            [null, 7, "TRACK", []].map((frame) => [
                `a frame that is ${JSON.stringify(frame)}`,
                [
                    { ...off, frames: [off.frames[0], frame, ...off.frames.slice(1)] },
                    `has a frame that is not an object: frames[1] is ${JSON.stringify(frame)}`,
                ],
            ]),
        ),
    };
    const refusedStateless = {
        "a stateless run that records the option": [
            { ...stateless, tracker: { options: { secondTry: OFF } } },
            'is a stateless run, which has no tracker, and records tracker.options.secondTry {"mode":"off"}',
        ],
        "a stateless run whose frames carry the field": [
            {
                ...stateless,
                frames: stateless.frames.map((f, i) => (i < 3 ? { ...f, secondTry: null } : f)),
            },
            "is a stateless run, which has no tracker, and 3 of its 4 frames carry a secondTry",
        ],
        "a stateless run with a frame that is null": [
            { ...stateless, frames: [null] },
            "has a frame that is not an object: frames[0] is null",
        ],
    };

    it("must fire: the tracker does refuse the option with another key", async () => {
        const cv = await createJsfeatNextBackend();
        const target = shippedTarget();
        const K = intrinsics(CAMERA.width, CAMERA.height);
        for (const mode of ["last-pose", "off"]) {
            expect(() => new NftTracker(cv, target, K, { secondTry: { mode, tries: 2 } })).toThrow(
                /secondTry\.tries is not a known key/,
            );
        }
    });

    it.each(Object.entries({ ...refused, ...refusedStateless }))(
        "are refused on %s",
        (_, [e, why]) => {
            expect(exportSecondTry(e)).toEqual({ mode: null, error: why });
            expect(() => compareExports(e, off)).toThrow(
                `cannot compare these exports: the first ${why}`,
            );
            expect(() => compareExports(off, e)).toThrow(
                `cannot compare these exports: the second ${why}`,
            );
        },
    );

    it("are refused in one line by scripts/compare-bench.mjs, not with a stack trace", () => {
        const dir = mkdtempSync(join(tmpdir(), "compare-bench-second-try-"));
        const [e, why] = refused["a frame that is null"];
        writeFileSync(join(dir, "a.json"), JSON.stringify(e));
        writeFileSync(join(dir, "b.json"), JSON.stringify(off));
        const r = spawnSync(process.execPath, [CLI, join(dir, "a.json"), join(dir, "b.json")], {
            encoding: "utf8",
        });
        expect(r.status).toBe(1);
        expect(r.stderr).toBe(`cannot compare these exports: the first ${why}\n`);
    });

    it("are named in scripts/compare-bench.mjs's table, beside the footage", () => {
        const dir = mkdtempSync(join(tmpdir(), "compare-bench-second-try-"));
        const write = (name, e) => {
            const p = join(dir, name);
            writeFileSync(p, JSON.stringify(e));
            return p;
        };
        const rows = (a, b) => {
            const r = spawnSync(process.execPath, [CLI, write("a.json", a), write("b.json", b)], {
                encoding: "utf8",
            });
            expect(r.status, r.stderr).toBe(0);
            return r.stdout.split("\n").filter((l) => l.startsWith("| "));
        };
        const differing = rows(off, on);
        const footage = differing.findIndex((l) => l.startsWith("| footage |"));
        expect(footage).toBeGreaterThan(-1);
        expect(differing[footage + 1]).toBe("| second try (`?secondTry=`) | off | last-pose |");
        expect(rows(on, stateless)).toContain("| second try (`?secondTry=`) | last-pose | — |");
    });

    it("replay, by replay-clips.mjs --sequence, with the option each recorded", () => {
        const recorded = (e) => ({ ...e, processingBox: { width: 480, height: 360 } });
        expect(sequenceSettings(recorded(on)).trackerOptions.secondTry).toEqual(ON);
        expect(sequenceSettings(recorded(off)).trackerOptions.secondTry).toEqual(OFF);
    });

    it("are not replayed by --sequence when the option and the frames disagree, or it cannot be read", () => {
        const refusal = (e) =>
            sequenceRefusal(
                { ...e, processingBox: { width: 480, height: 360 }, target: { sha256: "ab" } },
                { sha256: "ab", clips: ["pinball-static.mp4"] },
            );
        for (const e of [on, off, older]) expect(refusal(e)).toBeNull();
        expect(refusal(run(undefined, null))).toBe(
            "it records no tracker.options.secondTry, and 4 of its 4 frames carry a secondTry",
        );
        expect(refusal(run({ mode: "twice" }))).toBe(
            'it records a tracker.options.secondTry that cannot be read: {"mode":"twice"}',
        );
        for (const [e, why] of Object.values(refused)) expect(refusal(e)).toBe(`it ${why}`);
    });
});
