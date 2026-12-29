/*
 *  2026-12-27-321-analysis.mjs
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
 * M18's analysis of the tablet session (#321), as docs/benchmarks/2026-12-27-321-registration.md
 * fixes it. It reads the exports and the files beside them, writes Markdown on standard output and
 * touches nothing.
 *
 *     node docs/benchmarks/2026-12-27-321-analysis.mjs --manifest <the freeze's provenance.json> \
 *         --dir <the session's folder> <one of the three>
 *
 *     --checks-only counted|preflight|trial   every check, and no figure of an arm
 *     --block table|wall|handfar              one block's pairs
 *     --session                               the rule on the three blocks, and what is read beside it
 *
 * The last two are refused until all 48 runs have passed: no figure of an arm is read before.
 *
 * Exit 0 with a report; 1 when a check fails, with the reason on standard error and nothing on
 * standard output, or when `--checks-only` ends in FAIL, with its lines saying which run and why;
 * 2 on a wrong use. Every run is checked again here, V1 to V8, whatever the
 * driver said, and then V11: what no re-run can mend, so a failure stops the reading.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { summarizeRun } from "../../examples/js/bench-metrics.mjs";
import { stats } from "../../examples/js/bench-stats.mjs";
import { deepEqual } from "./2026-11-11-243-run-check.mjs";
import { acrossWraps, counted as forPair, figures, interruptions, judgeOf, loops, pairFigures, readJudge, stepTimes, tries } from "./2026-12-27-321-readings.mjs";
import { CLIPS, PAIRS, R1_FALL, R5_FEW, R5_WRONG, readRule, reading } from "./2026-12-27-321-rule.mjs";
import { AGAIN, FORMS, checkRun } from "./2026-12-27-321-run-check.mjs";

const SCRIPT = "2026-12-27-321-analysis.mjs";
/** The judge's file, fixed before the runs. */
export const JUDGE_SHA256 = "844ab100a7f96aad02a5a2e1deae0f0963e79c9622fdb0537e26fb222aa6f729";
const JUDGE_URL = new URL("2026-12-27-321-judge.json", import.meta.url);
const TABLE = JSON.parse(readFileSync(new URL("2026-12-27-321-session-table.json", import.meta.url), "utf8"));
/** The page's window, frames: a run longer than it would have lost its first ones. */
const WINDOW = 2000;
/** M9's exports of the two clips the sessions share, all with the option off. */
const M9 = { table: [17, 24], wall: [25, 32] };
/** Two runs of a pair further apart than this, minutes, are named: a stop fell between them. */
const APART_MIN = 10;
const RULE_FIGURES = ["interruptions", "wait", "share"];
const LABEL = { interruptions: "interruptions a minute", wait: "wait, s a minute", share: "`TRACK` share, %" };

/** A check that stops the reading. */
export class FatalCheck extends Error {}
const fatal = (why) => {
    throw new FatalCheck(why);
};
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => (xs.length === 0 ? null : sum(xs) / xs.length);
const n1 = (x, d = 2) => (x === null ? "–" : x.toFixed(d).replace(/^-(0\.?0*)$/, "$1"));
const signed = (x, d = 2) => (x > 0 ? "+" : "") + n1(x, d);
/** A figure read against a bound: six significant digits, so that it never rounds onto the bound. */
export const exact = (x) => (x > 0 ? "+" : "") + Number(x.toPrecision(6));
const row = (cells) => `| ${cells.join(" | ")} |`;
const table = (head, rows) => [row(head), row(head.map(() => "---")), ...rows.map(row), ""];

// =============================================================================================
// One run.
// =============================================================================================

