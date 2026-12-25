/**
 * One pass of a clip, no loop, with a second try on a refused held step: the first check's a5-starts.mjs, trimmed.
 *
 * usage: a6-second-try.mjs <schedule> <tag> <arms> <clip.mp4>
 *   schedule  T or F (common.mjs)
 *   arms      S, or S,Z. S always runs first: Z is checked against it.
 *   env       ST_WT      the worktree
 *             ST_STARTS  the starts, comma (default 0,1,2,3,4,5,6,7)
 *
 * A run starts at clip frame k and ends at the clip's last frame, k = 0 to 7, RANSAC seed k + 1, policy "frame".
 * Changed from a5-starts.mjs: one pass and its starts instead of six loops and seeds; arms S and Z only; the
 * mirrored frames, the timing pass and what the second start would give in S are gone; every held step's row
 * carries the two poses it started from; fatal check 2 is in its exact form.
 * The shipped step is always the prototype's own `step`. The second try is `trackFrame(frame, track, null,
 * lock.current, the instance's options)` on the same frame, only on a held step (`lock.previous !== null`) that
 * the shipped step refused; an accepted pose sets the lock as the shipped step does, `previous` the old `current`.
 * It is charged one more `stepMs` whether accepted or not.
 *
 * The fatal checks, on every start:
 * 1. arm S through the override equals `scripts/replay-run.mjs`'s `replayRun` on an untouched `NftTracker`, on the
 *    clip cut at frame k, every record but its timings;
 * 2. the first record of Z that differs from S's is a second try kept on that frame after a shipped step with S's
 *    own outcome, or another frame than S's, moved by exactly the charge on the row before;
 * 3. no read of the global `Math.random`.
 *
 * out/runs/<tag>.<schedule>.<arm>.k<k>.frames.jsonl  one row per processed frame
 * out/runs/<tag>.<schedule>.<arms>.summary.json      the inputs, the checks, the counts of rows and their hashes
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEDULES, WT, at, git, greyFrames, probe, sha } from "./common.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out", "runs");
const [SCHEDULE, TAG, ARMS, CLIP] = process.argv.slice(2);
if (SCHEDULE !== "T" && SCHEDULE !== "F") throw new Error(`unknown schedule ${SCHEDULE}`);
const { stepMs: STEP_MS, acquireMs: ACQUIRE_MS, detectMs: DETECT_MS } = SCHEDULES[SCHEDULE];
const arms = ARMS.split(",");
if (!["S", "S,Z"].includes(ARMS)) throw new Error(`arms ${ARMS}: S, or S,Z`);
const starts = (process.env.ST_STARTS ?? "0,1,2,3,4,5,6,7").split(",").map(Number);

/** No arm runs before the rule is written down: the file and the hash recorded before the first run. */
const fixedSha = sha(readFileSync(join(HERE, "00-fissato.md")));
const recorded = readFileSync(join(HERE, "out", "00-fissato.sha256"), "utf8").trim().split(/\s+/)[0];
if (fixedSha !== recorded) throw new Error(`00-fissato.md is ${fixedSha}, recorded ${recorded}`);

const { replayRun } = await import(at("scripts/replay-run.mjs"));
const { runSeeding, seedingRefusal, countGlobalRandomReads } = await import(at("scripts/replay-seeding.mjs"));
const { stepOptions } = await import(at("scripts/tuning-probe.mjs"));
const { PAGE_PROCESSING_BOX, targetCorners, frameRecord, nextFrameIndex } = await import(at("examples/js/bench-metrics.mjs"));
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(at("packages/cv-backend-jsfeatnext/dist/index.js"));
const { decode, NftTracker, predictHomography } = await import(at("packages/nft-tracker/dist/index.js"));
const { trackFrame } = await import(at("packages/nft-tracker/dist/tracking/track_frame.js"));

const cv = await createJsfeatNextBackend();
{
    const refused = seedingRefusal(cv);
    if (refused) throw new Error(refused);
}
const wnft = readFileSync(join(WT, "examples/targets/pinball.wnft"));
const decoded = decode(new Uint8Array(wnft));
if (!decoded.ok) throw new Error(`pinball.wnft: ${decoded.error}`);
const target = decoded.target;
const targetPoints = targetCorners(target.meta.widthPx, target.meta.heightPx);
const opts = stepOptions({});

