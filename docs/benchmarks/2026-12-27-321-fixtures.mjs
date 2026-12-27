/*
 *  2026-12-27-321-fixtures.mjs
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
 * Constructed exports of M18's runs (#321), for the tests of the run check, the analysis and the
 * driver. An export is a run of `2026-12-27-321-session-table.json`: every second frame of its clip
 * (every fourth of the 60 frames a second ones), five loops and the sixth's first frame, each pose
 * the judge's own estimate, so that nothing is wrong unless a test makes it so. No figure of these
 * exports says anything about the tracker.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as tracker from "../../packages/nft-tracker/dist/index.js";
import { sessionDefaults } from "../../examples/js/bench-export-checks.mjs";
import { summarizeRun } from "../../examples/js/bench-metrics.mjs";
import { poseFilterOption, secondTryOption } from "../../examples/js/bench-params.mjs";
import { DEVICE, TARGET_SHA256 } from "./2026-11-11-243-run-check.mjs";
import { readJudge } from "./2026-12-27-321-readings.mjs";
import { CLIP_SHA256 } from "./2026-12-27-321-run-check.mjs";

export const TABLE = JSON.parse(readFileSync(new URL("2026-12-27-321-session-table.json", import.meta.url), "utf8"));
export const JUDGE = readJudge();
const sha = (s) => createHash("sha256").update(s).digest("hex");
const copy = (v) => JSON.parse(JSON.stringify(v));

/** A freeze's manifest: the shape a build writes, its hashes made up. */
export const FREEZE = Object.freeze({
    schema: "webarkit-bench-provenance/1",
    builtAt: "2027-01-02T10:00:00.000Z",
    head: "a".repeat(40),
    clean: true,
    dirtyPaths: [],
    bundle: { path: "examples/dist/webarkit-packages.mjs", sha256: sha("bundle"), bytes: 6, entry: "examples/js/packages-bundle.mjs" },
    sources: { "package-lock.json": { sha256: sha("lock"), blob: "d".repeat(40) } },
    build: { "scripts/build-provenance.mjs": { sha256: sha("build"), blob: "f".repeat(40) } },
    served: { "examples/bench-nft.html": { sha256: sha("page"), blob: "2".repeat(40), side: "page" } },
    bundledInputs: {},
    dependencies: { "@webarkit/jsfeat-next": { version: "1.2.0" } },
    toolchain: { node: "v24.21.0", esbuild: "0.28.2" },
});

/** The static clip, which the judge does not hold: 30 frames a second, one pose. */
const STATIC = { processing: [203, 360], frames: Array.from({ length: 365 }, (_, i) => ({ t: Math.round((i / 30) * 1e6) / 1e6, H: [0.2, 0, 50, 0, 0.2, 100, 0, 0, 1] })) };

/**
 * The export of a table's row. `plan(k, loop)` says what becomes of the k-th frame of a loop:
 * "T" a TRACK (the default), "D" a detection with a pose, "L" a LOST, "K" a TRACK by a second try
 * kept, "R" a LOST after a second try refused, "W" and "X" a T and a K with a wrong pose. A "T" on
 * a loop's first frame is a detection, since every loop of M9's opens on one; "A" there is a TRACK, the
 * lock that the shipped step carried across the wrap. In the off arm a K is an L, an X too, and an R an L: the same step, with nothing after it.
 */