/** V11: every field the readings use, on every frame; the page's own summary, recomputed from the frames. */
function v11(e, name) {
    const finite = Number.isFinite;
    if (!Array.isArray(e?.frames)) fatal(`${name}: V11, no list of frames`);
    e.frames.forEach((f, k) => {
        const lacks = (what) => fatal(`${name}: V11, frame ${k} (media ${f.mediaTimeSeconds} s): ${what}`);
        if (!finite(f.timestampMs)) lacks("timestampMs is not a number");
        if (!finite(f.mediaTimeSeconds)) lacks("mediaTimeSeconds is not a number");
        if (!finite(f.timings?.total)) lacks("timings.total is not a number");
        if (!finite(f.timings?.acquire)) lacks("timings.acquire is not a number");
        if (!finite(f.trackerTimings?.trackMs)) lacks("trackerTimings.trackMs is not a number");
        if (!["TRACK", "DETECT", "LOST"].includes(f.state)) lacks(`state ${JSON.stringify(f.state)}`);
        if (typeof f.ok !== "boolean") lacks("ok is not true or false");
        if (f.state === "TRACK" && !f.ok) lacks("a TRACK without a pose");
        if (f.ok && !(Array.isArray(f.H) && f.H.length === 9 && f.H.every(finite))) lacks("a pose whose H is not nine numbers");
        if (f.secondTry != null && (typeof f.secondTry.kept !== "boolean" || f.secondTry.kept !== (f.state === "TRACK"))) lacks(`secondTry ${JSON.stringify(f.secondTry)} on a ${f.state}`);
    });
    for (const at of ["startedAtIso", "endedAtIso"]) if (!finite(Date.parse(e.run?.[at]))) fatal(`${name}: V11, run.${at} is not a time`);
    const again = JSON.parse(JSON.stringify(summarizeRun(e.frames, { clipDurationS: e.clipDurationS, loops: e.loops, path: "sync", jobs: [], accounting: null })));
    const keys = [...new Set([...Object.keys(again), ...Object.keys(e.runSummary ?? {})])];
    const differs = keys.find((k) => !deepEqual(again[k], e.runSummary?.[k]));
    if (differs !== undefined) fatal(`${name}: V11, runSummary.${differs} recomputed from the frames is not the recorded one`);
}

/** The run's figures, times and judged poses. The static clip has no judge, and its poses are not read. */
export function derive(e, r, judge, name = `${r.exportName}.json`) {
    v11(e, name);
    const says = judgeOf(judge);
    const judged = judge.clips[r.clip] !== undefined;
    const counted = loops(e).flat();
    const accepted = !judged
        ? []
        : counted
              .filter((f) => f.state === "TRACK")
              .map((f) => {
                  try {
                      return { ...says(r.clip, f.mediaTimeSeconds, f.H), clip: r.clip, run: r.run, inliers: f.numInliers, kept: f.secondTry?.kept === true };
                  } catch (err) {
                      return fatal(`${name}: V11, frame ${f.index} (media ${f.mediaTimeSeconds} s): the judge cannot read it: ${err.message}`);
                  }
              });
    return {
        row: r,
        name,
        frames: e.frames.length,
        /** The run alone. The rule's figures are its pair's. */
        figures: figures(e),
        forPair: forPair(e),
        acrossWraps: acrossWraps(e).length,
        minutes: (e.loops.loopCount * e.clipDurationS) / 60,
        interruptionMs: interruptions(e).map((w) => w.ms),
        steps: stepTimes(e),
        acquire: counted.map((f) => f.timings.acquire),
        tries: tries(e).run,
        accepted,
        kept: accepted.filter((a) => a.kept),
        lostVisibility: e.run.lostVisibility,
        from: Date.parse(e.run.startedAtIso),
        to: Date.parse(e.run.endedAtIso),
    };
}

/** The clip frames with a kept second try: each once, wrong if any pose kept on it is. Every frame of the clips has an estimate. */
export function keptFrames(kept) {
    const at = new Map();
    for (const { clip, frame, wrong } of kept) at.set(`${clip} ${frame}`, (at.get(`${clip} ${frame}`) ?? false) || wrong);
    const frames = [...at].filter(([, wrong]) => wrong).map(([key]) => key);
    return { judged: at.size, wrong: frames.length, frames };
}

/**
 * The export that stands for a row's run: its one export, or its second attempt when the first
 * failed. `first` says how the first failed, null when it is the one that stands. An attempt stands
 * when the driver's journal beside it ends in `valid`, when the export is still the one it pulled,
 * and when the run check, made again here, passes. An export that is no longer the one its journal
 * holds stops the reading, with a second attempt beside it or without: it changed on the PC.
 */
