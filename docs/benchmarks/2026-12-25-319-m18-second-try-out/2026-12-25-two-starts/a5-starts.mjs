/**
 * A second starting place for a held step: a copy of M17's a4-pace.mjs (second reading) with the arms.
 *
 * usage: a5-starts.mjs <schedule> <tag> <seeds, comma> <arms, comma> <clip.mp4>
 *   schedule  every, D15, D25: stepMs null, 15, 25; acquisition 20.4 ms and detection 83.2 ms, as M17's second reading
 *   arms      S, Z, W, B, Z0. S always runs first: every other arm is checked against it. Z0 is Z with no time charged.
 *   env       TS_WT          the worktree (default D:/kalwalt-github/webarkit-wt/two-starts)
 *             TS_ACQUIRE_MS  another acquisition (the table clip's 41.0 ms, beside)
 *             TS_OBSERVE     "mirror": from each held state of arm S, both starts on the frame mirrored left to right
 *             TS_TIMING      "1": the tracker's own trackMs of both starts, for arm B, to out/timing/
 *             TS_FAULT       a fault injected on purpose, to see a fatal check fire (out/negatives.txt); never set in a run
 *
 * Changed from a4-pace.mjs:
 * - the schedule loop is `scripts/replay-run.mjs`'s `replayRun`, copied, with one term added to the busy time:
 *   `stepMs` more for a frame on which a second start ran (as M11's `leverRun` charges its extra step);
 * - one `NftTracker` instance's `step` is overridden ({@link armRun}). The shipped step is always the prototype's
 *   own `step`. The second start is `trackFrame(frame, track, null, lock.current, the instance's options)` on the
 *   same frame, only on a held step (`lock.previous !== null`); a pose it gives sets the lock as the shipped step
 *   does, `previous` the old `current`;
 * - a4-pace.mjs's probe re-ran every step beside the tracker and stopped on a difference, which a kept second
 *   start is by design. Here the rows are written from inside the override, and the checks are the three fatal
 *   ones of 00-fissato.md: arm S against `replayRun` on an untouched `NftTracker` (every record but its timings),
 *   each arm's first difference from S, and no read of the global `Math.random`;
 * - a row's M17 fields keep their names, values and order (out/check-m17.txt compares them); `src`, `dst` and
 *   `weights` are not saved; the new fields are appended. README-rows.md says what each is.
 *
 * out/runs/<tag>.<schedule>.<arm>.s<seed>.frames.jsonl   one row per processed frame
 * out/runs/<tag>.<schedule>.<arm>.s<seed>.steps.jsonl    one row per accepted TRACK step
 * out/runs/<tag>.<schedule>.<arms>.s<seeds>.summary.json the run, its inputs and its checks
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hullArea, uGeom } from "./lib.mjs";

const WT = process.env.TS_WT ?? "D:/kalwalt-github/webarkit-wt/two-starts";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out", "runs");
const [SCHEDULE, TAG, SEEDS, ARMS, CLIP] = process.argv.slice(2);
const STEP_MS = { every: null, D15: 15, D25: 25 }[SCHEDULE];
if (STEP_MS === undefined) throw new Error(`unknown schedule ${SCHEDULE}`);
const ARM_NAMES = ["S", "Z", "W", "B", "Z0", "Zx", "Wx", "Sp"];
const arms = ["S", ...ARMS.split(",").filter((a) => a !== "S")];
for (const a of arms) if (!ARM_NAMES.includes(a)) throw new Error(`unknown arm ${a}`);
const seeds = SEEDS.split(",").map(Number);
const ACQUIRE_MS = process.env.TS_ACQUIRE_MS ? Number(process.env.TS_ACQUIRE_MS) : 20.4;
const DETECT_MS = 83.2;
const OBSERVE = process.env.TS_OBSERVE ?? null;
const TIMING = process.env.TS_TIMING === "1";
const FAULT = process.env.TS_FAULT ?? null;
/** #316's number: W runs the second start when the shipped step is accepted with this many inliers or fewer. */
const W_INLIERS = 13;

