/*
 *  2026-12-27-321-run-check.test.mjs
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

/** M18's run check (#321), each rule both ways on constructed exports: `npm run test:benchmarks`. */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FREEZE, TABLE, exportOf, filesOf, writeRun } from "./2026-12-27-321-fixtures.mjs";
import { CLIP_SHA256, attemptOf, checkRun, rowOf } from "./2026-12-27-321-run-check.mjs";

const SCRIPT = fileURLToPath(new URL("2026-12-27-321-run-check.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "m18-run-check-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const OFF = TABLE.counted[0];
const ON = TABLE.counted[17];
const HAND = TABLE.counted[32];
let serial = 0;
/** The rules an export fails, with what is said of each. */
function failures(row, { edit, after: late, plan, files = {}, form = "counted", name = null } = {}) {
    const e = exportOf(row, { plan, edit });
    late?.(e);
    const at = writeRun(join(dir, String(++serial)), name === null ? row : { ...row, exportName: name }, e);
    return Object.fromEntries(checkRun({ e, exportPath: at, freeze: FREEZE, form, files: { ...filesOf(row), ...files } }).filter(([, why]) => why.length > 0));
}

test("a run of each form and each arm passes V1 to V8", () => {
    for (const row of [OFF, ON, HAND]) assert.deepEqual(failures(row), {}, row.exportName);
    for (const row of TABLE.preflight) assert.deepEqual(failures(row, { form: "preflight" }), {}, row.exportName);
    for (const row of TABLE.trial) assert.deepEqual(failures(row, { form: "trial" }), {}, row.exportName);
});

test("the clips' hashes are those of the files in the repository", () => {
    for (const [file, hash] of Object.entries(CLIP_SHA256))
        assert.equal(createHash("sha256").update(readFileSync(new URL(`../../examples/videos/${file}`, import.meta.url))).digest("hex"), hash, file);
});

const only = (rule, re, row, how) => {
    const f = failures(row, how);
    assert.deepEqual(Object.keys(f), [].concat(rule), JSON.stringify(f));
    assert.match(Object.values(f).flat().join("\n"), re);
};

test("V1: a run that failed, or did not end by itself", () => {
    only("V1", /run.failure is "x"/, OFF, { edit: (e) => (e.run.failure = "x") });
    only("V1", /endedBy is "stop"/, OFF, { edit: (e) => (e.run.endedBy = "stop") });
});

test("V2: another head, a dirty tree, another build", () => {
    only("V2", /head/, OFF, { edit: (e) => (e.provenance.manifest.head = "b".repeat(40)) });
    only("V2", /dirtyPaths/, OFF, { edit: (e) => Object.assign(e.provenance.manifest, { clean: false, dirtyPaths: ["x"] }) });
    only("V2", /toolchain/, OFF, { edit: (e) => (e.provenance.manifest.toolchain.node = "v24.21.1") });
});

test("V3: the parameters and the URL are the row's own", () => {
    only(["V3", "V6"], /seed 2/, OFF, { edit: (e) => (e.seed = 2) });
});

test("V3: a tuned tracker, a lost frame, a wrong URL, a missing one", () => {
    only("V3", /maxFitRms/, OFF, { edit: (e) => (e.tracker.options.maxFitRms = 5) });
    only("V3", /lost a frame/, OFF, { edit: (e) => (e.ticks += 1) });
    only("V3", /recorded URL/, OFF, { files: { url: `${ON.url}\n` } });
    only("V3", /\.url\.txt file is missing/, OFF, { files: { url: null } });
    only("V3", /processingBox/, OFF, { edit: (e) => (e.processingBox.width = 640) });
});

test("V3: the export's clip and file name are the row's", () => {
    only(["V3", "V4"], /bundledClip/, OFF, { edit: (e) => (e.bundledClip = "pinball-bench.mp4") });
    only("V3", /name/, OFF, { name: TABLE.counted[1].exportName });
    assert.deepEqual(failures(OFF, { name: `${OFF.exportName}-again` }), {}, "a second attempt's name");
});

test("a run number outside its form is refused by V3 alone, the arm unknown", () => {
    const f = failures(OFF, { edit: (e) => (e.run.order = 49) });
    assert.match(f.V3.join(), /run\.order 49 is not one of the counted runs/);
});

test("V4: the target, and the clip's two readings", () => {
    const t = filesOf(OFF).clip;
    only("V4", /target.sha256/, OFF, { edit: (e) => (e.target.sha256 = "0".repeat(64)) });
    only("V4", /1 lines, not 2/, OFF, { files: { clip: t.split("\n")[0] + "\n" } });
    only("V4", /SHA-256/, OFF, { files: { clip: t.replace(/[0-9a-f]{64}/, "0".repeat(64)) } });
    only("V4", /time order/, OFF, { files: { clip: t.split("\n").slice(0, 2).reverse().join("\n") + "\n" } });
    only("V4", /missing/, OFF, { files: { clip: null } });
});

test("V5: what the page saw served is the manifest's", () => {
    only("V5", /observed.served/, OFF, { edit: (e) => (e.provenance.observed.served["examples/bench-nft.html"] = "0".repeat(64)) });
    only("V5", /refusal/, OFF, { edit: (e) => (e.provenance.refusal = "x") });
});

test("V6: each arm's own option, and its frames say the same", () => {
    only("V6", /last-pose/, OFF, { edit: (e) => (e.tracker.options.secondTry = { mode: "last-pose" }) });
    only("V6", /off/, ON, { edit: (e) => (e.tracker.options.secondTry = { mode: "off" }) });
    only("V6", /1 of its \d+ frames carries a secondTry/, OFF, { edit: (e) => (e.frames[9].secondTry = null) });
    only("V6", /1 of its \d+ frames carries no secondTry/, ON, { edit: (e) => delete e.frames[9].secondTry });
    only("V6", /records no/, OFF, { edit: (e) => delete e.tracker.options.secondTry });
});

test("V6: the metrics, the filter, the guard, the session's protocol", () => {
    only("V6", /metricsVersion/, OFF, { edit: (e) => (e.metricsVersion = 3) });
    only("V6", /poseGuard/, OFF, { edit: (e) => (e.tracker.options.poseGuard = { mode: "on" }) });
    only("V6", /poseFilter/, OFF, { edit: (e) => (e.tracker.options.poseFilter = { mode: "one-euro" }) });
    only("V6", /sessionRun/, OFF, { edit: (e) => (e.protocol.sessionRun = false) });
});

test("V7: a link that dropped, and one not recorded", () => {
    const t = filesOf(OFF).link;
    only("V7", /transport_id changed/, OFF, { files: { link: t.replace(/transport_id:3(?![\s\S]*transport_id)/, "transport_id:4") } });
    only("V7", /no drop: true/, OFF, { files: { link: t.replace("no drop: true", "no drop: false") } });
    only("V7", /missing/, OFF, { files: { link: null } });
});

test("V8: a stall, and a step back that no wrap explains", () => {
    only("V8", /stall-check\.mjs exits 1/, OFF, { edit: (e) => (e.frames.splice(200, 10), (e.ticks = e.windowSize = e.frames.length)) });
    only("V8", /loop-wrap rule refuses/, OFF, { after: (e) => (e.frames[210].mediaTimeSeconds = e.frames[205].mediaTimeSeconds) });
});

test("a refused second try, a kept one and a lost lock change no verdict", () => {
    const plan = (k) => ({ 5: "K", 9: "R", 10: "D" })[k] ?? "T";
    for (const row of [OFF, ON]) assert.deepEqual(failures(row, { plan }), {});
});

test("rowOf and attemptOf read a file's name", () => {
    assert.deepEqual(rowOf("counted", 18), ON);
    assert.equal(rowOf("counted", 49), null);
    assert.equal(attemptOf(OFF, `${OFF.exportName}.json`), 1);
    assert.equal(attemptOf(OFF, `${OFF.exportName}-again.json`), 2);
    assert.equal(attemptOf(OFF, `${ON.exportName}.json`), null);
});

test("the command: exit 0 on a pass, 1 with the rule named on a failure, 2 on inputs it cannot read; no figure of a pose or of an arm", () => {
    const manifest = join(dir, "freeze.json");
    writeFileSync(manifest, JSON.stringify(FREEZE));
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
    const good = writeRun(join(dir, "cli"), OFF);
    const pass = run("--manifest", manifest, good);
    assert.equal(pass.status, 0, pass.stdout + pass.stderr);
    assert.equal(pass.stdout, `# 2026-12-27-321-run-check.mjs: ${basename(good)}, form counted, freeze head ${FREEZE.head}\n${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `V${n} PASS\n`).join("")}run check: PASS\n`);
    const bad = writeRun(join(dir, "cli"), ON, exportOf(ON, { edit: (e) => delete e.frames[3].secondTry }));
    const fail = run("--manifest", manifest, bad);
    assert.equal(fail.status, 1);
    assert.match(fail.stdout, /V6 FAIL\n {2}- /);
    assert.match(fail.stdout, /run check: FAIL \(V6\)\n$/);
    assert.equal(run(good).status, 2);
    assert.equal(run("--manifest", manifest, "--form", "other", good).status, 2);
    assert.equal(run("--manifest", manifest, join(dir, "none.json")).status, 2);
});