const brief = (r) => ({ ok: r.ok, loss: r.ok ? null : r.loss, inliers: r.stats.inliers, observed: r.stats.observed, attempted: r.stats.attempted, rms: r.stats.rmsError });
/** A frame record without its two timing fields: what the fatal checks compare. */
const strip = (fr) => {
    const { timings, trackerTimings, ...rest } = fr;
    return JSON.stringify(rest);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** One pass of one arm from frame `start`: `replayRun`'s loop, copied, on a tracker whose `step` is overridden. */
function armRun({ arm, clip, frames, pts, K, start }) {
    const seed = start + 1;
    const seeding = runSeeding(seed, "frame");
    const tracker = new NftTracker(cv, target, K, { detectionOnly: false, clock: () => performance.now(), rngFor: seeding.rngFor });
    if (!same(tracker.trackOptions, opts)) throw new Error("the step options differ from the tracker's");
    const proto = Object.getPrototypeOf(tracker);
    const records = [];
    const rows = [];
    /** What the step of the frame being processed did; null when no step ran. */
    let ev = null;
    tracker.step = function (frame) {
        if (ev !== null) throw new Error(`${clip} ${arm}: two steps on one frame`);
        const lock = this.lock;
        const held = lock.previous !== null;
        const r1 = proto.step.call(this, frame);
        ev = { held, previous: lock.previous, current: lock.current, r1, r2: null, kept: false, out: r1 };
        if (arm === "Z" && held && !r1.ok) {
            const r2 = trackFrame(frame, this.track, null, lock.current, this.trackOptions, this.clock);
            ev.r2 = r2;
            if (r2.ok) {
                ev.out = r2;
                ev.kept = true;
                this.lock = { previous: lock.current, current: r2.H };
            }
        }
        return ev.out;
    };
    /** The clip frames the lock's two poses came from; null without a lock. */
    let from = null;
    for (let i = start; i < pts.length; ) {
        seeding.frame(pts[i]);
        ev = null;
        const timestampMs = pts[i] * 1000;
        const result = tracker.process(frames[i], timestampMs);
        records.push(frameRecord({ mode: "tracking", result, stageTimings: {}, timestampMs, mediaTimeSeconds: pts[i], targetPoints, K }));
        const e = ev;
        const stepped = result.tracking !== null && result.tracking !== undefined;
        const diverged = (what) => {
            throw new Error(`${clip} ${arm} k${start}: the rows diverged from the tracker at frame ${i}: ${what}`);
        };
        if ((from !== null) !== (e !== null) || stepped !== (e !== null)) diverged("a step ran or not against the lock's mirror");
        if (e && e.held !== (from.prev !== null)) diverged("held or first, the mirror says otherwise");
        if (e && e.out.ok !== (result.state === "TRACK")) diverged(`step ok ${e.out.ok}, state ${result.state}`);
        if (e && e.out.ok && result.H !== e.out.H) diverged("a different homography");
        if (e && result.tracking.inliers !== e.out.stats.inliers) diverged("another step's stats");
        if ((tracker.lock === null) !== (result.state === "LOST")) diverged("the lock and the state disagree");
        if (e && (e.out.ok ? null : e.out.loss) !== result.trackLoss) diverged(`loss ${result.trackLoss}`);
        const second = e !== null && e.r2 !== null;
        const charged = second ? 1 : 0;
        const pred = e && e.held ? predictHomography(e.previous, e.current) : null;
        rows.push({
            clip, arm, start, seed,
            proc: rows.length,
            frame: i,
            media: pts[i],
            state: result.state,
            reason: result.ok ? null : result.reason,
            step: stepped,
            held: e ? e.held : null,
            loss: result.trackLoss,
            inliers: result.tracking?.inliers ?? null,
            rms: result.tracking?.rmsError ?? null,
            matches: result.state === "TRACK" ? null : result.numMatches,
            detInliers: result.state === "TRACK" ? null : result.numInliers,
            prev: from?.prev ?? null,
            cur: from?.cur ?? null,
            sh: e ? brief(e.r1) : null,
            ss: second ? brief(e.r2) : null,
            kept: e ? e.kept : false,
            charged,
            Hd: result.state === "DETECT" ? [...result.H] : null,
            Ht: result.state === "TRACK" ? [...result.H] : null,
            H2: second && e.r2.ok ? [...e.r2.H] : null,
            last: e && e.held ? [...e.current] : null,
            pred: pred ? (pred.ok ? [...pred.H] : "none") : null,
        });
        if (result.state === "TRACK") from = { prev: from.cur, cur: i };
        else if (result.state === "DETECT") from = { prev: null, cur: i };
        else from = null;
        // `replayRun`'s busy time, and one more step for a second try.
        const busy = ACQUIRE_MS + (result.tracking ? STEP_MS : 0) + charged * STEP_MS + (result.state === "TRACK" ? 0 : DETECT_MS);
        i = nextFrameIndex(pts, i, busy);
    }
    return { records, rows };
}

/** Fatal check 2: where Z's records first differ from S's, and whether Z may differ there. */
function firstDifference(Z, S, pts) {
    const a = Z.records.map(strip);
    const b = S.records.map(strip);
    let d = 0;
    while (d < a.length && d < b.length && a[d] === b[d]) d++;
    if (d === a.length && d === b.length) return { at: null, kind: "none", ok: true };
    const z = Z.rows[d] ?? null;
    const s = S.rows[d] ?? null;
    if (z && s && z.frame === s.frame) {
        const ok = z.held === true && z.kept && same(z.sh, s.sh) && !s.sh.ok && same(z.last, s.last) && same(z.pred, s.pred);
        return { at: d, frame: z.frame, kind: "a second try kept", ok };
    }
    const p = d > 0 ? Z.rows[d - 1] : null;
    if (!p || !s) return { at: d, frame: z?.frame ?? null, kind: "elsewhere", ok: false };
    const base = ACQUIRE_MS + (p.step ? STEP_MS : 0) + (p.state === "TRACK" ? 0 : DETECT_MS);
    const ok = p.charged === 1 && p.ss !== null && (z ? z.frame : pts.length) === nextFrameIndex(pts, p.frame, base + STEP_MS) && s.frame === nextFrameIndex(pts, p.frame, base);
    return { at: d, frame: z?.frame ?? null, kind: "moved by the charge", ok };
}
function seeded(what, run) {
    const { value, reads } = countGlobalRandomReads(run);
    if (reads !== 0) throw new Error(`FATAL 3 ${what}: ${reads} read(s) of the global Math.random`);
    return value;
}

mkdirSync(OUT, { recursive: true });
const clip = basename(CLIP);
const { width: sw, height: sh, pts } = probe(CLIP);
const { width, height } = fitSize(sw, sh, PAGE_PROCESSING_BOX.width, PAGE_PROCESSING_BOX.height);
const frames = greyFrames(CLIP, width, height);
if (frames.length !== pts.length) throw new Error(`${clip}: ${frames.length} frames decoded, ${pts.length} times`);
const K = intrinsics(width, height);
const runs = [];
for (const k of starts) {
    const what = (a) => `${TAG} ${SCHEDULE} ${a} k${k}`;
    const plain = seeded(what("replayRun"), () =>
        replayRun({
            NftTracker, cv, target, targetPoints, detectMs: DETECT_MS, stepMs: STEP_MS, acquireMs: ACQUIRE_MS,
            frames: frames.slice(k), pts: pts.slice(k), K, mode: "tracking", order: null, options: {}, probe: null,
            loops: 1, unwrapped: false, seeding: runSeeding(k + 1, "frame"),
        }),
    ).map(strip);
    let S = null;
    for (const arm of arms) {
        const run = seeded(what(arm), () => armRun({ arm, clip, frames, pts, K, start: k }));
        let check;
        if (arm === "S") {
            const mine = run.records.map(strip);
            const bad = mine.length !== plain.length ? Math.min(mine.length, plain.length) : mine.findIndex((r, i) => r !== plain[i]);
            if (bad >= 0) throw new Error(`FATAL 1 ${what(arm)}: arm S differs from replayRun at record ${bad}`);
            if (run.rows.some((r) => r.ss !== null || r.charged !== 0)) throw new Error(`FATAL 1 ${what(arm)}: arm S ran or charged a second try`);
            check = `equal to replayRun, ${mine.length} records`;
            S = run;
        } else {
            check = firstDifference(run, S, pts);
            if (!check.ok) throw new Error(`FATAL 2 ${what(arm)}: first difference from S at record ${check.at}, ${check.kind}: not one Z may make`);
        }
        const text = run.rows.map((x) => JSON.stringify(x) + "\n").join("");
        writeFileSync(join(OUT, `${TAG}.${SCHEDULE}.${arm}.k${k}.frames.jsonl`), text);
        runs.push({ start: k, seed: k + 1, arm, processed: run.rows.length, check, framesSha256: sha(text) });
        console.error(`${what(arm)}: ${run.rows.length} rows; ${typeof check === "string" ? check : `first difference ${JSON.stringify(check)}`}`);
    }
}
writeFileSync(
    join(OUT, `${TAG}.${SCHEDULE}.${arms.join("+")}.summary.json`),
    JSON.stringify(
        {
            tag: TAG, head: git("rev-parse", "HEAD"), node: process.version,
            ffmpeg: execFileSync("ffmpeg", ["-version"]).toString().split("\n")[0].trim(),
            fixedSha256: fixedSha, scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))),
            target: { sha256: sha(wnft) },
            clip: { path: CLIP.replace(/\\/g, "/"), sha256: sha(readFileSync(CLIP)), source: [sw, sh], processing: [width, height], frames: pts.length },
            schedule: { name: SCHEDULE, stepMs: STEP_MS, acquireMs: ACQUIRE_MS, detectMs: DETECT_MS },
            starts, arms, globalRandomReads: 0, runs,
        },
        null,
        2,
    ) + "\n",
);