const sha = (x) => createHash("sha256").update(x).digest("hex");
/** No tracker runs before the rule is written down: the file and the hash recorded before the first run. */
const FIXED = join(HERE, "00-fissato.md");
const fixedSha = sha(readFileSync(FIXED));
const recorded = readFileSync(join(HERE, "out", "00-fissato.sha256"), "utf8").trim().split(/\s+/)[0];
if (fixedSha !== recorded) throw new Error(`00-fissato.md is ${fixedSha}, recorded ${recorded}`);
console.error(`00-fissato.md ${fixedSha}`);

const at = (rel) => pathToFileURL(join(WT, rel)).href;
const { replayRun, loopPeriod, loopTimes } = await import(at("scripts/replay-run.mjs"));
const { runSeeding, seedingRefusal, countGlobalRandomReads } = await import(
    at("scripts/replay-seeding.mjs")
);
const { stepOptions } = await import(at("scripts/tuning-probe.mjs"));
const { PAGE_PROCESSING_BOX, targetCorners, frameRecord, nextFrameIndex } = await import(
    at("examples/js/bench-metrics.mjs")
);
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(
    at("packages/cv-backend-jsfeatnext/dist/index.js")
);
const { decode, NftTracker, predictHomography } = await import(
    at("packages/nft-tracker/dist/index.js")
);
const { PatchOutcome, trackFrame, trackTarget } = await import(
    at("packages/nft-tracker/dist/tracking/track_frame.js")
);

/** `scripts/replay-clips.mjs`'s `M3_LOOPS` and `M3_COUNTED`: six loops, loops 1 to 4 counted. */
const LOOPS = 6;
const COUNTED = { firstLoop: 1, loopCount: 4 };
const SEED_POLICY = "frame";

/** `replay-clips.mjs`'s `probe`: the stream's size and every frame's time. */
function probe(path) {
    const json = JSON.parse(
        execFileSync(
            "ffprobe",
            [
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height:frame=pts_time",
                "-of",
                "json",
                path,
            ],
            { maxBuffer: 64 << 20 },
        ).toString(),
    );
    return {
        width: json.streams[0].width,
        height: json.streams[0].height,
        pts: json.frames.map((f) => Number(f.pts_time)),
    };
}
/** `replay-clips.mjs`'s `greyFrames`: ffmpeg's RGB at the processing size, the page's Rec. 601 luma. */
function greyFrames(path, width, height) {
    const rgb = execFileSync(
        "ffmpeg",
        [
            "-v",
            "error",
            "-i",
            path,
            "-fps_mode",
            "passthrough",
            "-vf",
            `scale=${width}:${height}:flags=bilinear`,
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        ],
        { maxBuffer: 1 << 30 },
    );
    const n = width * height;
    const frames = [];
    for (let o = 0; o + 3 * n <= rgb.length; o += 3 * n) {
        const data = new Uint8Array(n);
        for (let i = 0, p = o; i < n; i++, p += 3)
            data[i] = (rgb[p] * 0.299 + rgb[p + 1] * 0.587 + rgb[p + 2] * 0.114) | 0;
        frames.push({ data, width, height });
    }
    return frames;
}
/** The frame mirrored left to right (M11's `mirrored`, `2026-11-14-272-stage1-probe.mjs`). */
function mirrored(f) {
    const data = new Uint8Array(f.data.length);
    for (let y = 0; y < f.height; y++)
        for (let x = 0; x < f.width; x++)
            data[y * f.width + x] = f.data[y * f.width + (f.width - 1 - x)];
    return { data, width: f.width, height: f.height };
}

const cv = await createJsfeatNextBackend();
{
    const refused = seedingRefusal(cv);
    if (refused) throw new Error(refused);
}
const TARGET_PATH = join(WT, "examples/targets/pinball.wnft");
const wnft = readFileSync(TARGET_PATH);
const decoded = decode(new Uint8Array(wnft));
if (!decoded.ok) throw new Error(`${TARGET_PATH}: ${decoded.error}`);
const target = decoded.target;
const W = target.meta.widthPx;
const Hh = target.meta.heightPx;
const targetPoints = targetCorners(W, Hh);
/** #306's grid: the centres of an 8 x 8 grid of the target, target px. */
const grid = Array.from({ length: 64 }, (_, k) => [
    (((k % 8) + 0.5) / 8) * W - 0.5,
    ((Math.floor(k / 8) + 0.5) / 8) * Hh - 0.5,
]);
const track = trackTarget(target.patches, target.pyramid.scaleStep);
const opts = stepOptions({});

