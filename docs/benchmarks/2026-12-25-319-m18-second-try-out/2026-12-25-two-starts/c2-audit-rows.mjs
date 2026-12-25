/**
 * The rows against the rules, every row of every run: what the harness's three fatal checks do not cover
 * (the independent review of the harness, check/review/harness-review.json, findings 1 to 3 of its checks lens).
 * Read-only on the saved rows; nothing is run again.
 *
 * usage: node --max-old-space-size=8192 c2-audit-rows.mjs            ->  out/audit-rows.txt   (every run of the sweep)
 *        node c2-audit-rows.mjs --tags neg-w20,neg-none             ->  stdout             (the negatives' runs)
 *        node c2-audit-rows.mjs --mutations                         ->  stdout             (one rule broken at a time, in memory)
 *
 * For every run (a summary's arm and seed) and every row:
 *  A. the timeline: k, loop, frame and time are one frame of the six loops; proc counts the rows;
 *  B. the lock's mirror, made again from the states alone: step, prev, cur, cross and held;
 *  C. the arm's rule: a second start exactly where the brief's table (and note 1, for Zx, Wx, Sp) says, never on
 *     a step that is not held;
 *  D. which pose is kept: the second when accepted and the shipped is refused, or accepted with more inliers;
 *  E. the frame's result is the kept start's: state, inliers, loss, and the pose (Ht is H2 when the second is
 *     kept, H1 when it ran and the shipped pose stayed);
 *  F. the charge: one more step for a second start that ran (none in Z0, none on "every"), and Sp's own;
 *  G. the schedule: the next row is the frame `nextFrameIndex` gives for this row's time, charge included, and
 *     the run ends where it gives none;
 *  H. the lock's poses, where a row carries them: `last` is the pose of the row at `cur`, and `pred` is
 *     `predictHomography` of the poses at `prev` and `cur` (so a kept second start did set the lock as the shipped
 *     step does). Needs the worktree's dist; counted apart when it is not there.
 * And for every arm against S on the same clip, schedule and seed, fatal check 2 in its exact form: the first row
 * that differs is either a kept second start on the same frame after a shipped start equal to S's (its pose S's
 * own), or another frame than S's, moved by exactly the charge on the row before. The index must be the one the
 * harness's own check recorded.
 * The timeline's times come from arm S's every-frame rows of the clip, which hold every frame.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const U = (p) => new URL(p, import.meta.url);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const args = process.argv.slice(2);
const TAGS = args.includes("--tags") ? args[args.indexOf("--tags") + 1].split(",") : null;
const MUTATIONS = args.includes("--mutations");
const WT = process.env.TS_WT ?? "D:/kalwalt-github/webarkit-wt/two-starts";
let predictHomography = null;
if (existsSync(join(WT, "packages/nft-tracker/dist/index.js")))
    ({ predictHomography } = await import(pathToFileURL(join(WT, "packages/nft-tracker/dist/index.js")).href));
const W_INLIERS = 13;
const KIND = { S: "S", Sp: "S", Z: "Z", Z0: "Z", Zx: "Z", W: "W", Wx: "W", B: "B" };
const JL = (text) =>
    text
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const timesCache = new Map();
/** The six loops' times of a clip, from arm S's every-frame rows (every frame is a row there). */
function timesOf(stem) {
    if (!timesCache.has(stem)) {
        const f = `out/runs/${stem}.every.S.s1.frames.jsonl`;
        if (!existsSync(U(f))) throw new Error(`${f}: needed for the clip's times`);
        const R = JL(readFileSync(U(f), "utf8"));
        R.forEach((r, j) => {
            if (r.k !== j) throw new Error(`${f}: row ${j} is not frame ${j} of the timeline`);
        });
        timesCache.set(stem, { times: R.map((r) => r.time), media: R.map((r) => r.media) });
    }
    return timesCache.get(stem);
}
function nextFrameIndex(times, i, busyMs) {
    const until = times[i] + busyMs / 1000;
    let j = i + 1;
    while (j < times.length && times[j] < until) j++;
    return j;
}

