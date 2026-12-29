/*
 *  2026-12-27-321-run-check.mjs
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
 * M18's run-level check (#321): validity rules V1 to V8 of
 * docs/benchmarks/2026-12-27-321-registration.md, "Validity", read from one export and its three
 * `.txt` files. It prints each rule's verdict and no figure of a pose or of an arm, and exits 1
 * when any rule fails (2 when it cannot read its inputs).
 *
 *     node docs/benchmarks/2026-12-27-321-run-check.mjs --manifest <the freeze's provenance.json> \
 *         [--form counted|preflight|trial] <export.json>
 *
 * V1, V2, V5, V7 and V8 are M9's own functions (2026-11-11-243-run-check.mjs, which stays as it
 * is). V3, V4 and V6 are M9's with this session's runs, clips and arm: the form and `run.order`
 * name a row of 2026-12-27-321-session-table.json, and the row gives the clip, the arm, the URL
 * and the export's name.
 */

import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as tracker from "../../packages/nft-tracker/dist/index.js";
import { exportSecondTry, sessionDefaults } from "../../examples/js/bench-export-checks.mjs";
import { METRICS_VERSION } from "../../examples/js/bench-metrics.mjs";
import { TUNABLE_TRACKER_OPTIONS, poseFilterOption } from "../../examples/js/bench-params.mjs";
import { CLIP_SHA256 as M9_CLIPS, TARGET_SHA256, deepEqual, sidecars, v1, v2, v5, v7, v8 } from "./2026-11-11-243-run-check.mjs";

const SCRIPT = "2026-12-27-321-run-check.mjs";
const TABLE = JSON.parse(readFileSync(new URL("2026-12-27-321-session-table.json", import.meta.url), "utf8"));
/** The lists of runs in the session table, which a run is one of. */
export const FORMS = Object.freeze(["counted", "preflight", "trial"]);
/** The session's clips: M9's three hashes, and the new clip's. */
export const CLIP_SHA256 = Object.freeze({
    "pinball-static.mp4": M9_CLIPS["pinball-static.mp4"],
    "pinball-bench-table.mp4": M9_CLIPS["pinball-bench-table.mp4"],
    "pinball-bench.mp4": M9_CLIPS["pinball-bench.mp4"],
    "pinball-hand-far.mp4": "ec982701225dcb02d2c33799ae37ba468fec965eaa3d9adbf9cf7b192d46e09a",
});
/** What the name of a run's second attempt ends in. */
export const AGAIN = "-again";

const shown = (v) => (v === undefined ? "absent" : JSON.stringify(v));

/** The table's row of a form's run, or null. */
export const rowOf = (form, run) => TABLE[form].find((r) => r.run === run) ?? null;

/** Which attempt at a row's run a file name says it is, 1 or 2, or null for another run's name. */
export function attemptOf(row, path) {
    const stem = basename(path).replace(/\.json$/, "");
    return stem === row.exportName ? 1 : stem === row.exportName + AGAIN ? 2 : null;
}

/** V3: the parameters are the row's string's, exactly: the export's fields, its name, and the recorded URL. */
export function v3(e, { row, form, exportPath, urlText }) {
    const d = sessionDefaults(tracker);
    const why = [];
    const want = (what, got, wanted) => {
        if (!deepEqual(got, wanted)) why.push(`${what} ${shown(got)}, not ${JSON.stringify(wanted)}`);
    };
    if (row === null) why.push(`run.order ${shown(e?.run?.order)} is not one of the ${form} runs`);
    else {
        want("bundledClip", e?.bundledClip, TABLE.clips[row.clip].file);
        if (attemptOf(row, exportPath) === null) why.push(`the file's name ${basename(exportPath)} is not that of run ${row.run}, ${row.exportName}`);
    }
    want("mode", e?.mode, "tracking");
    want("target.source", e?.target?.source, "wnft");
    want("target.file", e?.target?.file, d.targetFile);
    want("detection.path", e?.detection?.path, "sync");
    want("source", e?.source, "bundled");
    want("loops", e?.loops, { firstLoop: 1, loopCount: 4 });
    want("seed", e?.seed, 1);
    want("seedPolicy", e?.seedPolicy, "frame");
    want("maxKeypoints", e?.maxKeypoints, d.maxKeypoints);
    want("processingBox", e?.processingBox, { width: d.processingBox.width, height: d.processingBox.height });
    want("camera", e?.camera, null);
    for (const key of TUNABLE_TRACKER_OPTIONS) want(`tracker option ${key}`, e?.tracker?.options?.[key], d.trackerOptions[key]);
    if (!(Number.isInteger(e?.ticks) && e.ticks === e?.windowSize)) why.push(`ticks ${shown(e?.ticks)} and windowSize ${shown(e?.windowSize)}: window=2000 lost a frame`);
    if (urlText === null) why.push("the .url.txt file is missing");
    else if (row !== null) {
        const url = urlText.replace(/\r?\n$/, "");
        if (url !== row.url) why.push(`the recorded URL ${JSON.stringify(url)} is not ${JSON.stringify(row.url)}`);
    }
    return why;
}

const CLIP_LINE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) ([0-9a-f]{64}) (\S+)$/;

