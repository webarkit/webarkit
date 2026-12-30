/**
 * #320: the shipped tracker and the `secondTry` option against the rows of the second check, arms S and Z.
 *
 * usage: prove.mjs <schedule T|F> <tag> <clip.mp4>     env ST_WT the worktree, ST_STARTS the starts (default all 8)
 *
 * No override: `NftTracker` is built with no `secondTry` (S) or with `{ mode: "last-pose" }` (Z), and nothing of it is
 * replaced. The loop is a6-second-try.mjs's: the same clip, start, seed, policy and charge. The charge of a second
 * try is read from `result.secondTry`. Each row is written in a6's fields and order and the text is compared with
 * the saved file, bytes and SHA-256, the saved one also with its summary's hash.
 *
 * Where each field comes from:
 * - the tracker's result: state, reason, step, loss, inliers, rms, matches, detInliers, kept, charged, Hd, Ht, H2, and
 *   `sh` or `ss` where the result describes that step (sh: no second try, or a refused one; ss: a kept one);
 * - the lock mirrored from the results (TRACK: old current, then H; DETECT: none, then H; LOST: no lock), which the
 *   tracker's own lock is asserted equal to after every frame: held, prev, cur, last, pred;
 * - NOT EVIDENCE about the option: `sh` on a kept frame and `ss` on a refused one, which no result carries. They are
 *   recomputed by `trackFrame` on the mirrored lock; only `ss.loss` can be checked, against `result.secondTry.loss`.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.ST_WT ??= "D:/kalwalt-github/webarkit-wt/320-second-try";
const HERE = dirname(fileURLToPath(import.meta.url));
const SAVED = join(HERE, "..", "2026-12-25-second-try");
const { SCHEDULES, WT, at, git, greyFrames, probe, sha } = await import(`file:///${join(SAVED, "common.mjs").replace(/\\/g, "/")}`);
const [SCHEDULE, TAG, CLIP] = process.argv.slice(2);
const { stepMs: STEP_MS, acquireMs: ACQUIRE_MS, detectMs: DETECT_MS } = SCHEDULES[SCHEDULE];
const starts = (process.env.ST_STARTS ?? "0,1,2,3,4,5,6,7").split(",").map(Number);

const { runSeeding, countGlobalRandomReads } = await import(at("scripts/replay-seeding.mjs"));
const { PAGE_PROCESSING_BOX, nextFrameIndex } = await import(at("examples/js/bench-metrics.mjs"));
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(at("packages/cv-backend-jsfeatnext/dist/index.js"));
const { decode, NftTracker, predictHomography, DEFAULT_SECOND_TRY } = await import(at("packages/nft-tracker/dist/index.js"));
const { trackFrame } = await import(at("packages/nft-tracker/dist/tracking/track_frame.js"));

const cv = await createJsfeatNextBackend();
const wnft = readFileSync(join(WT, "examples/targets/pinball.wnft"));
const target = decode(new Uint8Array(wnft)).target;

// A stale build would run S twice: this one must know the option, and refuse a mode it does not.
if (DEFAULT_SECOND_TRY?.mode !== "off") throw new Error("the loaded build has no secondTry option");
{
    let refused = false;
    try {
        new NftTracker(cv, target, intrinsics(203, 360), { secondTry: { mode: "bogus" } });
    } catch (e) {
        refused = /secondTry\.mode/.test(e.message);
    }
    if (!refused) throw new Error("the loaded build does not refuse an unknown secondTry mode");
}

const brief = (ok, loss, s) => ({ ok, loss: ok ? null : loss, inliers: s.inliers, observed: s.observed, attempted: s.attempted, rms: s.rmsError });
const briefOf = (r) => brief(r.ok, r.loss, r.stats);
const same = (a, b) => a === b || (a !== null && b !== null && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

/** What a second try did, over a process: for the pyramid's question. */
const seen = { kept: 0, refused: 0, levels: {}, depthsDiffer: 0 };