/** Rules A to H on one run's rows. Returns the violations, as [rule, row index]. */
export function auditRun(R, { arm, seed, n, times, media, stepMs, acquireMs, detectMs }) {
    const V = [];
    const bad = (rule, j) => V.push([rule, j]);
    const kind = KIND[arm];
    const skipCross = arm === "Zx" || arm === "Wx";
    const pose = new Map();
    let from = null;
    let lockChecked = 0;
    R.forEach((r, j) => {
        // A
        if (r.proc !== j || r.k !== r.loop * n + r.frame || r.time !== times[r.k] || r.media !== media[r.k] || (j > 0 && r.k <= R[j - 1].k)) bad("A the timeline", j);
        if (r.arm !== arm || r.seed !== seed) bad("A the run's arm and seed", j);
        // B
        const loop = Math.floor(r.k / n);
        const cross = from !== null && (from.cur < loop * n || (from.prev !== null && from.prev < loop * n));
        if (r.step !== (from !== null)) bad("B a step without a lock, or a lock without a step", j);
        if (r.prev !== (from ? from.prev : null) || r.cur !== (from ? from.cur : null)) bad("B prev and cur", j);
        if (r.cross !== cross) bad("B cross", j);
        if (r.held !== (from === null ? null : from.prev !== null)) bad("B held", j);
        if ((r.sh !== null) !== r.step) bad("B the shipped start's outcome without a step", j);
        const held = r.held === true;
        // C
        const wants = r.step && held && (kind === "B" || (kind === "Z" && !r.sh.ok) || (kind === "W" && (!r.sh.ok || r.sh.inliers <= W_INLIERS))) && !(skipCross && cross);
        if (r.ss !== null && !held) bad("C a second start on a step that is not held", j);
        if ((r.ss !== null) !== wants) bad("C the second start against the arm's rule", j);
        if (r.wi !== null && (kind !== "S" || !held || !(!r.sh.ok || r.sh.inliers <= W_INLIERS))) bad("C a what-if where none is due", j);
        // D
        const kept = r.ss !== null && r.ss.kept === true;
        if (r.ss !== null && r.ss.kept !== (r.ss.ok && (!r.sh.ok || r.ss.inliers > r.sh.inliers))) bad("D which pose is kept", j);
        // E
        if (r.step) {
            const ok = kept ? true : r.sh.ok;
            if (ok !== (r.state === "TRACK")) bad("E the state is not the kept start's", j);
            if ((kept ? r.ss.inliers : r.sh.inliers) !== r.stepInliers) bad("E the inliers are not the kept start's", j);
            if ((ok ? null : r.sh.loss) !== r.loss) bad("E the loss is not the shipped start's", j);
            if (kept && !same(r.Ht, r.H2)) bad("E the pose is not the kept second start's", j);
            if (!kept && r.sh.ok && r.H1 !== null && !same(r.Ht, r.H1)) bad("E the pose is not the shipped start's", j);
            if (r.ss !== null && r.ss.ok && r.H2 === null) bad("E an accepted second start without its pose", j);
        } else if (r.state === "TRACK" || r.loss !== null || r.ss !== null || r.wi !== null) bad("E TRACK, a loss or a second start without a step", j);
        if ((r.state === "TRACK") !== (Array.isArray(r.Ht) && r.Ht.length === 9)) bad("E a TRACK row and its pose", j);
        if ((r.state === "DETECT") !== (Array.isArray(r.H) && r.H.length === 9)) bad("E a DETECT row and its pose", j);
        // F
        const phantom = arm === "Sp" && r.step && held && cross && !r.sh.ok;
        const charge = stepMs === null ? 0 : (arm !== "Z0" && r.ss !== null ? 1 : 0) + (phantom ? 1 : 0);
        if (r.charged !== charge) bad("F the charge", j);
        // G
        const base = acquireMs + (r.step ? stepMs : 0) + (r.state === "TRACK" ? 0 : detectMs);
        const expect = stepMs === null ? r.k + 1 : nextFrameIndex(times, r.k, base + charge * stepMs);
        if ((j + 1 < R.length ? R[j + 1].k : times.length) !== expect) bad("G the next frame is not the schedule's", j);
        // H
        if (r.step && (r.last !== null || r.pred !== null)) {
            const cur = pose.get(from.cur);
            const prev = from.prev === null ? null : pose.get(from.prev);
            if (!same(r.last, cur)) bad("H the lock's last pose is not the pose of the row at cur", j);
            if (predictHomography) {
                lockChecked++;
                const p = predictHomography(prev ? Float64Array.from(prev) : null, Float64Array.from(cur));
                if (!same(r.pred, p.ok ? Array.from(p.H) : "none")) bad("H the prediction is not that of the poses at prev and cur", j);
            }
        }
        if (r.state === "TRACK") {
            pose.set(r.k, r.Ht);
            from = { prev: from ? from.cur : null, cur: r.k };
        } else if (r.state === "DETECT") {
            pose.set(r.k, r.H);
            from = { prev: null, cur: r.k };
        } else from = null;
    });
    return { V, lockChecked };
}