export function pick(dir, r, freeze, form) {
    const at = (attempt) => {
        const stem = join(dir, r.exportName + (attempt === 2 ? AGAIN : ""));
        const path = `${stem}.json`;
        const steps = existsSync(`${stem}.steps.txt`) ? readFileSync(`${stem}.steps.txt`, "utf8").trimEnd().split("\n") : null;
        const last = steps?.at(-1).replace(/^\S+ /, "") ?? null;
        if (!existsSync(path)) return { attempt, path, e: null, why: `no export${last === null ? "" : ` (${last})`}`, trace: last !== null };
        const text = readFileSync(path);
        const pulled = steps?.map((l) => / pulled \S+ ([0-9a-f]{64})$/.exec(l)?.[1]).find(Boolean);
        if (pulled && pulled !== createHash("sha256").update(text).digest("hex")) fatal(`run ${r.run}, ${basename(stem)}: the export's SHA-256 is not the one its journal holds`);
        let e;
        try {
            e = JSON.parse(text);
        } catch (err) {
            return { attempt, path, e: null, why: `not JSON: ${err.message}`, trace: true };
        }
        const failed = checkRun({ e, exportPath: path, freeze, form }).filter(([, why]) => why.length > 0);
        const held = last === null ? "the driver's journal (.steps.txt) is missing" : last !== "valid" ? last : pulled ? null : "the driver's journal holds no SHA-256 of the export";
        return { attempt, path, e, why: [...failed.map(([rule, why]) => `${rule}: ${why.join("; ")}`), ...(held === null ? [] : [held])].join("; ") || null, trace: true };
    };
    const who = `run ${r.run}, ${r.exportName}`;
    const [one, two] = [at(1), at(2)];
    if (one.why === null) {
        if (two.trace || two.e) fatal(`${who}: the first attempt passed, and there is a second attempt`);
        return { ...one, first: null };
    }
    if (two.e === null) fatal(`${who}: ${one.why}${two.trace ? `; the second attempt: ${two.why}` : ""}`);
    if (!one.trace) fatal(`${who}: a second attempt, and no trace of the first`);
    if (two.why !== null) fatal(`${who}: the second attempt failed as well: ${two.why}`);
    return { ...two, first: one.why };
}

const theJudge = () => {
    const got = createHash("sha256").update(readFileSync(JUDGE_URL)).digest("hex");
    if (got !== JUDGE_SHA256) fatal(`the judge's file has SHA-256 ${got}, not ${JUDGE_SHA256}`);
    return readJudge();
};

// =============================================================================================
// Checks only.
// =============================================================================================

/** Every check on a form's runs, with no figure of an arm: `{ lines, ok }`. */
export function checksOnly(dir, rows, freeze, form) {
    const judge = theJudge();
    const lines = [`# ${SCRIPT}, checks only: ${rows.length} ${form} runs, freeze head ${freeze.head}`, ""];
    let ok = true;
    for (const r of rows) {
        const p = pick(dir, r, freeze, form);
        const d = derive(p.e, r, judge);
        const yes = (n) => (n > 0 ? "yes" : "NO");
        const fits = d.frames < WINDOW;
        // Whether second tries fire is the pre-flight's question; on a counted run it is a result, and is not read here.
        const asked = form === "preflight" && r.arm === "on";
        const second = asked ? `; second tries ran: ${yes(d.tries)}; kept: ${yes(d.kept.length)}` : form === "preflight" ? "; second tries: none, as the off arm must" : "";
        if (!fits || (asked && (d.tries === 0 || d.kept.length === 0))) ok = false;
        lines.push(`- ${r.exportName}: V1 to V8 pass, V11 passes; ${d.frames} frames of the window's ${WINDOW}${fits ? "" : ", WHICH IT FILLS"}; every field the analysis reads is there${second}${p.first === null ? "" : `; second attempt, the first: ${p.first}`}`);
    }
    return { lines: [...lines, "", ok ? "checks only: PASS" : "checks only: FAIL"], ok };
}

// =============================================================================================
// A block, and what is read beside the rule.
// =============================================================================================