export function exportOf(row, { plan = () => "T", edit = null } = {}) {
    const defaults = sessionDefaults(tracker);
    const clip = TABLE.clips[row.clip];
    const { frames: all, processing } = JUDGE.clips[row.clip] ?? STATIC;
    const every = Math.max(1, Math.round((all.length / clip.durationS / 30) * 2));
    const seen = all.filter((_, i) => i % every === 0);
    const on = row.arm === "on";
    const frames = [];
    for (let loop = 0; loop <= 5; loop++) {
        for (const [k, { t, H }] of (loop === 5 ? seen.slice(0, 1) : seen).entries()) {
            const said = k === 0 && plan(k, loop) === "T" ? "D" : plan(k, loop);
            const c = on ? said : ({ K: "L", X: "L", R: "L" }[said] ?? said);
            const pose = !"LR".includes(c);
            const M = [...H];
            if ("WX".includes(c)) for (let i = 0; i < 3; i++) M[i] += 20 * M[6 + i];
            const ran = c !== "D" && !(k > 0 && "LR".includes(plan(k - 1, loop)));
            const trackMs = !ran ? 0 : "KXR".includes(c) ? 19 : 10;
            const total = "DLR".includes(c) ? 90 : 45;
            frames.push({
                timestampMs: 1000 + Math.round((loop * clip.durationS + t) * 1e4) / 10,
                mediaTimeSeconds: t,
                timings: { acquire: 31, gray: 1, detect: 0, describe: 0, match: 0, filterMatches: 0, estimateHomography: 0, pose: 0, total },
                ok: pose,
                reason: pose ? null : "lost",
                numSceneKeypoints: 0,
                numMatches: 20,
                numInliers: 20,
                state: c === "D" ? "DETECT" : pose ? "TRACK" : "LOST",
                quality: pose ? 0.5 : null,
                trackLoss: "LR".includes(c) && ran ? "poor-fit" : null,
                tracking: null,
                trackerTimings: { totalMs: trackMs, detectMs: 0, trackMs, pyramidMs: 0, alignMs: 0, fitMs: 0 },
                corners: null,
                H: pose ? M : null,
                poseCorners: null,
                ...(on ? { secondTry: "KX".includes(c) ? { kept: true, loss: "poor-fit" } : c === "R" ? { kept: false, loss: "poor-fit" } : null } : {}),
            });
        }
    }
    const e = {
        exportedAt: "2027-01-03T10:00:00.000Z",
        metricsVersion: 2,
        userAgent: "a fixture",
        deviceLabel: "Tab_9_WiFi",
        mode: "tracking",
        target: { source: "wnft", file: defaults.targetFile, sha256: TARGET_SHA256, widthPx: 512, heightPx: 640 },
        tracker: { detectionOnly: false, options: { ...defaults.trackerOptions, poseFilter: poseFilterOption(null, tracker), secondTry: secondTryOption(on ? "last-pose" : null) } },
        detection: { path: "sync" },
        seed: 1,
        seedPolicy: "frame",
        run: { order: row.run, startedAtIso: "2027-01-03T09:59:00.000Z", endedAtIso: "2027-01-03T09:59:50.000Z", endedBy: "done", failure: null, lostVisibility: false },
        protocol: { sessionRun: true, gaps: [] },
        provenance: {
            manifest: { ...copy(FREEZE), builtAt: "2027-01-02T11:00:00.000Z" },
            observed: { served: Object.fromEntries(Object.entries(FREEZE.served).map(([p, v]) => [p, v.sha256])), bundleSha256: FREEZE.bundle.sha256 },
            refusal: null,
            note: null,
        },
        loops: { firstLoop: 1, loopCount: 4 },
        clipDurationS: clip.durationS,
        ticks: frames.length,
        source: "bundled",
        bundledClip: clip.file,
        camera: null,
        maxKeypoints: defaults.maxKeypoints,
        processingBox: { ...defaults.processingBox },
        processingResolution: { width: processing[0], height: processing[1] },
        windowSize: frames.length,
        runSummary: null,
        frames,
    };
    edit?.(e);
    return summed(e);
}

/** The export with its `runSummary` as the page writes it, of the frames it now has. */
export function summed(e) {
    e.runSummary = summarizeRun(e.frames, { clipDurationS: e.clipDurationS, loops: e.loops, path: "sync", jobs: [], accounting: null });
    return copy(e);
}

/** The three files beside an export, as the driver writes them for a run that went well. */
export function filesOf(row) {
    const file = TABLE.clips[row.clip].file;
    const line = (at) => `${at} ${CLIP_SHA256[file]} examples/videos/${file}\n`;
    const device = `${DEVICE} device product:Tab_9_WiFi model:Tab_9_WiFi device:Tab_9_WiFi transport_id:3`;
    const link = `$ adb devices -l\n${device}\n$ adb -s ${DEVICE} reverse --list\nUsbFfs tcp:8093 tcp:8093\n`;
    return {
        url: `${row.url}\n`,
        clip: line("2027-01-03T09:59:00Z") + line("2027-01-03T10:00:10Z"),
        link: `## begin 2027-01-03T09:59:00Z\n${link}## end 2027-01-03T10:00:09Z\n${link}## adb.log lines written between begin and end\n## verdict\nno drop: true\n`,
    };
}

/** Writes an export and its three files under its name; the name of attempt 2 ends in `-again`. */
export function writeRun(dir, row, e = exportOf(row), { files = filesOf(row), attempt = 1, journal = "valid" } = {}) {
    mkdirSync(dir, { recursive: true });
    const stem = `${dir}/${row.exportName}${attempt === 2 ? "-again" : ""}`;
    const text = JSON.stringify(e);
    writeFileSync(`${stem}.json`, text);
    if (journal !== null) writeFileSync(`${stem}.steps.txt`, `2027-01-03T09:00:00Z opened\n2027-01-03T09:02:00Z pulled bench.json ${createHash("sha256").update(text).digest("hex")}\n2027-01-03T09:02:05Z ${journal}\n`);
    for (const [ext, text] of Object.entries(files)) if (text !== null) writeFileSync(`${stem}.${ext}.txt`, text);
    return `${stem}.json`;
}
