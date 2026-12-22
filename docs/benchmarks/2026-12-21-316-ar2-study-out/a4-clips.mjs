/**
 * Part A, "do the clips show it?": a desktop replay of three clips with the shipped target, reading
 * each accepted TRACK step's correspondences from OUTSIDE `packages/`. It follows
 * `scripts/replay-clips.mjs`'s `--clips` forms: the same decoding (ffprobe, ffmpeg at the page's
 * processing box, bilinear, the page's luma), the same loop (`replayRun`, every frame, six loops,
 * frames stamped on the loops' timeline), the tracker's defaults, RANSAC seeded per frame. The
 * correspondences come the way `scripts/tuning-probe.mjs` gets its figures: a probe mirrors the
 * tracker's lock and runs the same step again with `trackFrame` from `dist/`, and stops the
 * script if the two ever disagree.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a4-clips.mjs
 *
 * Writes `out/clips-steps.jsonl` (one row per accepted TRACK step) and `out/clips-summary.json`.
 * There is no ground truth: nothing here says which steps are right.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hullArea, uGeom } from "./lib.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;

const { replayRun, loopPeriod } = await import(at("scripts/replay-run.mjs"));
const { runSeeding, seedingRefusal, countGlobalRandomReads } = await import(
    at("scripts/replay-seeding.mjs")
);
const { stepOptions } = await import(at("scripts/tuning-probe.mjs"));
const { PAGE_PROCESSING_BOX, targetCorners } = await import(at("examples/js/bench-metrics.mjs"));
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(
    at("packages/cv-backend-jsfeatnext/dist/index.js")
);
const { decode, NftTracker } = await import(at("packages/nft-tracker/dist/index.js"));
const { PatchOutcome, trackFrame, trackTarget } = await import(
    at("packages/nft-tracker/dist/tracking/track_frame.js")
);

const CLIPS = ["pinball-edge.mp4", "pinball-distance.mp4", "pinball-fast.mp4"];
/** `scripts/replay-clips.mjs`'s `M3_LOOPS` and `M3_COUNTED`: six loops, loops 1 to 4 counted. */
const LOOPS = 6;
const COUNTED = { firstLoop: 1, loopCount: 4 };
const SEED = 1;
const SEED_POLICY = "frame";
const STAT_KEYS = [
    "frameLevels",
    "culled",
    "attempted",
    "observed",
    "lost",
    "unconverged",
    "rejected",
    "failed",
    "inliers",
    "rmsError",
    "fitIterations",
    "fitConverged",
];
const sha = (x) => createHash("sha256").update(x).digest("hex");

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

