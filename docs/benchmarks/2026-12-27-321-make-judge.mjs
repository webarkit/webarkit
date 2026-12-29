/*
 *  2026-12-27-321-make-judge.mjs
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
 * Writes M18's judge (#321), 2026-12-27-321-judge.json, on standard output: on every frame of the
 * session's three clips, a SIFT estimate of the target, with the frame's media time. It was run
 * once, before any run on the tablet; the analysis reads the file and holds its SHA-256.
 *
 * The estimates are those of #319's second check, by its own script, read-only, run once a clip in
 * a folder of its own (NumPy and OpenCV 5.0.0):
 *
 *     cp docs/benchmarks/2026-12-25-319-m18-second-try-out/2026-12-25-second-try/s2-sift.py <work>/
 *     cd <work> && export ST_WT=<this checkout>
 *     python s2-sift.py pinball-bench-table $ST_WT/examples/videos/pinball-bench-table.mp4 1080 1920 203 360
 *     python s2-sift.py pinball-bench       $ST_WT/examples/videos/pinball-bench.mp4       1280 720 480 270
 *     python s2-sift.py pinball-hand-far    $ST_WT/examples/videos/pinball-hand-far.mp4    720 1280 203 360
 *     node docs/benchmarks/2026-12-27-321-make-judge.mjs <work> > docs/benchmarks/2026-12-27-321-judge.json
 *
 * It needs ffprobe on the PATH, for the frames' times.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inView } from "./2026-12-25-319-m18-second-try-out/2026-12-25-second-try/rule.mjs";

const work = process.argv[2];
if (!work) {
    process.stderr.write("usage: node 2026-12-27-321-make-judge.mjs <the folder s2-sift.py ran in>\n");
    process.exit(2);
}
/** Any pose at all: only whether the estimate puts a grid centre in the frame is asked. */
const ANY = [0.4, 0, 0, 0, 0.4, 0, 0, 0, 1];
const clip = (name) => {
    const file = `examples/videos/${name}.mp4`;
    const path = fileURLToPath(new URL(`../../${file}`, import.meta.url));
    const { source, processing, frames } = JSON.parse(readFileSync(join(work, "out", "sift", `${name}.json`), "utf8"));
    const times = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts_time", "-of", "csv=p=0", path], { encoding: "utf8" })
        .split(/\r?\n/)
        .map(parseFloat)
        .filter(Number.isFinite);
    if (times.length !== frames.length) throw new Error(`${name}: ${times.length} frames in the clip, ${frames.length} estimates`);
    const none = frames.findIndex((f) => f.H === null || inView(ANY, f.H, ...processing) === null);
    if (none >= 0) throw new Error(`${name}: no usable estimate on frame ${none}`);
    const head = { file, sha256: createHash("sha256").update(readFileSync(path)).digest("hex"), source, processing };
    const lines = frames.map((f, i) => JSON.stringify({ t: times[i], inliers: f.nin, H: f.H.map((x) => Number(x.toPrecision(10))) }));
    return `{${JSON.stringify(head).slice(1, -1)},"frames":[\n${lines.join(",\n")}\n]}`;
};
const clips = { table: "pinball-bench-table", wall: "pinball-bench", handfar: "pinball-hand-far" };
process.stdout.write(`{"clips":{\n${Object.entries(clips).map(([label, name]) => `"${label}":${clip(name)}`).join(",\n")}\n}}\n`);