/** V4: the target's hash, and the clip's on the serving machine, read when the URL is opened and after the export is pulled. */
export function v4(e, clipText) {
    const why = [];
    if (e?.target?.sha256 !== TARGET_SHA256) why.push(`target.sha256 ${shown(e?.target?.sha256)}, not ${TARGET_SHA256}`);
    const clip = e?.bundledClip;
    const want = CLIP_SHA256[clip];
    if (want === undefined) why.push(`bundledClip ${shown(clip)} is not one of the session's clips`);
    if (clipText === null) return [...why, "the .clip.txt file is missing"];
    const lines = clipText.replace(/\n$/, "").split("\n");
    if (lines.length !== 2) return [...why, `.clip.txt has ${lines.length} lines, not 2`];
    const read = lines.map((l) => CLIP_LINE.exec(l));
    read.forEach((m, i) => {
        if (m === null) return why.push(`.clip.txt line ${i + 1} is not "<UTC time ending in Z> <64 lowercase hex> examples/videos/<clip>": ${JSON.stringify(lines[i])}`);
        if (!Number.isFinite(Date.parse(m[1]))) why.push(`.clip.txt line ${i + 1}: ${m[1]} is not a time`);
        if (m[3] !== `examples/videos/${clip}`) why.push(`.clip.txt line ${i + 1} names ${m[3]}, not examples/videos/${clip}`);
        if (m[2] !== want) why.push(`.clip.txt line ${i + 1}: SHA-256 ${m[2]}, not ${clip}'s ${want}`);
    });
    if (read.every(Boolean) && !(Date.parse(read[0][1]) <= Date.parse(read[1][1]))) why.push(".clip.txt's two readings are not in time order");
    return why;
}

/** V6: the arm's own `secondTry`, recorded by the page and borne out by every frame, and the draws. */
export function v6(e, row) {
    const why = [];
    const options = e?.tracker?.options;
    if (e?.metricsVersion !== METRICS_VERSION) why.push(`metricsVersion ${shown(e?.metricsVersion)}, not ${METRICS_VERSION}`);
    if (!options) return [...why, "tracker.options is absent"];
    if (!Object.hasOwn(options, "secondTry")) why.push("the export records no tracker.options.secondTry");
    const { mode, error } = exportSecondTry(e);
    if (error !== null) why.push(`the export ${error}`);
    if (row !== null) {
        const wanted = row.arm === "on" ? "last-pose" : "off";
        if (mode !== wanted) why.push(`tracker.options.secondTry ${shown(options.secondTry)}, not mode ${wanted}, the ${row.arm} arm's`);
    }
    if (!deepEqual(options.poseFilter, poseFilterOption(null, tracker))) why.push(`tracker.options.poseFilter ${shown(options.poseFilter)}, not off`);
    if ("poseGuard" in options && options.poseGuard?.mode !== "off") why.push(`tracker.options.poseGuard ${shown(options.poseGuard)}: none, or mode "off"`);
    if (e?.seed !== 1) why.push(`seed ${shown(e?.seed)}, not 1`);
    if (e?.seedPolicy !== "frame") why.push(`seedPolicy ${shown(e?.seedPolicy)}, not "frame"`);
    if (e?.protocol?.sessionRun !== true) why.push(`protocol.sessionRun ${shown(e?.protocol?.sessionRun)}, not true`);
    if (!Array.isArray(e?.protocol?.gaps) || e.protocol.gaps.length !== 0) why.push(`protocol.gaps ${shown(e?.protocol?.gaps)}, not none`);
    return why;
}

/** Every rule on one export: `[[rule, reasons]]`, V1 to V8, a rule with no reason passed. */
export function checkRun({ e, exportPath, freeze, form = "counted", files = sidecars(exportPath) }) {
    if (!FORMS.includes(form)) throw new Error(`--form ${form}: not one of ${FORMS.join(", ")}`);
    const row = rowOf(form, e?.run?.order);
    return [
        ["V1", v1(e)],
        ["V2", v2(e, freeze)],
        ["V3", v3(e, { row, form, exportPath, urlText: files.url })],
        ["V4", v4(e, files.clip)],
        ["V5", v5(e)],
        ["V6", v6(e, row)],
        ["V7", v7(files.link)],
        ["V8", v8(e, exportPath)],
    ];
}

/** The rules' verdicts as lines of text, and whether they all pass. */
export function report(verdicts) {
    const failed = verdicts.filter(([, why]) => why.length > 0).map(([rule]) => rule);
    const lines = verdicts.flatMap(([rule, why]) => [`${rule} ${why.length === 0 ? "PASS" : "FAIL"}`, ...why.map((w) => `  - ${w}`)]);
    return { ok: failed.length === 0, lines: [...lines, failed.length === 0 ? "run check: PASS" : `run check: FAIL (${failed.join(", ")})`] };
}

function main(argv) {
    const usage = (why) => {
        process.stderr.write(`${SCRIPT}: ${why}\nusage: node docs/benchmarks/${SCRIPT} --manifest <provenance.json> [--form ${FORMS.join("|")}] <export.json>\n`);
        process.exit(2);
    };
    let form = "counted";
    let manifest = null;
    const paths = [];
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--manifest") manifest = argv[++i] ?? usage("--manifest needs a value");
        else if (argv[i] === "--form") form = argv[++i] ?? usage("--form needs a value");
        else if (argv[i].startsWith("--")) usage(`${argv[i]}: no such option`);
        else paths.push(argv[i]);
    }
    if (manifest === null) usage("--manifest is required");
    if (!FORMS.includes(form)) usage(`--form ${form}: not one of ${FORMS.join(", ")}`);
    if (paths.length !== 1) usage("one export, please");
    let freeze;
    let e;
    try {
        freeze = JSON.parse(readFileSync(manifest, "utf8"));
        e = JSON.parse(readFileSync(paths[0], "utf8"));
    } catch (err) {
        usage(`cannot read the inputs: ${err.message}`);
    }
    const { ok, lines } = report(checkRun({ e, exportPath: paths[0], freeze, form }));
    process.stdout.write(`# ${SCRIPT}: ${basename(paths[0])}, form ${form}, freeze head ${freeze.head}\n${lines.join("\n")}\n`);
    process.exit(ok ? 0 : 1);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main(process.argv.slice(2));
