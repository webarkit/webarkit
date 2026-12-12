/*
 *  2026-12-10-290-stage1-analysis.mjs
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
 * #290, M13's Stage 1: the figures and the stop conditions, from `2026-12-10-290-stage1-forms.mjs`'s
 * and `2026-12-10-290-stage1-sweep.mjs`'s outputs. The definitions are the probe file's
 * (`2026-12-10-290-m13-stage1-probe.md`, its registration); each constant here is one of them.
 *
 *     node docs/benchmarks/2026-12-10-290-stage1-analysis.mjs --self-test
 *     node docs/benchmarks/2026-12-10-290-stage1-analysis.mjs identity --runs <dir>
 *     node docs/benchmarks/2026-12-10-290-stage1-analysis.mjs q1 --forms <dir>
 *     node docs/benchmarks/2026-12-10-290-stage1-analysis.mjs sweep --sweep <dir>
 *     node docs/benchmarks/2026-12-10-290-stage1-analysis.mjs cells --forms <dir> --sweep <dir> [--reading four|three] [--merge <clips identity found identical>]
 *
 * `<forms>` is one forms output directory (bench or source frames); `<sweep>` the sweep's.
 */

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { signTest } from "./2026-11-14-272-stage1-analysis.mjs";
import { beyond, threeCornerMean } from "./2026-11-28-280-stage1-analysis.mjs";
import { FORMS, SHIPPED_EQUIVALENTS, responds, rho } from "./2026-12-10-290-stage1-forms.mjs";

// --- the registered constants ------------------------------------------------------------------

export const GROSS_MARGIN = 10;
/** M12's second lesson: a form is excluded on wrong locks only past this excess. */
export const WRONG_EXCESS_MOMENTS = 2;
export const WRONG_FAR_PX = 15;
export const VOID_EVENTS = 6;
export const ALPHA = 0.05;
export const SIZE_EDGES = [110, 130, 150, 165, 175, 185];
export const POSITION_EDGES = [50, 120];
export const MATCH_MIN_FRAMES = 30;
export const BOOT = 2000;
export const BOOT_SEED = 290;
export const DECIDING = ["fast", "fast-locked", "distance", "edge"];
export const CONTROLS = ["table", "wall"];
export const Q1_SCHEDULE = "every";

function fail(why) {
    console.error(`290-stage1-analysis: ${why}`);
    process.exit(1);
}
const f = (x, d = 3) => (x === null || x === undefined || Number.isNaN(x) ? "n/a" : Number(x).toFixed(d));

// --- pure definitions --------------------------------------------------------------------------