/** The fit's local scale at the target's centre: the root of the Jacobian's determinant there, frame px per target px. */
function apparentScale(H) {
    const x = (W - 1) / 2;
    const y = (Hh - 1) / 2;
    const w = H[6] * x + H[7] * y + H[8];
    const u = (H[0] * x + H[1] * y + H[2]) / w;
    const v = (H[3] * x + H[4] * y + H[5]) / w;
    const a = (H[0] - H[6] * u) / w;
    const b = (H[1] - H[7] * u) / w;
    const c = (H[3] - H[6] * v) / w;
    const d = (H[4] - H[7] * v) / w;
    return Math.sqrt(Math.abs(a * d - b * c));
}

/** A start's outcome, as the rows keep it. */
const brief = (r) => ({
    ok: r.ok,
    loss: r.ok ? null : r.loss,
    inliers: r.stats.inliers,
    observed: r.stats.observed,
    attempted: r.stats.attempted,
    rms: r.stats.rmsError,
});
/** A frame record without its two timing fields: what the fatal checks compare (M11's `strip`). */
const strip = (fr) => {
    const { timings, trackerTimings, ...rest } = fr;
    return JSON.stringify(rest);
};

/**
 * One replay of one arm: `replayRun`'s loop, copied, on a tracker whose `step` is overridden.
 * Returns the frame records (`frameRecord`'s, as `replayRun` returns them), the per-frame rows, the accepted
 * steps' rows, the mirror rows and the timings.
 */
