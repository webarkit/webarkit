/*
 *  2026-12-27-321-analysis.test.mjs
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

/** M18's analysis (#321) on constructed sessions, whole and broken on purpose: `npm run test:benchmarks`. */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FREEZE, JUDGE, TABLE, exportOf, summed, writeRun } from "./2026-12-27-321-fixtures.mjs";
import { FatalCheck, blockReport, checksOnly, derive, exact, keptFrames, pick, sessionReport } from "./2026-12-27-321-analysis.mjs";

const SCRIPT = fileURLToPath(new URL("2026-12-27-321-analysis.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "m18-analysis-"));
after(() => rmSync(root, { recursive: true, force: true }));
const WHOLE = join(root, "whole");
const manifest = join(root, "freeze.json");

/** Five losses a loop, their places moved with the run so that the pairs spread; the second try saves four of them. */
const plan = (row) => (k, loop) => {
    const at = [12, 24, 36, 48, 60].map((x) => x + ((row.run + loop) % 5));
    if (at.includes(k)) return at.indexOf(k) === 4 ? "R" : "K";
    return at.includes(k - 1) && (row.arm === "off" || at.indexOf(k - 1) === 4) ? "D" : "T";
};

before(() => {
    writeFileSync(manifest, JSON.stringify(FREEZE));
    for (const row of TABLE.counted) writeRun(WHOLE, row, exportOf(row, { plan: plan(row) }));
    for (const row of TABLE.preflight) writeRun(join(root, "preflight"), row, exportOf(row, { plan: plan(row) }));
});
/** A folder holding copies of some of the whole session's runs. */
let serial = 0;
const some = (rows) => {
    const dir = mkdtempSync(join(root, `some-${++serial}-`));
    for (const f of readdirSync(WHOLE)) if (rows.some((r) => f.startsWith(`${r.exportName}.`))) copyFileSync(join(WHOLE, f), join(dir, f));
    return dir;
};
const block = (clip) => TABLE.counted.filter((r) => r.clip === clip);
const [OFF, ON] = TABLE.counted;

// Fatal checks, on one export each.

test("derive: an export's figures, and every kept second try with the judge's reading of its pose", () => {
    const r = derive(exportOf(ON, { plan: (k, loop) => (k === 20 ? "K" : k === 30 && loop === 2 ? "X" : "T") }), ON, JUDGE);
    assert.equal(r.kept.length, 5);
    assert.deepEqual(r.kept.map((x) => x.wrong), [false, false, true, false, false]);
    assert.equal(r.kept[0].clip, "table");
    assert.equal(r.kept[0].frame, 40, "every second frame of the clip is in the export");
});

test("derive reads the tablet's own exports, M9's: the page's summary recomputed bit for bit, every accepted pose judged", () => {
    for (const [r, file] of [
        [OFF, "2026-11-12-tab9-m9-table-17.json"],
        [TABLE.counted[16], "2026-11-12-tab9-m9-wall-25.json"],
    ]) {
        const e = JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
        const d = derive(e, r, JUDGE, file);
        assert.equal(d.accepted.length, e.runSummary.states.TRACK);
        assert.equal(d.kept.length, 0);
    }
});

test("derive refuses an export broken on purpose: a frame changed after the page summed it", () => {
    const e = exportOf(OFF, { plan: plan(OFF) });
    e.frames[300].state = "LOST";
    assert.throws(() => derive(e, OFF, JUDGE), (err) => err instanceof FatalCheck && /V11, runSummary\.\w+.* recomputed/.test(err.message));
});

test("derive refuses a pose that is not finite, a frame without its time, and one the judge does not hold", () => {
    const broken = (edit) => {
        const e = exportOf(ON, { plan: plan(ON) });
        edit(e.frames[250]);
        return () => derive(summed(e), ON, JUDGE);
    };
    assert.throws(broken((f) => (f.H[4] = null)), /V11, frame 250.* H/);
    assert.throws(broken((f) => delete f.timings.total), /V11, frame 250.* timings\.total/);
    assert.throws(broken((f) => delete f.trackerTimings.trackMs), /V11, frame 250.* trackerTimings\.trackMs/);
    assert.throws(broken((f) => (f.mediaTimeSeconds += 0.001)), /V11, frame 250.* judge/);
    // The page's own summary refuses such a frame, so this one is broken after it.
    const e = exportOf(ON);
    e.frames[250].mediaTimeSeconds = null;
    assert.throws(() => derive(e, ON, JUDGE), /V11, frame 250.* mediaTimeSeconds/);
});

test("derive refuses a run without the times it began and ended at, which the pairs' distance needs", () => {
    for (const at of ["startedAtIso", "endedAtIso"]) assert.throws(() => derive(exportOf(ON, { edit: (e) => delete e.run[at] }), ON, JUDGE), new RegExp(`V11, run\\.${at}`));
});

test("the interval a condition is read on is not rounded onto its bound", () => {
    const { lines, result } = sessionReport(WHOLE, FREEZE);
    const line = (c) => lines.find((l) => l.startsWith(`| ${c}, `));
    assert.ok(line("R1").includes(exact(result.interruptions.hi)), line("R1"));
    assert.ok(line("R2").includes(exact(result.wait.hi)), line("R2"));
    for (const c of Object.values(result.wait.clips)) assert.ok(line("R4").includes(exact(c.lo)), line("R4"));
});

test("exact: a figure next to its bound is not rounded onto it", () => {
    assert.deepEqual([exact(-0.004), exact(-14.96), exact(3.25), exact(0), exact(-1.79219291692)], ["-0.004", "-14.96", "+3.25", "0", "-1.79219"]);
});

test("keptFrames: a clip frame counts once, and is wrong if any pose kept on it is", () => {
    const k = (clip, frame, wrong) => ({ clip, frame, wrong });
    const said = { judged: 3, wrong: 1, frames: ["table 4"] };
    assert.deepEqual(keptFrames([k("table", 4, false), k("table", 4, true), k("wall", 4, false), k("table", 9, false)]), said);
    assert.deepEqual(keptFrames([k("table", 4, true), k("table", 4, false), k("wall", 4, false), k("table", 9, false)]), said, "a right pose after it does not mend it");
});

// Which file is a run's.

test("pick: a run's one export; a second attempt only after a first that failed", () => {
    const dir = some([OFF]);
    const p = (rows = OFF) => pick(dir, rows, FREEZE, "counted");
    assert.equal(p().attempt, 1);
    assert.throws(() => p(ON), /run 2, 2026-12-27-321-table-2-on: no export/);
    writeRun(dir, OFF, undefined, { attempt: 2 });
    assert.throws(() => p(), /run 1.*passed.*second attempt/);
    writeRun(dir, OFF, exportOf(OFF, { edit: (e) => (e.run.failure = "x") }), { journal: "failed: run check: FAIL (V1)" });
    assert.equal(p().attempt, 2);
    assert.match(p().first, /V1/);
    // The driver refused the first for what no export shows: its journal says so, and the second stands.
    writeRun(dir, OFF, undefined, { journal: "failed: DevTools was detached too late" });
    assert.equal(p().attempt, 2);
    assert.match(p().first, /DevTools was detached too late/);
    writeRun(dir, OFF, exportOf(OFF, { edit: (e) => (e.run.failure = "x") }), { attempt: 2 });
    assert.throws(() => p(), /run 1.*second attempt.*V1/);
});

test("pick: a second attempt stands when the first left no export, and only with a record of it", () => {
    const dir = some([]);
    writeRun(dir, OFF, undefined, { attempt: 2 });
    assert.throws(() => pick(dir, OFF, FREEZE, "counted"), /no trace of the first/);
    writeFileSync(join(dir, `${OFF.exportName}.steps.txt`), "2027-01-03T09:00:00Z start\n2027-01-03T09:01:00Z failed: the page was reloaded under the run\n");
    assert.match(pick(dir, OFF, FREEZE, "counted").first, /no export.*reloaded/);
});

test("pick: an export without its journal, or changed since the driver pulled it, does not stand", () => {
    const dir = some([OFF]);
    const at = join(dir, OFF.exportName);
    const e = JSON.parse(readFileSync(`${at}.json`, "utf8"));
    e.frames[250].timestampMs += 1;
    writeFileSync(`${at}.json`, JSON.stringify(e));
    assert.throws(() => pick(dir, OFF, FREEZE, "counted"), /SHA-256.*journal/);
    // Not even with a second attempt beside it: a first attempt that changed on the PC is no failed run.
    writeRun(dir, OFF, undefined, { attempt: 2 });
    assert.throws(() => pick(dir, OFF, FREEZE, "counted"), /table-1-off: the export's SHA-256.*journal/);
    for (const f of readdirSync(dir)) if (f.includes("-again")) rmSync(join(dir, f));
    writeRun(dir, OFF);
    rmSync(`${at}.steps.txt`);
    assert.throws(() => pick(dir, OFF, FREEZE, "counted"), /journal.*missing/);
});

// Checks only.

test("--checks-only prints each run's verdicts and no figure of an arm", () => {
    const { lines, ok } = checksOnly(join(root, "preflight"), TABLE.preflight, FREEZE, "preflight");
    const text = lines.join("\n");
    assert.equal(ok, true, text);
    assert.match(text, /2026-12-27-321-preflight-wall-on: V1 to V8 pass, V11 passes; \d+ frames of the window's 2000; every field the analysis reads is there; second tries ran: yes; kept: yes/);
    assert.match(text, /preflight-handfar-off: .*second tries: none, as the off arm must/);
    assert.doesNotMatch(text, /per minute|TRACK|interruption|wait|share| ms\b/i);
});

test("--checks-only on counted runs says nothing of the second tries, and an on run without one is no failure", () => {
    const dir = some([]);
    writeRun(dir, ON);
    const { lines, ok } = checksOnly(dir, [ON], FREEZE, "counted");
    assert.equal(ok, true, lines.join("\n"));
    assert.doesNotMatch(lines.join("\n"), /second tr/i);
});

test("--checks-only on an on run in which no second try ran says so, and fails", () => {
    const dir = join(root, "quiet");
    for (const row of TABLE.preflight) writeRun(dir, row);
    const { lines, ok } = checksOnly(dir, TABLE.preflight, FREEZE, "preflight");
    assert.equal(ok, false);
    assert.match(lines.join("\n"), /preflight-wall-on: .*second tries ran: NO/);
});

// A block, a session.

test("no figure of an arm is read before the 48th run has passed, of a whole block either", () => {
    const not = (dir, re) => {
        for (const read of [() => blockReport(dir, "table", FREEZE), () => sessionReport(dir, FREEZE)])
            assert.throws(read, (e) => e instanceof FatalCheck && /^no figure is read before the 48 runs have passed: /.test(e.message) && re.test(e.message));
    };
    not(some(block("table").slice(0, 15)), /run 16, .*: no export/);
    not(some(block("table")), /run 17, .*: no export/);
    not(some(TABLE.counted.slice(0, 47)), /run 48, .*: no export/);
    not(some(TABLE.counted.filter((r) => r.run !== 20)), /run 20, .*: no export/);
    // There, and not passed: collected, and killed before its verdict.
    const dir = some(TABLE.counted);
    const last = join(dir, `${TABLE.counted[47].exportName}.steps.txt`);
    writeFileSync(last, readFileSync(last, "utf8").replace(/\S+ valid\n$/, ""));
    not(dir, /run 48, .*: pulled /);
});

test("a whole block gives its pairs, its two arms and what is read beside, and no outcome", () => {
    const text = blockReport(WHOLE, "table", FREEZE).join("\n");
    assert.match(text, /\| 1 \| 1 off, 2 on \|/);
    assert.match(text, /\| 2 \| 4 off, 3 on \|/);
    assert.match(text, /acquire/);
    assert.match(text, /M9/);
    assert.match(text, /left out by the rule, s a loop/);
    assert.doesNotMatch(text, /R1|on by default|kept, off|removed/);
});

test("the session: fewer interruptions, shorter waits and right poses put the option on by default", () => {
    const { lines, result } = sessionReport(WHOLE, FREEZE);
    const text = lines.join("\n");
    assert.equal(result.outcome, "on by default", text);
    assert.deepEqual(result.clauses, { R1: true, R2: true, R3: true, R4: true, R5: true });
    assert.match(text, /The rule's outcome: \*\*on by default\*\*/);
    assert.match(text, /The maintainer rules\./);
    assert.match(text, /No counted loop opens on a lock carried across the wrap\. Every loop has a common start\./);
    for (const what of [/with a second try kept/, /with one refused/, /wrong poses per 1,000/i, /would have cost/, /half a second or more/, /across the wraps/]) assert.match(text, what);
});

test("the session: a tenth of the kept frames wrong removes the option, whatever it gains", () => {
    const dir = some(TABLE.counted);
    for (const row of block("wall").filter((r) => r.arm === "on"))
        writeRun(dir, row, exportOf(row, { plan: (k, loop) => (plan(row)(k, loop) === "K" ? "X" : plan(row)(k, loop)) }));
    const { result, lines } = sessionReport(dir, FREEZE);
    assert.equal(result.clauses.R5, false);
    assert.equal(result.outcome, "removed");
    assert.match(lines.join("\n"), /wrong: wall \d+/);
});

/** The whole session with one block's runs written anew: the two arms alike, but for how a loop opens. */
function alike(clip, opens) {
    const dir = some(TABLE.counted);
    for (const row of block(clip)) {
        const loses = (k, loop) => [40, 60].some((x) => x + ((row.pair + loop) % 5) === k);
        const p = (k, loop) => opens[row.arm]?.(k, loop) ?? (k < 10 ? "L" : k === 10 ? "D" : loses(k, loop) ? "R" : loses(k - 1, loop) || loses(k - 2, loop) ? "L" : loses(k - 3, loop) ? "D" : "T");
        writeRun(dir, row, exportOf(row, { plan: p }));
    }
    return dir;
}
const zero = (r, clip) => ["interruptions", "wait", "share"].forEach((k) => assert.ok(r[k].clips[clip].d.every((x) => Math.abs(x) < 1e-9), `${k}: ${r[k].clips[clip].d}`));

test("the session: a lock carried across the wrap in one arm alone, by a kept second try or by an accepted step, moves no figure of the rule", () => {
    for (const [arm, opens, says] of [
        ["on", { on: (k) => (k === 0 ? "K" : k < 11 ? "T" : null) }, /32 counted loops open on a lock carried across the wrap \(handfar, on: 32\)/],
        ["off", { off: (k) => (k === 0 ? "A" : k < 11 ? "T" : null) }, /\(handfar, off: 32\)/],
    ]) {
        const { lines, result } = sessionReport(alike("handfar", opens), FREEZE);
        const text = lines.join("\n");
        zero(result, "handfar");
        assert.ok(result.interruptions.clips.handfar.off > 5, "the losses after the start are counted, in both");
        assert.match(text, says, arm);
        assert.match(text, /Every loop has a common start/);
    }
});

test("the seconds left out of each loop are given by arm and clip, beside what each run would leave out alone", () => {
    const text = blockReport(alike("handfar", { on: (k) => (k === 0 ? "K" : k < 11 ? "T" : null) }), "handfar", FREEZE).join("\n");
    const part = text.slice(text.indexOf("the loops' starts"));
    // 60 frames a second, one in two or in four: the eleventh frame shown is at 0.733 s.
    const cells = (re) => re.exec(part)?.slice(1).join(" | ");
    const rule = cells(/\| left out by the rule, s a loop \| (.*?) \| (.*?) \|/);
    assert.match(rule, /^(\S+ \(.*?\)) \| \1$/, "the same in the two arms: " + rule);
    assert.match(part, /\| to the run's own first detection, s a loop \| \S+ \(.*?\) \| \S+ \(.*?\) \|/);
    assert.match(part, /\| loops that open on a lock carried across the wrap \| 0 \| 32 \|/);
    assert.match(part, /\| loops in which the run never tracks \| 0 \| 0 \|/);
    const through = blockReport(alike("handfar", { on: (k) => (k === 0 ? "K" : "T") }), "handfar", FREEZE).join("\n");
    assert.match(through, /\| to the run's own first detection, s a loop \| \S+ \(.*?\) \| – \|/, "a loop tracked throughout has none, and is not the slowest");
    assert.match(through, /\| loops without a detection \| 0 \| 32 \|/);
});

test("a loop never tracked in one run is left out of both arms and named; a pair with no other loop stops the reading", () => {
    const { lines, result } = sessionReport(alike("handfar", { on: (k, loop) => (loop === 2 ? "L" : null) }), FREEZE);
    const text = lines.join("\n");
    zero(result, "handfar");
    assert.match(text, /8 loops without a common start, left out of both arms: handfar, pair 1, loop 2/);
    assert.equal(result.outcome, null, "the arm that never tracked would gain by it");
    assert.match(text, /The rule gives \*\*no outcome\*\*: .* would be \*\*/);
    assert.match(text.slice(text.indexOf("## handfar")), /\| loops in which the run never tracks \| 0 \| 8 \|/);
    assert.throws(() => blockReport(alike("handfar", { on: () => "L" }), "handfar", FREEZE), (e) => e instanceof FatalCheck && /handfar, pair 1 \(runs 33 and 34\): no loop/.test(e.message));
});

// The command.

test("the command: 0 with a report, 1 on a check that fails and nothing of an arm printed, 2 on a wrong use", () => {
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, "--manifest", manifest, ...args], { encoding: "utf8" });
    const good = run("--dir", WHOLE, "--block", "table");
    assert.equal(good.status, 0, good.stdout + good.stderr);
    const early = run("--dir", some(TABLE.counted.slice(0, 47)), "--block", "table");
    assert.deepEqual([early.status, early.stdout], [1, ""], "47 of the 48");
    assert.match(early.stderr, /no figure is read before the 48 runs have passed: run 48/);
    const dir = some(TABLE.counted);
    const e = JSON.parse(readFileSync(join(dir, `${ON.exportName}.json`), "utf8"));
    Object.assign(e.frames[300], { state: "DETECT", secondTry: null });
    // Broken on purpose, twice: in place, which its hash shows, and with a journal to match, which V11 shows.
    const refused = (re) => {
        const broken = run("--dir", dir, "--block", "table");
        assert.equal(broken.status, 1);
        assert.equal(broken.stdout, "");
        assert.match(broken.stderr, re);
    };
    writeFileSync(join(dir, `${ON.exportName}.json`), JSON.stringify(e));
    refused(/2026-12-27-321-table-2-on: the export's SHA-256 is not the one its journal holds/);
    writeRun(dir, ON, e);
    refused(/2026-12-27-321-table-2-on\.json: V11, runSummary/);
    for (const args of [[], ["--dir", dir], ["--dir", dir, "--block", "static"], ["--dir", dir, "--block", "table", "--session"], ["--dir", dir, "--checks-only"]]) assert.equal(run(...args).status, 2, args.join(" "));
});
