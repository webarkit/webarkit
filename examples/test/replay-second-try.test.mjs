/*
 *  replay-second-try.test.mjs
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

// The second try the replays run with (#321): what the caller names, and off when nobody
// says, whatever the package's default is. A replay reproduces a recorded run, and the runs
// recorded before the default changed ran without it. The loop runs on rendered frames of the
// committed target, as replay-seeding.test.mjs's does, so no ffmpeg is needed; imports the
// built dist/, as the replay does: `npm run build` first, which CI does.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
    createJsfeatNextBackend,
    intrinsics,
} from "../../packages/cv-backend-jsfeatnext/dist/index.js";
import { decode, NftTracker } from "../../packages/nft-tracker/dist/index.js";
import { readPgm, TARGET_FIXTURE } from "../../packages/nft-tracker/ground-truth/fixtures/pgm.ts";
import {
    renderWarp,
    view,
} from "../../packages/nft-tracker/ground-truth/fixtures/warped_frames.ts";
import { targetCorners } from "../js/bench-metrics.mjs";
import { replayRun, replayTrackerOptions } from "../../scripts/replay-run.mjs";
import { runSeeding } from "../../scripts/replay-seeding.mjs";

const ON = { mode: "last-pose" };
const OFF = { mode: "off" };

/** The reference device's camera path: 270 × 360 grey frames, the target at about 0.45. */
const CAMERA = { width: 270, height: 360 };
const image = readPgm(TARGET_FIXTURE);
/**
 * A target that gathers speed and then brakes, by its shift on each frame, px: on frame 6 the
 * last two poses predict it 6 px off, past what a step recovers, and the last pose 3 px.
 */
const SHIFTS = [0, 0, 0, 3, 9, 18, 21];
const BRAKES_AT = 6;
const frames = SHIFTS.map((x, v) =>
    renderWarp(
        image,
        view({ target: image, frame: CAMERA, scale: 0.45, angle: 0, shift: [x, 0] }),
        {
            ...CAMERA,
            blurPasses: 1,
            noiseSigma: 2,
            seed: v + 1,
        },
    ),
);
const pts = frames.map((_, i) => i / 30);

const cv = await createJsfeatNextBackend();
const { target } = decode(
    new Uint8Array(readFileSync(new URL("../targets/pinball.wnft", import.meta.url))),
);
const K = intrinsics(CAMERA.width, CAMERA.height);

/** The package's tracker under a default of `mode`, whatever its own is; `built` takes the options of each one built. */
const packageWithDefault = (mode, built = []) =>
    class extends NftTracker {
        constructor(backend, db, intr, options) {
            built.push(options);
            super(backend, db, intr, { ...options, secondTry: options.secondTry ?? { mode } });
        }
    };

/** `replayRun` in tracking mode, every frame, over the braking frames: the frame records. */
const run = (options, Tracker) =>
    replayRun({
        NftTracker: Tracker,
        cv,
        target,
        targetPoints: targetCorners(target.meta.widthPx, target.meta.heightPx),
        detectMs: 83.2,
        frames,
        pts,
        K,
        mode: "tracking",
        stepMs: null,
        order: null,
        options,
        probe: null,
        loops: 1,
        acquireMs: 0,
        unwrapped: false,
        seeding: runSeeding(1, "frame"),
    });

const states = (records) => records.map((f) => f.state[0]).join("");

describe("the replay's second try (#321)", () => {
    it.each([
        ["nothing", {}],
        ["another option", { minTrackedPatches: 8 }],
        ["undefined", { secondTry: undefined }],
        ["nothing, with no options at all", undefined],
    ])("is off when the caller says %s, whatever the package's default", (_, options) => {
        for (const mode of ["last-pose", "off"]) {
            const built = [];
            const records = run(options, packageWithDefault(mode, built));
            expect(built.map((o) => o.secondTry)).toEqual([OFF]);
            // The braking frame's lock drops, and no frame carries the key.
            expect(states(records)).toBe("DTTTTTD");
            expect(records.filter((f) => "secondTry" in f)).toEqual([]);
        }
    });

    it("is what the caller names", () => {
        for (const mode of ["last-pose", "off"]) {
            const built = [];
            const records = run({ secondTry: ON }, packageWithDefault(mode, built));
            expect(built.map((o) => o.secondTry)).toEqual([ON]);
            expect(states(records)).toBe("DTTTTTT");
            expect(records[BRAKES_AT].secondTry).toEqual({ kept: true, loss: null });
            const off = run({ secondTry: OFF }, packageWithDefault(mode));
            expect(off.filter((f) => "secondTry" in f)).toEqual([]);
        }
    });
});

describe("replayTrackerOptions", () => {
    it("adds the second try nobody named, and keeps every other option and a named one", () => {
        expect(replayTrackerOptions({})).toEqual({ secondTry: OFF });
        const options = { minTrackedPatches: 6, poseFilter: { mode: "off" } };
        expect(replayTrackerOptions(options)).toEqual({ ...options, secondTry: OFF });
        expect(options).not.toHaveProperty("secondTry");
        expect(replayTrackerOptions({ secondTry: ON })).toEqual({ secondTry: ON });
    });

    // --external and --transfer build theirs in replay-clips.mjs, which decodes clips and so
    // runs in no test here (`npm run check:replay` runs it): both constructors read the options
    // through this one function, or the default would reach the one that does not.
    it("is what every tracker the replay scripts build is given", () => {
        for (const file of ["replay-run.mjs", "replay-clips.mjs"]) {
            const text = readFileSync(new URL(`../../scripts/${file}`, import.meta.url), "utf8");
            const built = text.match(/new NftTracker\([^)]*\{\s*[^\s,]+/g);
            expect(built, file).toHaveLength(1);
            expect(built[0], file).toMatch(/\{\s*\.\.\.replayTrackerOptions\(options\)$/);
        }
    });

    // Without it an export of the replay would not say that the second try was off.
    it("is what every export of replay-clips.mjs records", () => {
        const text = readFileSync(
            new URL("../../scripts/replay-clips.mjs", import.meta.url),
            "utf8",
        );
        const recorded = text.match(/\be\.trackerOptions = .*/g);
        expect(recorded.length).toBeGreaterThan(1);
        expect(new Set(recorded)).toEqual(
            new Set(["e.trackerOptions = replayTrackerOptions(OVERRIDES);"]),
        );
    });
});