const CORE = ["k", "state", "reason", "loss", "attempted", "observed", "unconverged", "rejected", "lost", "stepInliers", "rms", "matches", "detInliers", "H", "Ht"];
const core = (r) => JSON.stringify(CORE.map((f) => r[f]));
/** Fatal check 2, exact: where an arm's rows first differ from S's, and whether the difference is one the arm may make. */
export function firstDifference(R, S, { times, stepMs, acquireMs, detectMs }) {
    const m = Math.min(R.length, S.length);
    let d = -1;
    for (let i = 0; i < m; i++)
        if (core(R[i]) !== core(S[i])) {
            d = i;
            break;
        }
    if (d < 0 && R.length !== S.length) d = m;
    if (d < 0) return { at: null, kind: "no difference", ok: true };
    if (d < R.length && d < S.length && R[d].k === S[d].k) {
        const a = R[d];
        const b = S[d];
        const ok = a.held === true && a.ss !== null && a.ss.kept === true && same(a.sh, b.sh) && (!a.sh.ok || same(a.H1, b.Ht));
        return { at: d, kind: ok ? "a kept second start on S's frame, after a shipped start equal to S's" : "ON S'S FRAME, NOT A KEPT SECOND START", ok };
    }
    if (d >= S.length) return { at: d, kind: "A ROW S NEVER HAD", ok: false };
    const b = d > 0 ? R[d - 1] : null;
    const base = b ? acquireMs + (b.step ? stepMs : 0) + (b.state === "TRACK" ? 0 : detectMs) : 0;
    const ok = b !== null && stepMs !== null && b.charged > 0 && b.held === true && (d < R.length ? R[d].k : times.length) === nextFrameIndex(times, b.k, base + b.charged * stepMs) && S[d].k === nextFrameIndex(times, b.k, base);
    return { at: d, kind: ok ? "another frame than S's, moved by exactly the charge on the row before" : "ANOTHER FRAME, NOT THE CHARGE'S", ok };
}