/** The sixteen runs of a clip's block, each whole, in order. */
function readBlock(dir, clip, freeze, judge) {
    return TABLE.counted
        .filter((r) => r.clip === clip)
        .map((r) => {
            const p = pick(dir, r, freeze, "counted");
            return { ...derive(p.e, r, judge), first: p.first };
        });
}
/** The three blocks, by clip. A block alone asks for them too: no figure of an arm is read before the 48th run has passed. */
function readBlocks(dir, freeze, judge) {
    try {
        return Object.fromEntries(CLIPS.map((c) => [c, readBlock(dir, c, freeze, judge)]));
    } catch (err) {
        if (!(err instanceof FatalCheck)) throw err;
        return fatal(`no figure is read before the 48 runs have passed: ${err.message}`);
    }
}
const armOf = (runs, arm) => runs.filter((r) => r.row.arm === arm);
/** A clip's eight pairs: the two runs, and `read`, the rule's figures of the two together. */
const pairsOf = (runs) =>
    Array.from({ length: PAIRS }, (_, i) => {
        const p = Object.fromEntries(runs.filter((r) => r.row.pair === i + 1).map((r) => [r.row.arm, r]));
        try {
            return { ...p, read: pairFigures(p.off.forPair, p.on.forPair) };
        } catch (err) {
            if (!(err instanceof RangeError)) throw err;
            return fatal(`${p.off.row.clip}, pair ${i + 1} (runs ${[p.off.row.run, p.on.row.run].sort((a, b) => a - b).join(" and ")}): ${err.message}`);
        }
    });
const forRule = (pairs, key) => pairs.map((p) => ({ off: p.read.off[key], on: p.read.on[key] }));
/** The same figure of each run alone, from its own first detections: beside the rule, never its reading. */
const alone = (pairs, key) => pairs.map((p) => ({ off: p.off.figures[key], on: p.on.figures[key] }));

/** M9's eight runs of a clip, the option off: the same readings. */
function m9(clip) {
    const [from, to] = M9[clip];
    return Array.from({ length: to - from + 1 }, (_, i) => {
        const e = JSON.parse(readFileSync(new URL(`2026-11-12-tab9-m9-${clip}-${from + i}.json`, import.meta.url), "utf8"));
        return { figures: figures(e), acquire: loops(e).flatMap((l) => l.map((f) => f.timings.acquire)), step: stepTimes(e).without };
    });
}

function pairsTable(clip, runs) {
    return table(
        ["pair", "runs", ...RULE_FIGURES.map((k) => `${LABEL[k]}: off, on, difference`)],
        pairsOf(runs).map((p, i) => [
            i + 1,
            `${p.off.row.run} off, ${p.on.row.run} on`,
            ...RULE_FIGURES.map((k) => `${n1(p.read.off[k])}, ${n1(p.read.on[k])}, ${signed(p.read.on[k] - p.read.off[k])}`),
        ]),
    );
}

/** How the loops of a block begin, by arm: what the rule leaves out of each, and what each run alone would. */
function startsTable(runs) {
    const pairs = pairsOf(runs);
    const D = runs[0].forPair.clipDurationS;
    const spread = (xs) => (xs.length === 0 ? "–" : `${n1(mean(xs))} (${n1(Math.min(...xs))} to ${n1(Math.max(...xs))})`);
    const arms = ["off", "on"];
    const total = (f) => arms.map((arm) => sum(armOf(runs, arm).map(f)));
    return table(
        ["the loops' starts, mean (least to most)", "off", "on"],
        [
            ["left out by the rule, s a loop", ...arms.map((arm) => spread(pairs.flatMap((p) => p.read.starts.map((s) => s?.[arm] ?? D))))],
            ["to the run's own first detection, s a loop", ...arms.map((arm) => spread(armOf(runs, arm).flatMap((r) => r.figures.firstDetections.filter((t) => t !== null))))],
            ["loops without a detection", ...total((r) => r.figures.loopsWithoutDetection)],
            ["loops that open on a lock carried across the wrap", ...total((r) => r.acrossWraps)],
            ["loops in which the run never tracks", ...total((r) => r.figures.loopsWithoutTrack)],
            ["`TRACK` share of every counted frame, %", ...arms.map((arm) => n1(mean(armOf(runs, arm).map((r) => r.figures.share))))],
        ],
    );
}