function armRun({ arm, clip, frames, pts, K, seed }) {
    const charge = arm !== "Z0";
    /** Which rule the arm's second start follows. Beside (00-fissato-nota-1.md): Zx and Wx do not run it on a step across the loop; Sp is S charged one more step on a held step across the loop that it refuses. */
    const kind = { S: "S", Sp: "S", Z: "Z", Z0: "Z", Zx: "Z", W: "W", Wx: "W", B: "B" }[arm];
    const skipCross = arm === "Zx" || arm === "Wx";
    const phantom = arm === "Sp";
    const seeding = runSeeding(seed, SEED_POLICY);
    // `replayRun`'s own construction, with `options` {} and `mode` "tracking".
    const tracker = new NftTracker(cv, target, K, {
        detectionOnly: false,
        clock: () => performance.now(),
        rngFor: seeding.rngFor,
    });
    if (JSON.stringify(tracker.trackOptions) !== JSON.stringify(opts))
        throw new Error("the step options differ from the tracker's");
    const proto = Object.getPrototypeOf(tracker);
    const n = pts.length;
    const times = loopTimes(pts, LOOPS);
    const records = [];
    const rows = [];
    const steps = [];
    const mirror = [];
    const timing = [];
    /** What the step of the frame being processed did; null when no step ran. */
    let ev = null;
    /** Whether the step of the frame being processed starts from a pose of before the loop; set by the loop below. */
    let crossNow = false;
    let heldSteps = 0;
    let faultDone = false;

    tracker.step = function (frame) {
        if (ev !== null) throw new Error(`${clip} ${arm}: two steps on one frame`);
        const lock = this.lock;
        const held = lock.previous !== null;
        // The shipped step, by the shipped code: it also sets the lock as shipped.
        const r1 = proto.step.call(this, frame);
        ev = { held, previous: lock.previous, current: lock.current, r1, r2: null, kept: false, whatif: null };
        if (held) heldSteps++;
        let wants =
            held &&
            (kind === "B" ||
                (kind === "Z" && !r1.ok) ||
                (kind === "W" && (!r1.ok || r1.stats.inliers <= W_INLIERS)));
        if (skipCross && crossNow) wants = false;
        ev.phantom = phantom && held && crossNow && !r1.ok;
        // Faults, on purpose and only under TS_FAULT (out/negatives.txt). Each acts once: "s-acts", arm S
        // refuses a held step that the shipped step accepts, with no second start recorded; "s-second", arm S
        // runs a second start; "first-step", arm Z refuses a lock's first step that the shipped step accepts;
        // "random", arm Z reads the global Math.random.
        if (FAULT !== null && !faultDone) {
            const refuse =
                (FAULT === "s-acts" && kind === "S" && held && heldSteps >= 40) ||
                (FAULT === "first-step" && kind === "Z" && !held);
            if (refuse && r1.ok) {
                faultDone = true;
                this.lock = null;
                ev.out = { ok: false, loss: "poor-fit", stats: r1.stats, outcomes: r1.outcomes, timings: r1.timings };
                return ev.out;
            }
            if (FAULT === "s-second" && kind === "S" && held && heldSteps >= 40) {
                faultDone = true;
                wants = true;
            }
            if (FAULT === "random" && kind === "Z" && held && heldSteps >= 40) {
                faultDone = true;
                Math.random();
            }
        }
        let out = r1;
        if (wants) {
            const r2 = trackFrame(frame, this.track, null, lock.current, this.trackOptions, this.clock);
            ev.r2 = r2;
            // Z: the second, if accepted. W and B: the accepted one with more inliers, the shipped one on a tie.
            if (r2.ok && (!r1.ok || r2.stats.inliers > r1.stats.inliers)) {
                out = r2;
                ev.kept = true;
                this.lock = { previous: lock.current, current: r2.H };
            }
        } else if (kind === "S" && held && (!r1.ok || r1.stats.inliers <= W_INLIERS)) {
            // Beside, in arm S only, and never applied: what the second start would give from S's own state.
            ev.whatif = trackFrame(frame, this.track, null, lock.current, this.trackOptions, null);
        }
        if (OBSERVE === "mirror" && kind === "S" && held) {
            const m = mirrored(frame);
            ev.m1 = trackFrame(m, this.track, lock.previous, lock.current, this.trackOptions, null);
            ev.m2 = trackFrame(m, this.track, null, lock.current, this.trackOptions, null);
        }
        ev.out = out;
        return out;
    };

    /** Which frames of the loops' timeline the lock's two poses came from; null without a lock. */
    let from = null;
    let proc = -1;
    for (let k = 0; k < times.length; ) {
        const i = k % n;
        const loop = Math.floor(k / n);
        proc++;
        seeding.frame(pts[i]);
        ev = null;
        crossNow =
            from !== null && (from.cur < loop * n || (from.prev !== null && from.prev < loop * n));
        const timestampMs = times[k] * 1000;
        const result = tracker.process(frames[i], timestampMs);
        records.push(
            frameRecord({
                mode: "tracking",
                result,
                stageTimings: {},
                timestampMs,
                mediaTimeSeconds: pts[i],
                targetPoints,
                K,
            }),
        );
        const e = ev;
        const stepped = result.tracking !== null && result.tracking !== undefined;
        const diverged = (what) => {
            throw new Error(`${clip} ${arm} seed ${seed}: the rows diverged from the tracker at ${k}: ${what}`);
        };
        if ((from !== null) !== (e !== null) || stepped !== (e !== null))
            diverged(`a step ${e ? "ran" : "did not run"}, the lock's mirror says otherwise`);
        if (e && e.held !== (from.prev !== null)) diverged("held or first, the mirror says otherwise");
        if (e && e.out.ok !== (result.state === "TRACK")) diverged(`step ok ${e.out.ok}, state ${result.state}`);
        if (e && e.out.ok && result.H !== e.out.H) diverged("a different homography");
        if (e && result.tracking.inliers !== e.out.stats.inliers) diverged("another step's stats");
        if ((tracker.lock === null) !== (result.state === "LOST")) diverged("the lock and the state disagree");
        const cross = crossNow;
        const loss = result.trackLoss;
        if (e && (e.out.ok ? null : e.out.loss) !== loss) diverged(`loss ${loss}`);
        const second = e !== null && e.r2 !== null;
        // One more step's time for a second start that ran (or for Sp's phantom one); nothing on "every".
        const extra =
            STEP_MS === null ? 0 : (charge && second ? 1 : 0) + (e !== null && e.phantom ? 1 : 0);
        if (e && e.out.ok) {
            const r = e.out;
            const { src } = r.correspondences;
            const w = r.weights;
            const inl = [];
            for (let c = 0; c < w.length; c++) if (w[c] > 0) inl.push([src[2 * c], src[2 * c + 1]]);
            const attempted = [];
            for (let q = 0; q < target.patches.count; q++)
                if (r.outcomes[q] !== PatchOutcome.Culled)
                    attempted.push([track.centres[2 * q], track.centres[2 * q + 1]]);
            const ug = uGeom(r.H, src, w, grid);
            steps.push({
                clip,
                index: k,
                loop,
                frame: i,
                first: e.previous === null,
                inliers: r.stats.inliers,
                observed: r.stats.observed,
                attempted: r.stats.attempted,
                culled: r.stats.culled,
                rms: r.stats.rmsError,
                quality: r.quality,
                hull: hullArea(inl) / (W * Hh),
                hullAtt: hullArea(attempted) / (W * Hh),
                ug,
                u: r.stats.rmsError * ug,
                scale: apparentScale(r.H),
                media: pts[i],
                state: result.state,
                H: [...r.H],
                proc,
                prev: from.prev,
                cur: from.cur,
                cross,
                // Appended for the two starts.
                arm,
                seed,
                kept: e.kept ? "second" : "shipped",
            });
        }
        {
            const t = result.tracking;
            const near = e !== null && e.held && (!e.r1.ok || e.r1.stats.inliers <= W_INLIERS);
            const pred = near ? predictHomography(e.previous, e.current) : null;
            rows.push({
                clip,
                loop,
                frame: i,
                media: pts[i],
                state: result.state,
                reason: result.ok ? null : result.reason,
                step: stepped,
                loss,
                attempted: t?.attempted ?? null,
                observed: t?.observed ?? null,
                unconverged: t?.unconverged ?? null,
                rejected: t?.rejected ?? null,
                lost: t?.lost ?? null,
                stepInliers: t?.inliers ?? null,
                rms: t?.rmsError ?? null,
                matches: result.state === "TRACK" ? null : result.numMatches,
                detInliers: result.state === "TRACK" ? null : result.numInliers,
                H: result.state === "DETECT" ? [...result.H] : null,
                proc,
                prev: from?.prev ?? null,
                cur: from?.cur ?? null,
                cross,
                // Appended for the two starts.
                arm,
                seed,
                k,
                time: times[k],
                held: e ? e.held : null,
                Ht: result.state === "TRACK" ? [...result.H] : null,
                sh: e ? brief(e.r1) : null,
                ss: second ? { ...brief(e.r2), kept: e.kept } : null,
                wi: e && e.whatif ? brief(e.whatif) : null,
                H1: e && (second || e.whatif) && e.r1.ok ? [...e.r1.H] : null,
                H2: second && e.r2.ok ? [...e.r2.H] : e && e.whatif && e.whatif.ok ? [...e.whatif.H] : null,
                pred: pred ? (pred.ok ? [...pred.H] : "none") : null,
                last: near ? [...e.current] : null,
                charged: extra,
            });
        }
        if (e && e.m1)
            mirror.push({ clip, loop, frame: i, k, cross, seed, real: brief(e.r1), m1: brief(e.m1), m2: brief(e.m2) });
        if (TIMING && e && e.held)
            timing.push([e.r1.timings.trackMs, e.r2 ? e.r2.timings.trackMs : null, e.r1.ok ? 1 : 0]);
        if (result.state === "TRACK") from = { prev: from.cur, cur: k };
        else if (result.state === "DETECT") from = { prev: null, cur: k };
        else from = null;
        if (STEP_MS === null) {
            k++;
            continue;
        }
        // `replayRun`'s busy time, and `extra` more steps' time.
        const busy =
            ACQUIRE_MS +
            (result.tracking ? STEP_MS : 0) +
            extra * STEP_MS +
            (result.state === "TRACK" ? 0 : DETECT_MS);
        k = nextFrameIndex(times, k, busy);
    }
    return { records, rows, steps, mirror, timing, charge };
}