const L = [];
const say = (x = "") => L.push(x);
if (MUTATIONS) {
    // One rule broken at a time, in memory, on real rows: each must be reported, and the rows as saved must not.
    const stem = "pinball-bench-table";
    const { times, media } = timesOf(stem);
    const ctx = (arm) => ({ arm, seed: 1, n: 267, times, media, stepMs: 15, acquireMs: 20.4, detectMs: 83.2 });
    const load = (arm) => JL(readFileSync(U(`out/runs/${stem}.D15.${arm}.s1.frames.jsonl`), "utf8"));
    const clone = (R) => JSON.parse(JSON.stringify(R));
    const S = load("S");
    let fails = 0;
    const expect = (name, got, want) => {
        const ok = want === null ? got.length === 0 : got.some((v) => v[0].startsWith(want));
        if (!ok) fails++;
        say(`${ok ? "as expected" : "NOT AS EXPECTED"}: ${name} -> ${got.length ? [...new Set(got.map((v) => v[0]))].join("; ") : "no violation"}`);
    };
    for (const arm of ["S", "Z", "W", "B", "Zx", "Wx", "Sp", "Z0"]) expect(`${arm}, the rows as saved`, auditRun(load(arm), ctx(arm)).V, null);
    const mut = (arm, name, want, f) => {
        const R = clone(load(arm));
        if (f(R) === false) {
            fails++;
            say(`NOT AS EXPECTED: ${name}: no row to change`);
            return;
        }
        expect(`${arm}, ${name}`, auditRun(R, ctx(arm)).V, want);
    };
    const find = (R, p) => R.findIndex(p);
    mut("Z", "a second start erased where the shipped step is refused", "C the second start", (R) => {
        const j = find(R, (r) => r.ss !== null && !r.ss.kept);
        if (j < 0) return false;
        R[j].ss = null;
    });
    mut("Z", "a second start on an accepted step", "C the second start", (R) => {
        const j = find(R, (r) => r.held === true && r.sh.ok && r.ss === null);
        if (j < 0) return false;
        R[j].ss = { ...R[j].sh, kept: false };
    });
    mut("W", "W's rows read as if its number were 12", "C the second start", (R) => {
        const j = find(R, (r) => r.held === true && r.sh.ok && r.sh.inliers === 13 && r.ss !== null);
        if (j < 0) return false;
        R[j].sh.inliers = 14;
        R[j].stepInliers = R[j].ss.kept ? R[j].stepInliers : 14;
    });
    mut("W", "the shipped pose kept though the second has more inliers", "D which pose", (R) => {
        const j = find(R, (r) => r.ss !== null && r.ss.kept && r.sh.ok);
        if (j < 0) return false;
        R[j].ss.kept = false;
    });
    mut("Z", "a second start not charged", "F the charge", (R) => {
        const j = find(R, (r) => r.ss !== null);
        if (j < 0) return false;
        R[j].charged = 0;
    });
    mut("Z", "a charge that did not move the schedule", "G the next frame", (R) => {
        const j = find(R, (r, i) => r.ss !== null && !r.ss.ok && i + 1 < R.length);
        if (j < 0) return false;
        R.splice(j + 1, 0, { ...R[j + 1], k: R[j + 1].k - 1, frame: R[j + 1].frame - 1, time: times[R[j + 1].k - 1], media: media[R[j + 1].k - 1] });
        R.forEach((r, i) => (r.proc = i));
    });
    mut("Z", "a second start on a lock's first step", "C a second start on a step that is not held", (R) => {
        const j = find(R, (r) => r.held === false);
        if (j < 0) return false;
        R[j].ss = { ...R[j].sh, kept: false };
    });
    mut("Zx", "a second start across the loop in Zx", "C the second start", (R) => {
        const j = find(R, (r) => r.cross && r.held === true && !r.sh.ok);
        if (j < 0) return false;
        R[j].ss = { ...R[j].sh, kept: false };
        R[j].charged = 1;
    });
    mut("Z", "the lock's last pose is not the kept pose", "H the lock's last pose", (R) => {
        const j = find(R, (r) => r.last !== null);
        if (j < 0) return false;
        R[j].last = R[j].last.map((v, i) => (i === 2 ? v + 1 : v));
    });
    mut("Z", "a TRACK row whose pose is not the kept second start's", "E the pose is not the kept second start's", (R) => {
        const j = find(R, (r) => r.ss !== null && r.ss.kept);
        if (j < 0) return false;
        R[j].Ht = R[j].Ht.map((v, i) => (i === 2 ? v + 1 : v));
    });
    // Fatal check 2, exact, on constructed differences.
    const fd = (name, R, want) => {
        const d = firstDifference(R, S, { times, stepMs: 15, acquireMs: 20.4, detectMs: 83.2 });
        const ok = d.ok === want;
        if (!ok) fails++;
        say(`${ok ? "as expected" : "NOT AS EXPECTED"}: first difference, ${name} -> ${d.kind}`);
    };
    const Z = load("Z");
    fd("arm Z as saved", Z, true);
    fd("arm Sp as saved", load("Sp"), true);
    fd("S against itself", S, true);
    {
        const R = clone(S);
        const j = find(R, (r) => r.held === true && r.sh.ok);
        R[j].stepInliers += 1;
        fd("a held step changed with no second start", R, false);
    }
    {
        const R = clone(S);
        const j = find(R, (r) => r.held === true && r.sh.ok);
        R[j].ss = { ...R[j].sh, kept: false };
        R[j].stepInliers += 1;
        fd("a held step changed where a second start ran and was not kept", R, false);
    }
    {
        const R = clone(S);
        const j = find(R, (r, i) => i > 5 && r.held === true);
        R.splice(j, 1);
        fd("a frame skipped with nothing charged on the row before", R, false);
    }
    {
        const R = clone(S);
        R.push({ ...R[R.length - 1], k: R[R.length - 1].k + 1 });
        fd("a row S never had", R, false);
    }
    {
        const R = clone(S);
        const j = find(R, (r) => r.held === false && r.sh.ok);
        R[j].stepInliers += 1;
        fd("a lock's first step changed", R, false);
    }
    say(`\n${fails === 0 ? "EVERY MUTATION AS EXPECTED" : fails + " NOT AS EXPECTED"}`);
    console.log(L.join("\n"));
    process.exit(fails ? 1 : 0);
}