/** What is read beside the rule, for one block. No verdict comes from it. */
function beside(clip, runs) {
    const [off, on] = [armOf(runs, "off"), armOf(runs, "on")];
    const all = (xs, f) => xs.flatMap(f);
    const times = (xs) => {
        const s = stats(xs);
        return [s.n, n1(s.p50, 1), n1(s.p95, 1)];
    };
    const minutes = (xs) => sum(xs.map((r) => r.minutes));
    const rate = (xs, f) => n1(sum(xs.map(f)) / minutes(xs));
    const lost = mean(all(off, (r) => r.interruptionMs));
    const wrong = (runs2, what) => {
        const seen = all(runs2, (r) => r.accepted);
        const bad = seen.filter((a) => a.wrong);
        const per = seen.length === 0 ? null : (1000 * bad.length) / seen.length;
        const at = new Map();
        for (const b of bad) at.set(b.frame, [...(at.get(b.frame) ?? []), b]);
        const where = [...at].sort(([a], [b]) => a - b).map(([f, xs]) => `${f} (${xs.length}×, up to ${n1(Math.max(...xs.map((x) => x.px)), 1)} px${xs.some((x) => x.kept) ? ", a second try's" : ""})`);
        return [what, seen.length, bad.length, n1(per), where.join(", ") || "none"];
    };
    const lines = [
        ...startsTable(runs),
        `The step's time, ms, on the frames that ran one. \`trackStepMs\` in the export adds the two steps up where there is a second one.`,
        "",
        ...table(
            ["frames", "n", "p50", "p95"],
            [
                ["off arm", ...times(all(off, (r) => r.steps.without))],
                ["on arm, without a second try", ...times(all(on, (r) => r.steps.without))],
                ["on arm, with a second try kept", ...times(all(on, (r) => r.steps.kept))],
                ["on arm, with one refused", ...times(all(on, (r) => r.steps.refused))],
            ],
        ),
        `Second tries a minute: ${rate(on, (r) => r.tries)} run, ${rate(on, (r) => r.kept.length)} kept. An interruption of the off arm lasts ${n1(lost === null ? null : lost, 0)} ms on average, so the frames kept would have cost ${n1(lost === null ? null : (lost * sum(on.map((r) => r.kept.length))) / 1000 / minutes(on))} s a minute.`,
        "",
        ...table(
            ["mean of eight runs, each alone", "off", "on"],
            [
                ["interruptions of half a second or more, a minute", ...[off, on].map((x) => n1(mean(x.map((r) => r.figures.beside.longInterruptions))))],
                ["waits of half a second or more, a minute", ...[off, on].map((x) => n1(mean(x.map((r) => r.figures.beside.longWaits))))],
                ["their time, s a minute", ...[off, on].map((x) => n1(mean(x.map((r) => r.figures.beside.longWait))))],
                ["interruptions a minute, the wraps' counted", ...[off, on].map((x) => n1(mean(x.map((r) => r.figures.beside.interruptionsWithWraps))))],
                ["wait across the wraps, s a minute", ...[off, on].map((x) => n1(mean(x.map((r) => r.figures.beside.waitAcrossWraps))))],
            ],
        ),
        "Wrong poses per 1,000 accepted steps:",
        "",
        ...table(["arm", "accepted", "wrong", "per 1,000", "clip frames"], [wrong(off, "off"), wrong(on, "on")]),
        `In run order: \`acquire\` p50, ms: ${runs.map((r) => n1(stats(r.acquire).p50, 1)).join(", ")}. The step's p50 without a second try, ms: ${runs.map((r) => n1(stats(r.steps.without).p50, 1)).join(", ")}.`,
        "",
    ];
    if (M9[clip]) {
        const old = m9(clip);
        lines.push(
            "The off arm beside M9's eight runs of the same clip, each run alone, means of eight. The build differs; the registration says in what.",
            "",
            ...table(
                ["", ...RULE_FIGURES.map((k) => LABEL[k]), "`acquire` p50, ms", "step p50, ms"],
                [
                    ["M9", ...RULE_FIGURES.map((k) => n1(mean(old.map((r) => r.figures[k])))), n1(mean(old.map((r) => stats(r.acquire).p50)), 1), n1(mean(old.map((r) => stats(r.step).p50)), 1)],
                    ["M18, off", ...RULE_FIGURES.map((k) => n1(mean(off.map((r) => r.figures[k])))), n1(mean(off.map((r) => stats(r.acquire).p50)), 1), n1(mean(off.map((r) => stats(r.steps.without).p50)), 1)],
                ],
            ),
        );
    }
    const notes = [
        ...runs.filter((r) => r.first !== null).map((r) => `run ${r.row.run} is a second attempt; the first: ${r.first}`),
        ...runs.filter((r) => r.lostVisibility !== false).map((r) => `run ${r.row.run}: the page was hidden while it ran`),
        ...pairsOf(runs).flatMap((p, i) => {
            const [a, b] = [p.off, p.on].sort((x, y) => x.from - y.from);
            const apart = (b.from - a.to) / 60000;
            return apart > APART_MIN ? [`pair ${i + 1}: ${n1(apart, 0)} minutes between its two runs`] : [];
        }),
    ];
    return [...lines, notes.length === 0 ? "No second attempt, no hidden page, no pair apart." : `To know: ${notes.join("; ")}.`, ""];
}