function armRun({ arm, clip, frames, pts, K, start }) {
    const seed = start + 1;
    const seeding = runSeeding(seed, "frame");
    const options = { clock: () => 0, rngFor: seeding.rngFor };
    if (arm === "Z") options.secondTry = { mode: "last-pose" };
    const tracker = new NftTracker(cv, target, K, options);
    if (Object.hasOwn(tracker, "step") || Object.hasOwn(tracker, "processFrame")) throw new Error("the tracker is overridden");
    const pure = (frame, previous, current) => trackFrame(frame, tracker.track, previous, current, tracker.trackOptions, null);
    const rows = [];
    let lock = null;
    let from = null;
    for (let i = start; i < pts.length; ) {
        const fail = (what) => {
            throw new Error(`${clip} ${arm} k${start} frame ${i}: ${what}`);
        };
        seeding.frame(pts[i]);
        const r = tracker.process(frames[i], pts[i] * 1000);
        if (Object.hasOwn(r, "secondTry") !== (arm === "Z")) fail("the secondTry key is there or not against the arm");
        const stepped = r.tracking !== null;
        if (stepped !== (lock !== null)) fail("a step ran or not against the mirrored lock");
        const held = stepped ? lock.previous !== null : null;
        const t = arm === "Z" ? r.secondTry : null;
        if (t !== null && held !== true) fail("a second try off a held step");
        let sh = stepped ? brief(r.state === "TRACK", r.trackLoss, r.tracking) : null;
        let ss = null;
        if (t !== null) {
            const other = pure(frames[i], t.kept ? lock.previous : null, lock.current);
            const first = t.kept ? other : pure(frames[i], lock.previous, lock.current);
            const second = t.kept ? pure(frames[i], null, lock.current) : other;
            const depths = `${first.stats.frameLevels}+${second.stats.frameLevels}`;
            seen.levels[depths] = (seen.levels[depths] ?? 0) + 1;
            if (first.stats.frameLevels !== second.stats.frameLevels) seen.depthsDiffer++;
            seen[t.kept ? "kept" : "refused"]++;
            if (t.kept) {
                ss = sh;
                sh = briefOf(other);
            } else {
                ss = briefOf(other);
                if (ss.loss !== t.loss) fail(`second try refused for ${t.loss}, recomputed ${ss.loss}`);
            }
        }
        const pred = held ? predictHomography(lock.previous, lock.current) : null;
        const charged = t !== null ? 1 : 0;
        rows.push({
            clip, arm, start, seed,
            proc: rows.length,
            frame: i,
            media: pts[i],
            state: r.state,
            reason: r.ok ? null : r.reason,
            step: stepped,
            held,
            loss: r.trackLoss,
            inliers: r.tracking?.inliers ?? null,
            rms: r.tracking?.rmsError ?? null,
            matches: r.state === "TRACK" ? null : r.numMatches,
            detInliers: r.state === "TRACK" ? null : r.numInliers,
            prev: from?.prev ?? null,
            cur: from?.cur ?? null,
            sh,
            ss,
            kept: t !== null && t.kept,
            charged,
            Hd: r.state === "DETECT" ? [...r.H] : null,
            Ht: r.state === "TRACK" ? [...r.H] : null,
            H2: t !== null && t.kept ? [...r.H] : null,
            last: held ? [...lock.current] : null,
            pred: pred ? (pred.ok ? [...pred.H] : "none") : null,
        });
        if (r.state === "TRACK") {
            lock = { previous: lock.current, current: r.H };
            from = { prev: from.cur, cur: i };
        } else if (r.state === "DETECT") {
            lock = { previous: null, current: r.H };
            from = { prev: null, cur: i };
        } else {
            lock = null;
            from = null;
        }
        const own = tracker.lock;
        if ((own === null) !== (lock === null) || (lock && !(same(own.previous, lock.previous) && same(own.current, lock.current)))) fail("the tracker's lock is not the mirrored one");
        i = nextFrameIndex(pts, i, ACQUIRE_MS + (stepped ? STEP_MS : 0) + charged * STEP_MS + (r.state === "TRACK" ? 0 : DETECT_MS));
    }
    return rows;
}

const clip = basename(CLIP);
const summary = JSON.parse(readFileSync(join(SAVED, "out", "runs", `${TAG}.${SCHEDULE}.S+Z.summary.json`), "utf8"));
if (sha(readFileSync(CLIP)) !== summary.clip.sha256) throw new Error(`${clip}: not the summary's file`);
if (sha(wnft) !== summary.target.sha256) throw new Error("not the summary's target");
const { width: sw, height: sh, pts } = probe(CLIP);
const { width, height } = fitSize(sw, sh, PAGE_PROCESSING_BOX.width, PAGE_PROCESSING_BOX.height);
const frames = greyFrames(CLIP, width, height);
if (frames.length !== pts.length) throw new Error(`${clip}: ${frames.length} frames, ${pts.length} times`);
const K = intrinsics(width, height);
const files = [];
for (const k of starts) {
    for (const arm of ["S", "Z"]) {
        const { value: rows, reads } = countGlobalRandomReads(() => armRun({ arm, clip, frames, pts, K, start: k }));
        if (reads !== 0) throw new Error(`${reads} reads of Math.random`);
        const text = rows.map((x) => JSON.stringify(x) + "\n").join("");
        const saved = readFileSync(join(SAVED, "out", "runs", `${TAG}.${SCHEDULE}.${arm}.k${k}.frames.jsonl`), "utf8");
        const recorded = summary.runs.find((r) => r.start === k && r.arm === arm).framesSha256;
        if (sha(saved) !== recorded) throw new Error(`${TAG} ${SCHEDULE} ${arm} k${k}: the saved file is not its summary's`);
        let first = null;
        if (text !== saved) {
            const a = text.split("\n");
            const b = saved.split("\n");
            const j = a.findIndex((l, n) => l !== b[n]);
            const x = JSON.parse(a[j] || "{}");
            const y = JSON.parse(b[j] || "{}");
            first = { row: j, fields: Object.keys({ ...x, ...y }).filter((f) => JSON.stringify(x[f]) !== JSON.stringify(y[f])) };
        }
        files.push({ start: k, arm, rows: rows.length, kept: rows.filter((r) => r.kept).length, second: rows.filter((r) => r.charged).length, equal: text === saved, sha256: sha(text), first });
    }
}
mkdirSync(join(HERE, "out"), { recursive: true });
const out = { tag: TAG, schedule: SCHEDULE, head: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain"), node: process.version, trackerSha256: sha(readFileSync(join(WT, "packages/nft-tracker/dist/tracker.js"))), seen, files };
writeFileSync(join(HERE, "out", `prove.${process.env.ST_LABEL ?? "option"}.${TAG}.${SCHEDULE}.json`), JSON.stringify(out, null, 1) + "\n");
const equal = files.filter((f) => f.equal).length;
console.log(`${TAG} ${SCHEDULE}: ${equal} of ${files.length} files equal byte for byte; ${files.reduce((s, f) => s + f.rows, 0)} rows; second tries ${seen.kept + seen.refused}, kept ${seen.kept}; levels ${JSON.stringify(seen.levels)}`);
for (const f of files.filter((x) => !x.equal)) console.log(`  DIFFERS ${f.arm} k${f.start} ${JSON.stringify(f.first)}`);
process.exitCode = equal === files.length ? 0 : 1;