/**
 * Fatal check 2: where an arm's records first differ from S's, and whether that is allowed. Allowed: no
 * difference; a frame on which the arm ran its second start on a held step; or the frame after a charged
 * second start, different because it is another frame of the clip (or absent: the charge ended the run).
 */
function firstDifference(run, S) {
    const a = run.records.map(strip);
    const m = Math.min(a.length, S.stripped.length);
    let d = -1;
    for (let i = 0; i < m; i++)
        if (a[i] !== S.stripped[i]) {
            d = i;
            break;
        }
    if (d < 0 && a.length !== S.stripped.length) d = m;
    if (d < 0) return { at: null, kind: "none", ok: true };
    const here = d < run.rows.length ? run.rows[d] : null;
    if (here && here.ss !== null && here.held === true) return { at: d, kind: "second-start", ok: true };
    const before = d > 0 ? run.rows[d - 1] : null;
    const charged = before !== null && before.charged > 0 && before.held === true;
    const moved =
        d >= run.records.length
            ? d < S.records.length
            : d < S.records.length && run.records[d].mediaTimeSeconds !== S.records[d].mediaTimeSeconds;
    if (charged && moved) return { at: d, kind: "moved-by-charge", ok: true };
    return { at: d, kind: "elsewhere", ok: false };
}