export function mulberry32(a) {
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export const bin = (x, edges) => edges.filter((e) => x >= e).length;
export function ranks(a) {
    const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array(a.length);
    for (let i = 0; i < idx.length; ) {
        let j = i;
        while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
        for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
        i = j + 1;
    }
    return r;
}
export function spearman(x, y) {
    if (x.length < 3) return NaN;
    const rx = ranks(x);
    const ry = ranks(y);
    const m = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const mx = m(rx);
    const my = m(ry);
    let n = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < rx.length; i++) {
        n += (rx[i] - mx) * (ry[i] - my);
        dx += (rx[i] - mx) ** 2;
        dy += (ry[i] - my) ** 2;
    }
    return n / Math.sqrt(dx * dy);
}
export function median(a) {
    const s = [...a].sort((p, q) => p - q);
    const n = s.length;
    return n === 0 ? NaN : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
const quant = (s, q) => s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
/** Percentile interval of `stat` over cluster resamples: `groups` is an array of row arrays (one per distinct clip frame). */
export function bootstrap(groupsList, stat, rng, n = BOOT, onReplicate = null) {
    const vals = [];
    for (let b = 0; b < n; b++) {
        const res = groupsList.map((groups) => {
            const out = [];
            for (let i = 0; i < groups.length; i++) out.push(...groups[Math.floor(rng() * groups.length)]);
            return out;
        });
        if (onReplicate) onReplicate(res);
        const v = stat(...res);
        if (Number.isFinite(v)) vals.push(v);
    }
    vals.sort((p, q) => p - q);
    return vals.length ? [quant(vals, 0.025), quant(vals, 0.975)] : [NaN, NaN];
}
const byFrame = (rows) => [...rows.reduce((m, r) => m.set(r.clipFrame, [...(m.get(r.clipFrame) || []), r]), new Map()).values()];

/** The size bins with at least MATCH_MIN_FRAMES distinct frames on both clips. */
export function matchedBins(edgeRows, distRows) {
    const out = [];
    for (let b = 0; b <= SIZE_EDGES.length; b++) {
        const fr = (rows) => new Set(rows.filter((r) => r.sizeBin === b).map((r) => r.clipFrame)).size;
        if (fr(edgeRows) >= MATCH_MIN_FRAMES && fr(distRows) >= MATCH_MIN_FRAMES) out.push(b);
    }
    return out;
}
/**
 * The position statistic: the mean over matched size bins of median RMS edge − median RMS distance.
 * `bins` fixes the bin set; the bootstrap passes the point estimate's (Qodo on b1efcc7, finding 2), so
 * every replicate measures the same statistic. A bin empty in a replicate gives NaN, and the
 * replicate is dropped and counted.
 */
export function positionStat(edgeRows, distRows, bins = matchedBins(edgeRows, distRows)) {
    const diffs = bins.map((b) => median(edgeRows.filter((r) => r.sizeBin === b).map((r) => r.rms)) - median(distRows.filter((r) => r.sizeBin === b).map((r) => r.rms)));
    return { bins: bins.length, set: bins, value: diffs.length ? diffs.reduce((s, v) => s + v, 0) / diffs.length : NaN };
}
/** Question 1's reading, registered: from the two size intervals and the position interval. */
export function q1Reading(sizeDistance, sizeEdge, position, positionBins) {
    const size = (ci) => ci[1] < 0;
    const noSize = (ci) => ci[0] <= 0 && ci[1] >= 0;
    if (positionBins < 2) return size(sizeDistance) && size(sizeEdge) ? "size (position cannot be read)" : "unresolved (position cannot be read)";
    const pos = position[0] > 0;
    const noPos = position[0] <= 0 && position[1] >= 0;
    const sizeBoth = size(sizeDistance) && size(sizeEdge);
    if (sizeBoth && noPos) return "size";
    if (sizeBoth && pos) return "both";
    if (pos && (noSize(sizeDistance) || noSize(sizeEdge))) return "edge position";
    if (noSize(sizeDistance) && noSize(sizeEdge) && noPos) return "neither";
    return "unresolved";
}

const asOut = (kept, x) => ({ kept, reference: x.distance === null || x.distance === undefined ? { distance: null } : { distance: x.distance, beyondMargin: x.beyondMargin, cornerDistances: x.cornerDistances } });
/** A discordant event's class (#287's): wrong, win, tie, censored. */
export function classify(ev, margin = GROSS_MARGIN, reading = "four") {
    const outs = [asOut(true, ev.paired), ...ev.steps.filter((s) => s.kept).map((s) => asOut(true, s))];
    if (outs.some((o) => beyond(o, margin, reading))) return "wrong";
    return { lasted: "win", lost: "tie", censored: "censored" }[ev.outcome] ?? fail(`outcome ${ev.outcome}`);
}
/** The largest distance, in the reading in use, among an event's kept outputs on accepted frames (Qodo on b1efcc7, finding 5). */
export const readingDistance = (x, reading = "four") => (x.distance === null || x.distance === undefined ? 0 : reading === "three" ? threeCornerMean(x.cornerDistances) : x.distance);
export const farthest = (ev, reading = "four") => Math.max(0, ...[ev.paired, ...ev.steps.filter((s) => s.kept)].map((x) => readingDistance(x, reading)));

/** One cell's reading on paired events and on distinct clip moments. `events`: `{ arm: "form"|"shipped", cls, clipFrame, far }`. */
export function cellReading(events) {
    const n = (arm, cls) => events.filter((e) => e.arm === arm && e.cls === cls).length;
    const fw = n("form", "win");
    const sw = n("shipped", "win");
    const p = signTest(fw, sw);
    const voidBy = events.length < VOID_EVENTS ? "events" : fw + sw < VOID_EVENTS ? "wins" : null;
    const mom = (arm, cls) => new Set(events.filter((e) => e.arm === arm && e.cls === cls).map((e) => e.clipFrame)).size;
    const fm = mom("form", "win");
    const sm = mom("shipped", "win");
    const pm = signTest(fm, sm);
    const moments = new Set(events.map((e) => e.clipFrame)).size;
    const voidMoments = moments < VOID_EVENTS ? "moments" : fm + sm < VOID_EVENTS ? "frames" : null;
    const wrongMoments = [mom("form", "wrong"), mom("shipped", "wrong")];
    const farWrong = events.filter((e) => e.arm === "form" && e.cls === "wrong" && e.far > WRONG_FAR_PX).length;
    return {
        events: events.length, moments, formWins: fw, shippedWins: sw, p, voidBy,
        moves: voidBy === null && fw > sw && p < ALPHA, movesDown: voidBy === null && sw > fw && p < ALPHA,
        formMoments: fm, shippedMoments: sm, pMoments: pm, voidMoments,
        movesMoments: voidMoments === null && fm > sm && pm < ALPHA, movesDownMoments: voidMoments === null && sm > fm && pm < ALPHA,
        ties: [n("form", "tie"), n("shipped", "tie")], wrong: [n("form", "wrong"), n("shipped", "wrong")], wrongMoments, censored: [n("form", "censored"), n("shipped", "censored")],
        excessWrong: wrongMoments[0] - wrongMoments[1] >= WRONG_EXCESS_MOMENTS || farWrong > 0,
    };
}
/** Whether a form value separates on a sweep target's tally: refuses every gross fit and no right fit. */
export const separates = (t) => t.grossKept === 0 && t.rightRefused === 0;

/** The stop conditions 3–5 for one separating form value, from its cells (`{ clip, reading }`). */
export function conditions(cells) {
    const dec = cells.filter((c) => DECIDING.includes(c.clip));
    const ctl = cells.filter((c) => CONTROLS.includes(c.clip));
    const allVoid = dec.every((c) => c.reading.voidBy || c.reading.voidMoments);
    return {
        allVoid,
        keepsMore: dec.some((c) => c.reading.moves && c.reading.movesMoments) && !dec.some((c) => c.reading.movesDown || c.reading.movesDownMoments),
        moreWrong: dec.some((c) => c.reading.excessWrong),
        controlAgainst: ctl.some((c) => c.reading.movesDown),
    };
}

// --- inputs ------------------------------------------------------------------------------------

function arg(name, fallback) {
    const i = process.argv.indexOf(name);
    if (i < 0) return fallback;
    const v = process.argv[i + 1];
    if (v === undefined || v.startsWith("--")) fail(`${name} needs a value`);
    return v;
}
function readJsonl(p) {
    if (!existsSync(p)) fail(`${p} missing`);
    const lines = readFileSync(p, "utf8").split("\n").filter(Boolean);
    return { head: JSON.parse(lines[0]), rows: lines.slice(1).map((l) => JSON.parse(l)) };
}
function checkHead(head, kind) {
    if (head.kind !== kind) fail(`${kind}: header kind ${head.kind}`);
    if (head.trial || head.clean === false) process.stderr.write(`note: ${kind} input is a trial or from a dirty tree: NOT FOR THE RECORD\n`);
    if (kind === "290-stage1-forms" && head.parameters.grossMargin !== GROSS_MARGIN) fail(`gross margin ${head.parameters.grossMargin}, registered ${GROSS_MARGIN}`);
}
const counted = (r) => !r.repeats && !r.spanWrap;

// --- modes -------------------------------------------------------------------------------------

export const resultOf = ({ trackerTimings, ...rest }) => rest;
export const IDENTITY_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Refuses unless every clip has all eight registered seeds for both device schedules (Qodo on b1efcc7, finding 7). */
export function identityRefusal(names) {
    const have = new Map();
    for (const n of names) {
        const m = /^run-(.*)-none-s(\d+)-(device-15|device-25)\.json$/.exec(n);
        if (m) (have.get(m[1]) ?? have.set(m[1], new Set()).get(m[1])).add(`${m[3]}|${m[2]}`);
    }
    if (!have.size) return "no device runs";
    for (const [clip, s] of have) for (const sch of ["device-15", "device-25"]) for (const seed of IDENTITY_SEEDS) if (!s.has(`${sch}|${seed}`)) return `${clip}: ${sch} seed ${seed} missing`;
    return null;
}
function identityMode() {
    const dir = arg("--runs", null) ?? fail("identity needs --runs");
    const names = readdirSync(dir);
    const why = identityRefusal(names);
    if (why) fail(`identity: ${why}; a merge is recommended only on all ${IDENTITY_SEEDS.length} registered seeds of both schedules`);
    const files = names.filter((n) => /^run-.*-none-s\d+-device-15\.json$/.test(n));
    const byClip = {};
    for (const n of files) {
        const clip = /^run-(.*)-none-s\d+-device-15\.json$/.exec(n)[1];
        const a = JSON.parse(readFileSync(join(dir, n), "utf8"));
        const b = JSON.parse(readFileSync(join(dir, n.replace("device-15", "device-25")), "utf8"));
        // `trackerTimings` is the tracker's wall-clock timing on this machine, not a result: left out (corrected after the registration, the probe file says why).
        const same = JSON.stringify([a.frames.map(resultOf), a.steps]) === JSON.stringify([b.frames.map(resultOf), b.steps]);
        (byClip[clip] ??= []).push(same);
    }
    for (const [clip, s] of Object.entries(byClip)) console.log(`${clip}: device-15 and device-25 identical on ${s.filter(Boolean).length} of ${s.length} seeds -> ${s.every(Boolean) ? "one device cell (modelled)" : "two device cells (modelled)"}`);
}

function q1Mode() {
    const { head, rows } = readJsonl(join(arg("--forms", null) ?? fail("q1 needs --forms"), "states.jsonl"));
    checkHead(head, "290-stage1-forms");
    const rng = mulberry32(BOOT_SEED);
    const sel = (clip, schedule = Q1_SCHEDULE) =>
        rows
            .filter((r) => r.clip === clip && r.schedule === schedule && counted(r) && r.reference.status === "accepted" && (r.shipped.ok || r.shipped.loss === "poor-fit"))
            .map((r) => ({ clipFrame: r.clipFrame, rms: r.shipped.rms, width: r.reference.width, rightEdge: r.reference.rightEdge, sizeBin: bin(r.reference.width, SIZE_EDGES), posBin: bin(r.reference.rightEdge, POSITION_EDGES), kept: r.shipped.ok }));
    const sp = (rs) => spearman(rs.map((r) => r.width), rs.map((r) => r.rms));
    console.log(`Question 1, schedule ${Q1_SCHEDULE}: the shipped fit's RMS against the reference's TL-TR width (counted held steps, kept or poor-fit, reference accepted). Spearman's rho, 95% bootstrap over distinct clip frames (${BOOT}, mulberry32(${BOOT_SEED})).`);
    const ci = {};
    const clips = [...new Set(rows.map((r) => r.clip))];
    for (const clip of clips) {
        const rs = sel(clip);
        if (rs.length < 3) {
            console.log(`${clip}: ${rs.length} rows, no reading`);
            continue;
        }
        ci[clip] = bootstrap([byFrame(rs)], sp, rng);
        const bins = SIZE_EDGES.map((_, b) => b).concat(SIZE_EDGES.length).map((b) => {
            const x = rs.filter((r) => r.sizeBin === b);
            return `${b}:${x.length}/${new Set(x.map((r) => r.clipFrame)).size}fr med ${f(median(x.map((r) => r.rms)))}`;
        });
        const pos = [0, 1, 2].map((b) => `${["edge", "mid", "central"][b]} ${rs.filter((r) => r.posBin === b).length}`);
        console.log(`${clip}: rows ${rs.length}, frames ${new Set(rs.map((r) => r.clipFrame)).size}, poor-fit ${rs.filter((r) => !r.kept).length}; rho ${f(sp(rs))} [${f(ci[clip][0])}, ${f(ci[clip][1])}]; size bins ${bins.join("; ")}; position ${pos.join(", ")}`);
    }
    const e = sel("edge");
    const d = sel("distance");
    const ps = positionStat(e, d);
    // How many replicates the code before the fix would have given another bin set (Qodo on b1efcc7, finding 2).
    let reselected = 0;
    let dropped = 0;
    const pci = ps.bins
        ? bootstrap([byFrame(e), byFrame(d)], (a, b) => {
              const v = positionStat(a, b, ps.set).value;
              if (!Number.isFinite(v)) dropped++;
              return v;
          }, rng, BOOT, ([a, b]) => {
              if (matchedBins(a, b).join() !== ps.set.join()) reselected++;
          })
        : [NaN, NaN];
    console.log(`position (edge - distance, mean over ${ps.bins} matched size bins of >= ${MATCH_MIN_FRAMES} frames each, bins ${ps.set.join(",")} fixed in every replicate): ${f(ps.value)} px [${f(pci[0])}, ${f(pci[1])}]; replicates whose own matched bins differ: ${reselected} of ${BOOT}; dropped (a fixed bin empty): ${dropped}`);
    if (ci.distance && ci.edge) console.log(`reading: ${q1Reading(ci.distance, ci.edge, pci, ps.bins)}`);
}

function sweepMode() {
    const dir = arg("--sweep", null) ?? fail("sweep needs --sweep");
    const S = JSON.parse(readFileSync(join(dir, "sweep-summary.json"), "utf8"));
    const { head, rows } = readJsonl(join(dir, "sweep.jsonl"));
    if (head.kind !== "290-stage1-sweep") fail("not a sweep output");
    console.log(`Question 2: at 0.6, shipped ${JSON.stringify(S.summary.at06.shipped)}, m2 ${JSON.stringify(S.summary.at06.m2)}`);
    for (const t of ["shipped", "m2"]) {
        const lifted = rows.filter((r) => r.target === t && r.lifted.ok);
        const wrong = lifted.filter((r) => r.lifted.class !== "right");
        const at06 = wrong.filter((r) => r.shipped.ok);
        console.log(`${t}: limit lifted ${wrong.length} wrong (${wrong.filter((r) => r.lifted.class === "gross").length} gross); at 0.6 ${at06.length} wrong kept, rms ${f(Math.min(...at06.map((r) => r.lifted.rms)))}-${f(Math.max(...at06.map((r) => r.lifted.rms)))}, errors ${f(Math.min(...at06.map((r) => r.lifted.centreError)))}-${f(Math.max(...at06.map((r) => r.lifted.centreError)))} px; refused by 0.6: ${wrong.length - at06.length}, nearest refused wrong rms ${f(Math.min(...wrong.filter((r) => !r.shipped.ok).map((r) => r.lifted.rms)))}`);
        const right = lifted.filter((r) => r.lifted.class === "right");
        const gross = lifted.filter((r) => r.lifted.class === "gross");
        for (const [name, val] of [["F (rms)", (r) => r.lifted.rms], ["C1a (rho)", (r) => rho(r.lifted.rms, r.lifted.inliers)]]) {
            const lo = Math.max(...right.map(val));
            const hi = gross.length ? Math.min(...gross.map(val)) : Infinity;
            console.log(`  ${name}: largest right ${f(lo, 4)}, smallest gross ${f(hi, 4)}: ${lo < hi ? `separates on [${f(lo, 4)}, ${f(hi, 4)})` : "no separating value"}`);
        }
    }
    console.log("Question 3 (sweep): form | shipped rightRefused grossKept otherKept | m2 rightRefused grossKept otherKept | separates on m2");
    for (const fm of FORMS) {
        const a = S.summary.tally.shipped[fm.id];
        const b = S.summary.tally.m2[fm.id];
        console.log(`${fm.id} | ${a.rightRefused} ${a.grossKept} ${a.otherKept} | ${b.rightRefused} ${b.grossKept} ${b.otherKept} | ${separates(b) ? "yes" : "no"}`);
    }
}

function cellsMode() {
    const formsDir = arg("--forms", null) ?? fail("cells needs --forms");
    const sweepDir = arg("--sweep", null) ?? fail("cells needs --sweep");
    const reading = arg("--reading", "four");
    // Ruling 7: one device cell (device-15's runs) for each clip the identity mode found identical on every seed; both cells otherwise.
    const merged = (arg("--merge", "") || "").split(",").filter(Boolean);
    const E = readJsonl(join(formsDir, "events.jsonl"));
    const St = readJsonl(join(formsDir, "states.jsonl"));
    checkHead(E.head, "290-stage1-forms");
    const S = JSON.parse(readFileSync(join(sweepDir, "sweep-summary.json"), "utf8"));
    const cellOf = (r) => (r.schedule === "every" ? "every" : !merged.includes(r.clip) ? `${r.schedule} (modelled)` : r.schedule === "device-15" ? "device (modelled)" : null);
    const verdicts = [];
    console.log(`Question 3 (clips), reading ${reading}, margin ${GROSS_MARGIN} px, one device cell for ${merged.join(", ") || "no clip"}. Per form value and cell: events/moments, form wins vs shipped wins (p), on moments (p), ties, wrong (moments), censored, void labels.`);
    for (const fm of FORMS) {
        const sep = separates(S.summary.tally.m2[fm.id]);
        const evs = E.rows.filter((r) => r.form === fm.id && !r.spanWrap);
        const keys = [...new Set(St.rows.filter((r) => cellOf(r) !== null).map((r) => `${r.clip}|${cellOf(r)}`))];
        const cells = keys.map((k) => {
            const [clip, cell] = k.split("|");
            const es = evs.filter((r) => r.clip === clip && cellOf(r) === cell).map((r) => ({ arm: r.direction === "form-kept" ? "form" : "shipped", cls: classify(r, GROSS_MARGIN, reading), clipFrame: r.clipFrame, far: farthest(r, reading) }));
            return { clip, cell, reading: cellReading(es) };
        });
        if (SHIPPED_EQUIVALENTS.includes(fm)) {
            if (evs.length) fail(`${fm.id} is today's step and has discordant events: the equivalence is broken`);
            continue;
        }
        const dir = responds(fm);
        for (const c of cells) {
            const R = c.reading;
            console.log(`${fm.id} | ${c.clip} ${c.cell} | ${R.events}/${R.moments} | ${R.formWins} v ${R.shippedWins} (${f(R.p)}) | mom ${R.formMoments} v ${R.shippedMoments} (${f(R.pMoments)}) | ties ${R.ties} wrong ${R.wrong} (${R.wrongMoments}) cens ${R.censored} | ${R.voidBy ? `void (${R.voidBy})` : R.moves ? "moves" : R.movesDown ? "moves down" : "does not move"}; ${R.voidMoments ? `void (${R.voidMoments})` : R.movesMoments ? "moves" : R.movesDownMoments ? "moves down" : "does not move"}`);
        }
        const k = conditions(cells);
        // A refuse-only value's form wins are zero by construction: it cannot keep more (condition 3), so its "false" is written as cannot respond.
        verdicts.push({ id: fm.id, sep, dir, ...k, keepsMore: dir === "refuse-only" ? "cannot respond (refuse-only)" : k.keepsMore });
    }
    console.log("\nStop conditions per form value: direction | separates on m2 (2) | every deciding cell void (1) | keeps more (3) | more wrong (4) | control against (5) | proposed");
    for (const v of verdicts) console.log(`${v.id} | ${v.dir} | ${v.sep} | ${v.allVoid} | ${v.keepsMore} | ${v.moreWrong} | ${v.controlAgainst} | ${v.sep && !v.allVoid && v.keepsMore === true && !v.moreWrong && !v.controlAgainst ? "worth a registration" : "not proposed"}`);
    // Refusals by bin: counted held states where the form and the shipped step disagree, by size and position bin.
    console.log("\nRefusals by bin (every schedule; counted states, reference accepted): form | clip | bin size/pos: form refuses a shipped keep, form keeps a shipped refusal");
    const stateOf = new Map(St.rows.filter((s) => !s.repeats).map((s) => [s.event, s]));
    for (const fm of FORMS.filter((x) => !SHIPPED_EQUIVALENTS.includes(x))) {
        const map = new Map();
        for (const e of E.rows.filter((r) => r.form === fm.id && !r.spanWrap && r.schedule === "every")) {
            const st = stateOf.get(e.event);
            if (!st || st.reference.status !== "accepted") continue;
            const key = `${e.clip} ${bin(st.reference.width, SIZE_EDGES)}/${bin(st.reference.rightEdge, POSITION_EDGES)}`;
            const m = map.get(key) ?? [0, 0];
            m[e.direction === "shipped-kept" ? 0 : 1]++;
            map.set(key, m);
        }
        if (map.size) console.log(`${fm.id}: ${[...map].map(([k, v]) => `${k} ${v[0]},${v[1]}`).join("; ")}`);
    }
}

// --- self-test ---------------------------------------------------------------------------------

function selfTest() {
    const fails = [];
    const T = (n, ok) => ok || fails.push(n);
    T("ranks average ties", JSON.stringify(ranks([3, 1, 3])) === JSON.stringify([2.5, 1, 2.5]));
    T("spearman of a monotone decrease is -1", Math.abs(spearman([1, 2, 3, 4], [9, 7, 5, 1]) + 1) < 1e-12);
    T("spearman of an increase is +1", Math.abs(spearman([1, 2, 3, 4], [1, 2, 3, 9]) - 1) < 1e-12);
    T("median", median([3, 1, 2]) === 2 && median([4, 1, 2, 3]) === 2.5);
    T("bins: edges belong to the bin above", bin(110, SIZE_EDGES) === 1 && bin(109.9, SIZE_EDGES) === 0 && bin(185, SIZE_EDGES) === 6 && bin(49.9, POSITION_EDGES) === 0 && bin(120, POSITION_EDGES) === 2);
    const rng = mulberry32(1);
    const groups = Array.from({ length: 40 }, (_, i) => [{ x: i, y: -i + (i % 3) }]);
    const ci = bootstrap([groups], (rs) => spearman(rs.map((r) => r.x), rs.map((r) => r.y)), rng, 300);
    T("a bootstrap interval of a strong decrease is below 0", ci[1] < 0);
    T("q1: size", q1Reading([-0.8, -0.5], [-0.7, -0.4], [-0.01, 0.02], 3) === "size");
    T("q1: both", q1Reading([-0.8, -0.5], [-0.7, -0.4], [0.02, 0.05], 3) === "both");
    T("q1: edge position", q1Reading([-0.1, 0.1], [-0.7, -0.4], [0.02, 0.05], 3) === "edge position");
    T("q1: neither", q1Reading([-0.1, 0.1], [-0.2, 0.05], [-0.01, 0.01], 3) === "neither");
    T("q1: unresolved (position reversed)", q1Reading([-0.8, -0.5], [-0.7, -0.4], [-0.05, -0.02], 3) === "unresolved");
    T("q1: position unreadable below 2 matched bins", q1Reading([-0.8, -0.5], [-0.7, -0.4], [0.02, 0.05], 1).includes("cannot be read"));
    const pr = (b, fr, rms) => ({ sizeBin: b, clipFrame: fr, rms });
    const many = (b, rms, off) => Array.from({ length: 30 }, (_, i) => pr(b, off + i, rms));
    T("position stat over matched bins", Math.abs(positionStat([...many(2, 0.5, 0), ...many(3, 0.4, 100)], [...many(2, 0.3, 0), ...many(3, 0.3, 100)]).value - 0.15) < 1e-12);
    T("an unmatched bin is skipped", positionStat(many(2, 0.5, 0).slice(0, 29), many(2, 0.3, 0)).bins === 0);
    const ref = (d, cd = [d, d, d, d]) => ({ distance: d, beyondMargin: d === null ? null : d > GROSS_MARGIN, cornerDistances: d === null ? null : cd });
    const ev = (outcome, paired, steps = []) => ({ outcome, paired: ref(paired), steps: steps.map((d) => ({ kept: true, ...ref(d) })) });
    T("classify: win", classify(ev("lasted", 2, [3])) === "win");
    T("classify: tie", classify(ev("lost", 2)) === "tie");
    T("classify: censored", classify(ev("censored", 2)) === "censored");
    T("classify: a carried step beyond the margin is wrong", classify(ev("lasted", 2, [10.5])) === "wrong");
    T("classify: the paired step beyond is wrong", classify(ev("lost", 11)) === "wrong");
    T("classify: at the margin is not beyond", classify(ev("lasted", 10, [10])) === "win");
    T("classify: a rejected reference frame is never beyond", classify(ev("lasted", null, [null])) === "win");
    T("classify: three-corner reading", classify({ outcome: "lasted", paired: ref(10.5, [2, 2, 2, 36]), steps: [] }, GROSS_MARGIN, "three") === "win");
    T("farthest", farthest(ev("lasted", 2, [16, null])) === 16);
    const e = (arm, cls, fr, far = 0) => ({ arm, cls, clipFrame: fr, far });
    const R1 = cellReading([1, 2, 3, 4, 5, 6, 7].map((i) => e("form", "win", i)));
    T("7 form wins on 7 moments: moves on both", R1.moves && R1.movesMoments);
    const R2 = cellReading([1, 2, 3, 4, 5, 6, 7].map(() => e("form", "win", 1)));
    T("7 form wins on one moment: moves on events, void on moments", R2.moves && R2.voidMoments === "moments" && !R2.movesMoments);
    T("5 events: void (events)", cellReading([1, 2, 3, 4, 5].map((i) => e("form", "win", i))).voidBy === "events");
    T("6 ties: void (wins)", cellReading([1, 2, 3, 4, 5, 6].map((i) => e("form", "tie", i))).voidBy === "wins");
    T("wrong excess by 2 moments excludes", cellReading([e("form", "wrong", 1), e("form", "wrong", 2)]).excessWrong);
    T("wrong excess by 1 moment does not", !cellReading([e("form", "wrong", 1), e("form", "wrong", 1)]).excessWrong);
    T("one form wrong row beyond 15 px excludes", cellReading([e("form", "wrong", 1, 15.1)]).excessWrong);
    T("separates", separates({ grossKept: 0, rightRefused: 0 }) && !separates({ grossKept: 1, rightRefused: 0 }) && !separates({ grossKept: 0, rightRefused: 1 }));
    const mv = { moves: true, movesMoments: true, movesDown: false, movesDownMoments: false, excessWrong: false, voidBy: null, voidMoments: null };
    const nm = { ...mv, moves: false, movesMoments: false };
    T("conditions: keeps more in one deciding cell", conditions([{ clip: "fast", reading: mv }, { clip: "edge", reading: nm }]).keepsMore);
    T("conditions: moves on events only is not keeps more", !conditions([{ clip: "fast", reading: { ...mv, movesMoments: false } }]).keepsMore);
    T("conditions: a control moving down is against", conditions([{ clip: "table", reading: { ...nm, movesDown: true } }]).controlAgainst);
    T("conditions: a control cell is not deciding", !conditions([{ clip: "table", reading: mv }]).keepsMore);
    const full = (clip) => IDENTITY_SEEDS.flatMap((s) => [`run-${clip}-none-s${s}-device-15.json`, `run-${clip}-none-s${s}-device-25.json`]);
    T("identity: all eight seeds of both schedules pass", identityRefusal([...full("fast"), ...full("wall")]) === null);
    T("identity: a missing device-25 seed is refused", /device-25 seed 8 missing/.test(identityRefusal(full("fast").filter((n) => n !== "run-fast-none-s8-device-25.json")) ?? ""));
    T("identity: a missing device-15 seed is refused", /device-15 seed 3 missing/.test(identityRefusal(full("fast").filter((n) => n !== "run-fast-none-s3-device-15.json")) ?? ""));
    T("farthest under the three-corner reading reads the three-corner mean", farthest({ paired: { distance: 16, cornerDistances: [2, 2, 2, 58] }, steps: [] }, "three") === 2 && farthest({ paired: { distance: 16, cornerDistances: [2, 2, 2, 58] }, steps: [] }) === 16);
    T("position stat with a fixed bin set ignores another set's bins", positionStat([...many(2, 0.5, 0), ...many(3, 0.4, 100)], [...many(2, 0.3, 0), ...many(3, 0.3, 100)], [2]).value === 0.2);
    T("identity ignores only the measured timings", JSON.stringify(resultOf({ trackerTimings: { a: 1 }, H: [1] })) === JSON.stringify({ H: [1] }));
    T("the deciding and control clips", DECIDING.length === 4 && CONTROLS.join() === "table,wall");
    if (fails.length) {
        console.error(`self-test: ${fails.length} failed\n${fails.join("\n")}`);
        process.exit(1);
    }
    console.log("self-test: passed");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const mode = process.argv[2];
    if (mode === "--self-test") selfTest();
    else if (mode === "identity") identityMode();
    else if (mode === "q1") q1Mode();
    else if (mode === "sweep") sweepMode();
    else if (mode === "cells") cellsMode();
    else fail("mode: identity | q1 | sweep | cells | --self-test");
}