/** One block's report, once the whole session has passed. */
export function blockReport(dir, clip, freeze) {
    const runs = readBlocks(dir, freeze, theJudge())[clip];
    return [`# M18, block ${clip}: ${runs.length} runs, freeze head ${freeze.head}`, "", "Every run passes V1 to V8 and V11.", "", ...pairsTable(clip, runs), ...beside(clip, runs)];
}

// =============================================================================================
// The session.
// =============================================================================================

/** The rule on the whole session: `{ lines, result }`. */
export function sessionReport(dir, freeze) {
    const judge = theJudge();
    const blocks = readBlocks(dir, freeze, judge);
    const kept = keptFrames(Object.values(blocks).flatMap((runs) => runs.flatMap((r) => r.kept)));
    const pairs = Object.fromEntries(CLIPS.map((c) => [c, pairsOf(blocks[c])]));
    const by = (of, key) => Object.fromEntries(CLIPS.map((c) => [c, of(pairs[c], key)]));
    const band = (r) => `${signed(r.mean)} (${signed(r.lo)} to ${signed(r.hi)})`;
    const opened = CLIPS.flatMap((c) => ["off", "on"].map((arm) => ({ what: `${c}, ${arm}`, n: sum(armOf(blocks[c], arm).map((r) => r.acrossWraps)) }))).filter((x) => x.n > 0);
    const apart = CLIPS.flatMap((c) => pairs[c].flatMap((p, i) => p.read.starts.flatMap((x, k) => (x === null ? [`${c}, pair ${i + 1}, loop ${p.off.forPair.loops[k][0].loop}`] : []))));
    const result = readRule({ interruptions: by(forRule, "interruptions"), wait: by(forRule, "wait"), share: by(forRule, "share"), tries: kept, apart: apart.length });
    /** As `band`, for an interval read against 0. */
    const bound = (r) => `${exact(r.mean)} (${exact(r.lo)} to ${exact(r.hi)})`;
    const wraps = [
        opened.length === 0 ? "No counted loop opens on a lock carried across the wrap." : `${sum(opened.map((x) => x.n))} counted loops open on a lock carried across the wrap (${opened.map((x) => `${x.what}: ${x.n}`).join("; ")}).`,
        apart.length === 0 ? "Every loop has a common start." : `${apart.length} loops without a common start, left out of both arms: ${apart.join("; ")}.`,
    ].join(" ");
    const { R1, R2, R3, R4, R5 } = result.clauses;
    const I = result.interruptions;
    const says = (ok) => (ok ? "holds" : "**fails**");
    const lines = [
        `# M18's tablet session: 48 runs, freeze head ${freeze.head}`,
        "",
        "Every run passes V1 to V8 and V11. Differences are on − off, with their 95% intervals.",
        "",
        ...table(
            ["figure", ...CLIPS, "the three clips", "off arm", "degrees of freedom"],
            RULE_FIGURES.map((k) => [LABEL[k], ...CLIPS.map((c) => band(result[k].clips[c])), `**${band(result[k])}**`, n1(result[k].off), n1(result[k].nu, 1)]),
        ),
        ...table(
            ["condition", "", "read"],
            [
                [`R1, interruptions fall by ${100 * R1_FALL}% or more, the interval below 0`, says(R1), I.relative === null ? "the off arm has no interruption" : `${exact(100 * I.relative)}%; ${bound(I)}`],
                ["R2, the wait's interval below 0", says(R2), bound(result.wait)],
                ["R3, the `TRACK` share does not fall", says(R3), exact(result.share.mean)],
                ["R4, no clip's wait interval above 0", says(R4), `${result.worseClips.join(", ") || "none"}; lower ends: ${CLIPS.map((c) => `${c} ${exact(result.wait.clips[c].lo)}`).join(", ")}`],
                [`R5, at most ${100 * R5_WRONG}% of the kept clip frames wrong, none if fewer than ${R5_FEW}`, says(R5), result.nothingToJudge ? "no second try was kept: nothing to judge" : `${kept.wrong} of ${kept.judged}${kept.wrong > 0 ? `, wrong: ${kept.frames.join(", ")}` : ""}`],
            ],
        ),
        result.outcome === null
            ? `The rule gives **no outcome**: in ${apart.length} loops the two runs never track at one time, and an arm that failed to lock there would gain by it. Without those loops it would be **${result.would}**. The maintainer rules.`
            : `The rule's outcome: **${result.outcome}**. The maintainer rules.`,
        "",
        wraps,
        "",
        "# Read beside the rule, never part of it",
        "",
        "Each run alone: the interruptions and the wait of every loop from its own first detection, the share of every counted frame. Where a lock crosses the wrap this leaves out of the first two that run's first loss and all before it, in that run alone.",
        "",
        ...table(["figure", ...CLIPS, "the three clips"], RULE_FIGURES.map((k) => { const r = reading(by(alone, k)); return [LABEL[k], ...CLIPS.map((c) => band(r.clips[c])), band(r)]; })),
        ...CLIPS.flatMap((c) => [`## ${c}`, "", ...pairsTable(c, blocks[c]), ...beside(c, blocks[c])]),
    ];
    return { lines, result };
}