function seeded(what, run) {
    const { value, reads } = countGlobalRandomReads(run);
    if (reads !== 0) throw new Error(`${what}: ${reads} read(s) of the global Math.random in a seeded run`);
    return value;
}

mkdirSync(OUT, { recursive: true });
const clip = basename(CLIP);
const { width: sw, height: sh, pts } = probe(CLIP);
const { width, height } = fitSize(sw, sh, PAGE_PROCESSING_BOX.width, PAGE_PROCESSING_BOX.height);
const frames = greyFrames(CLIP, width, height);
if (frames.length !== pts.length)
    throw new Error(`${clip}: ${frames.length} frames decoded, ${pts.length} timestamps`);
const K = intrinsics(width, height);
const perSeed = [];
for (const seed of seeds) {
    const what = (a) => `${TAG} ${SCHEDULE} ${a} seed ${seed}`;
    // Fatal check 1: the plain tracker, by the repository's own loop. At seed 1, as the brief says; TS_PLAIN=all for every seed.
    const plain = !(seed === 1 || process.env.TS_PLAIN === "all") ? null : seeded(what("replayRun"), () =>
        replayRun({
            NftTracker,
            cv,
            target,
            targetPoints,
            detectMs: DETECT_MS,
            frames,
            pts,
            K,
            mode: "tracking",
            stepMs: STEP_MS,
            order: null,
            options: {},
            probe: null,
            loops: LOOPS,
            acquireMs: ACQUIRE_MS,
            unwrapped: true,
            seeding: runSeeding(seed, SEED_POLICY),
        }),
    ).map(strip);
    let S = null;
    const checks = { plainRecords: plain ? plain.length : null, armS: null, first: {} };
    for (const arm of arms) {
        const run = seeded(what(arm), () => armRun({ arm, clip, frames, pts, K, seed }));
        if (arm === "S") {
            const mine = run.records.map(strip);
            if (plain) {
                let bad = mine.length === plain.length ? -1 : Math.min(mine.length, plain.length);
                for (let i = 0; i < Math.min(mine.length, plain.length); i++)
                    if (mine[i] !== plain[i]) {
                        bad = i;
                        break;
                    }
                if (bad >= 0)
                    throw new Error(
                        `FATAL 1 ${what(arm)}: arm S differs from replayRun at record ${bad} (${mine.length} records, replayRun ${plain.length})`,
                    );
            }
            if (run.rows.some((r) => r.ss !== null || r.charged !== 0))
                throw new Error(`FATAL 1 ${what(arm)}: arm S ran or charged a second start`);
            checks.armS = plain ? `equal to replayRun, ${mine.length} records` : "not compared with replayRun at this seed";
            S = { records: run.records, stripped: mine };
        } else {
            const d = firstDifference(run, S);
            if ((arm === "Zx" || arm === "Wx") && run.rows.some((r) => r.cross && r.ss !== null))
                throw new Error(`FATAL 2 ${what(arm)}: a second start on a step across the loop`);
            if (arm === "Sp" && run.rows.some((r) => r.ss !== null))
                throw new Error(`FATAL 2 ${what(arm)}: arm Sp ran a second start`);
            if (!d.ok)
                throw new Error(
                    `FATAL 2 ${what(arm)}: first difference from S at record ${d.at}, where no second start ran on a held step and none was charged on the record before`,
                );
            checks.first[arm] = d;
        }
        const states = {};
        for (const r of run.rows) states[r.state] = (states[r.state] ?? 0) + 1;
        const base = join(OUT, `${TAG}.${SCHEDULE}.${arm}.s${seed}`);
        const text = run.rows.map((x) => JSON.stringify(x) + "\n").join("");
        const stepsText = run.steps.map((x) => JSON.stringify(x) + "\n").join("");
        writeFileSync(`${base}.frames.jsonl`, text);
        writeFileSync(`${base}.steps.jsonl`, stepsText);
        if (run.mirror.length) {
            mkdirSync(join(HERE, "out", "mirror"), { recursive: true });
            writeFileSync(
                join(HERE, "out", "mirror", `${TAG}.${SCHEDULE}.s${seed}.mirror.jsonl`),
                run.mirror.map((x) => JSON.stringify(x) + "\n").join(""),
            );
        }
        if (TIMING && run.timing.length) {
            mkdirSync(join(HERE, "out", "timing"), { recursive: true });
            writeFileSync(
                join(HERE, "out", "timing", `${TAG}.${SCHEDULE}.${arm}.s${seed}.json`),
                JSON.stringify(run.timing),
            );
        }
        const second = run.rows.filter((r) => r.ss !== null);
        perSeed.push({
            seed,
            arm,
            processed: run.rows.length,
            states,
            acceptedSteps: run.steps.length,
            secondStarts: second.length,
            secondAccepted: second.filter((r) => r.ss.ok).length,
            secondKept: second.filter((r) => r.ss.kept).length,
            framesSha256: sha(text),
            stepsSha256: sha(stepsText),
        });
        console.error(
            `${what(arm)}: ${run.rows.length} processed, states ${JSON.stringify(states)}, second starts ${second.length} (accepted ${second.filter((r) => r.ss.ok).length}, kept ${second.filter((r) => r.ss.kept).length})${arm === "S" ? `; ${checks.armS}` : `; first difference from S: ${JSON.stringify(checks.first[arm])}`}`,
        );
    }
    perSeed.push({ seed, checks, globalRandomReads: 0 });
}
const git = (...a) => execFileSync("git", a, { cwd: WT }).toString().trim();
writeFileSync(
    join(OUT, `${TAG}.${SCHEDULE}.${arms.join("+")}.s${seeds.join(",")}.summary.json`),
    JSON.stringify(
        {
            worktree: WT,
            head: git("rev-parse", "HEAD"),
            node: process.version,
            ffmpeg: execFileSync("ffmpeg", ["-version"]).toString().split("\n")[0].trim(),
            fixedSha256: fixedSha,
            target: { path: "examples/targets/pinball.wnft", sha256: sha(wnft), width: W, height: Hh, patches: target.patches.count },
            clip: {
                tag: TAG,
                file: clip,
                sha256: sha(readFileSync(CLIP)),
                source: `${sw}x${sh}`,
                processing: `${width}x${height}`,
                framesPerLoop: pts.length,
                clipSeconds: loopPeriod(pts),
            },
            loops: LOOPS,
            counted: COUNTED,
            seedPolicy: SEED_POLICY,
            schedule: { name: SCHEDULE, stepMs: STEP_MS, acquireMs: ACQUIRE_MS, detectMs: DETECT_MS },
            arms,
            observe: OBSERVE,
            timing: TIMING,
            fault: FAULT,
            runs: perSeed,
            scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))),
        },
        null,
        2,
    ) + "\n",
);
if (!existsSync(join(OUT, `${TAG}.${SCHEDULE}.${arms.join("+")}.s${seeds.join(",")}.summary.json`)))
    throw new Error("the summary was not written");