const cv = await createJsfeatNextBackend();
{
    const refused = seedingRefusal(cv);
    if (refused) throw new Error(`--seed ${SEED}: ${refused}`);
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

/** A probe for one replay: mirrors the lock, re-runs each step, checks it against the tracker's, and keeps each accepted step's geometry. */
function studyProbe(clip, framesPerLoop) {
    let lock = null;
    let index = -1;
    const steps = [];
    let ran = 0;
    const diverged = (what) => {
        throw new Error(
            `${clip}: the study's probe diverged from the tracker at frame ${index}: ${what}`,
        );
    };
    return {
        steps,
        counts: () => ({ processed: index + 1, stepsRun: ran }),
        frame(frame, result) {
            index++;
            const stepped = result.tracking !== null && result.tracking !== undefined;
            if ((lock !== null) !== stepped)
                diverged(
                    `the tracker ${stepped ? "ran" : "did not run"} a step, the mirror lock says otherwise`,
                );
            if (lock !== null) {
                ran++;
                const { previous, current } = lock;
                const r = trackFrame(frame, track, previous, current, opts, null);
                for (const k of STAT_KEYS)
                    if (r.stats[k] !== result.tracking[k])
                        diverged(`${k}: probe ${r.stats[k]}, tracker ${result.tracking[k]}`);
                if (r.ok !== (result.state === "TRACK"))
                    diverged(`step ok ${r.ok}, state ${result.state}`);
                if (r.ok && r.H.some((v, i) => v !== result.H[i]))
                    diverged("a different homography");
                if (r.ok) {
                    const { src } = r.correspondences;
                    const w = r.weights;
                    const inl = [];
                    for (let c = 0; c < w.length; c++)
                        if (w[c] > 0) inl.push([src[2 * c], src[2 * c + 1]]);
                    const attempted = [];
                    for (let q = 0; q < target.patches.count; q++)
                        if (r.outcomes[q] !== PatchOutcome.Culled)
                            attempted.push([track.centres[2 * q], track.centres[2 * q + 1]]);
                    const ug = uGeom(r.H, src, w, grid);
                    steps.push({
                        clip,
                        index,
                        loop: Math.floor(index / framesPerLoop),
                        frame: index % framesPerLoop,
                        first: previous === null,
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
                    });
                }
            }
            if (result.state === "TRACK") lock = { previous: lock.current, current: result.H };
            else if (result.state === "DETECT") lock = { previous: null, current: result.H };
            else lock = null;
        },
    };
}

mkdirSync(OUT, { recursive: true });
const all = [];
const perClip = [];
for (const clip of CLIPS) {
    const path = join(WT, "examples/videos", clip);
    const { width: sw, height: sh, pts } = probe(path);
    const { width, height } = fitSize(
        sw,
        sh,
        PAGE_PROCESSING_BOX.width,
        PAGE_PROCESSING_BOX.height,
    );
    const frames = greyFrames(path, width, height);
    if (frames.length !== pts.length)
        throw new Error(`${clip}: ${frames.length} frames decoded, ${pts.length} timestamps`);
    const K = intrinsics(width, height);
    const p = studyProbe(clip, pts.length);
    const { value: records, reads } = countGlobalRandomReads(() =>
        replayRun({
            NftTracker,
            cv,
            target,
            targetPoints,
            detectMs: 83.2,
            frames,
            pts,
            K,
            mode: "tracking",
            stepMs: null,
            order: null,
            options: {},
            probe: p,
            loops: LOOPS,
            acquireMs: 20.4,
            unwrapped: true,
            seeding: runSeeding(SEED, SEED_POLICY),
        }),
    );
    if (reads !== 0)
        throw new Error(`${clip}: ${reads} read(s) of the global Math.random in a seeded run`);
    const states = {};
    for (const r of records) states[r.state] = (states[r.state] ?? 0) + 1;
    const c = p.counts();
    perClip.push({
        clip,
        sha256: sha(readFileSync(path)),
        source: `${sw}x${sh}`,
        processing: `${width}x${height}`,
        framesPerLoop: pts.length,
        loops: LOOPS,
        counted: COUNTED,
        clipSeconds: loopPeriod(pts),
        processed: c.processed,
        stepsRun: c.stepsRun,
        acceptedSteps: p.steps.length,
        states,
    });
    console.error(
        `${clip}: ${pts.length} frames a loop at ${width}x${height}, ${c.processed} processed, ${c.stepsRun} steps run beside the tracker's with no divergence, ${p.steps.length} accepted; states ${JSON.stringify(states)}`,
    );
    all.push(...p.steps);
}
const text = all.map((s) => JSON.stringify(s) + "\n").join("");
writeFileSync(join(OUT, "clips-steps.jsonl"), text);
const git = (...a) => execFileSync("git", a, { cwd: WT }).toString().trim();
const summary = {
    worktree: WT,
    head: git("rev-parse", "HEAD"),
    node: process.version,
    ffmpeg: execFileSync("ffmpeg", ["-version"]).toString().split("\n")[0].trim(),
    target: {
        path: "examples/targets/pinball.wnft",
        sha256: sha(wnft),
        width: W,
        height: Hh,
        patches: target.patches.count,
    },
    seed: SEED,
    seedPolicy: SEED_POLICY,
    schedule: "every frame",
    clips: perClip,
    steps: all.length,
    stepsSha256: sha(text),
    scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))),
};
writeFileSync(join(OUT, "clips-summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