function main(argv) {
    const usage = (why) => {
        process.stderr.write(`${SCRIPT}: ${why}\nusage: node docs/benchmarks/${SCRIPT} --manifest <provenance.json> --dir <folder> (--checks-only ${FORMS.join("|")} | --block ${CLIPS.join("|")} | --session)\n`);
        process.exit(2);
    };
    const got = {};
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--session") got["--session"] = true;
        else if (["--manifest", "--dir", "--checks-only", "--block"].includes(argv[i])) {
            const flag = argv[i];
            got[flag] = argv[++i] ?? usage(`${flag} needs a value`);
        } else usage(`${argv[i]}: no such option`);
    }
    if (!got["--manifest"] || !got["--dir"]) usage("--manifest and --dir are required");
    if (["--session", "--block", "--checks-only"].filter((k) => k in got).length !== 1) usage("one of --checks-only, --block and --session");
    if (got["--block"] && !CLIPS.includes(got["--block"])) usage(`--block ${got["--block"]}: not one of ${CLIPS.join(", ")}`);
    if (got["--checks-only"] && !FORMS.includes(got["--checks-only"])) usage(`--checks-only ${got["--checks-only"]}: not one of ${FORMS.join(", ")}`);
    let freeze;
    try {
        freeze = JSON.parse(readFileSync(got["--manifest"], "utf8"));
    } catch (err) {
        usage(`cannot read the manifest: ${err.message}`);
    }
    try {
        const form = got["--checks-only"];
        const { lines, ok = true } = form
            ? checksOnly(got["--dir"], TABLE[form], freeze, form)
            : got["--block"]
              ? { lines: blockReport(got["--dir"], got["--block"], freeze) }
              : sessionReport(got["--dir"], freeze);
        process.stdout.write(`${lines.join("\n")}\n`);
        process.exitCode = ok ? 0 : 1;
    } catch (err) {
        if (!(err instanceof FatalCheck)) throw err;
        process.stderr.write(`${SCRIPT}: ${err.message}\n`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main(process.argv.slice(2));