const tot = { summaries: 0, runs: 0, rows: 0, ss: 0, kept: 0, charged: 0, lockRows: 0 };
const viol = {};
const first = {};
const report = (what, where) => (viol[what] ??= []).push(where);
const files = readdirSync(U("out/runs/"))
    .filter((f) => f.endsWith(".summary.json"))
    .sort();
for (const f of files) {
    const s = JSON.parse(readFileSync(U("out/runs/" + f), "utf8"));
    const tag = s.clip.tag;
    if (TAGS ? !TAGS.includes(tag) : /^(neg|timing)-/.test(tag)) continue;
    tot.summaries++;
    const { name: sched, stepMs, acquireMs, detectMs } = s.schedule;
    const { times, media } = timesOf(s.clip.file.replace(/\.mp4$/, ""));
    const n = s.clip.framesPerLoop;
    if (times.length !== s.loops * n) report("the clip's timeline is not six loops", f);
    const checks = new Map(s.runs.filter((r) => r.checks).map((r) => [r.seed, r.checks]));
    const S = new Map();
    for (const run of s.runs.filter((r) => r.arm)) {
        const { arm, seed } = run;
        const where = `${tag} ${sched} ${arm} s${seed}`;
        const p = `out/runs/${tag}.${sched}.${arm}.s${seed}.frames.jsonl`;
        if (!existsSync(U(p))) {
            report("the rows are missing", where);
            continue;
        }
        const text = readFileSync(U(p), "utf8");
        if (sha(text) !== run.framesSha256) report("the rows are not the ones the summary hashed", where);
        const R = JL(text);
        if (R.length !== run.processed) report("the rows are not as many as the summary says", where);
        tot.runs++;
        tot.rows += R.length;
        tot.ss += R.filter((r) => r.ss !== null).length;
        tot.kept += R.filter((r) => r.ss !== null && r.ss.kept).length;
        tot.charged += R.filter((r) => r.charged > 0).length;
        const { V, lockChecked } = auditRun(R, { arm, seed, n, times, media, stepMs, acquireMs, detectMs });
        tot.lockRows += lockChecked;
        for (const [rule, j] of V) report(rule, `${where} row ${j}`);
        if (arm === "S") {
            S.set(seed, R);
            continue;
        }
        if (!S.has(seed)) {
            report("no rows of S before this arm", where);
            continue;
        }
        const d = firstDifference(R, S.get(seed), { times, stepMs, acquireMs, detectMs });
        ((first[arm] ??= {})[d.kind] ??= []).push(where);
        if (!d.ok) report(`fatal check 2, exact: ${d.kind}`, `${where} row ${d.at}`);
        const theirs = checks.get(seed)?.first?.[arm];
        if (!theirs || theirs.ok !== true || theirs.at !== d.at) report("the harness's own first difference is absent, refused, or at another record", `${where}: rows ${d.at}, summary ${JSON.stringify(theirs)}`);
    }
}
say(`summaries ${tot.summaries}, runs ${tot.runs}, rows ${tot.rows}; second starts ${tot.ss}, kept ${tot.kept}; rows charged ${tot.charged}; rows whose lock poses were checked (rule H) ${tot.lockRows}${predictHomography ? "" : " (the worktree's dist is not there: the prediction was not checked)"}`);
say("\nfatal check 2, exact: each arm's first difference from S (same clip, schedule and seed)");
for (const [arm, k] of Object.entries(first).sort())
    say(`   ${arm}: ${Object.entries(k).map(([kind, v]) => `${kind} ${v.length}`).join("; ")}`);
const names = Object.keys(viol);
say("");
for (const k of names) say(`VIOLATION, ${viol[k].length} x ${k}: ${viol[k].slice(0, 5).join(" | ")}`);
say(names.length ? `VIOLATIONS: ${names.reduce((a, k) => a + viol[k].length, 0)}` : "ALL ROWS AS THE RULES SAY");
if (!TAGS) writeFileSync(U("out/audit-rows.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
process.exit(names.length ? 1 : 0);
