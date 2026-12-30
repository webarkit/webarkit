/**
 * What a second try costs on this desktop, and how much of it is the frame's pyramid (#320, "The cost").
 * usage: cost.mjs <clip.mp4>   env ST_STARTS (default 0,1,2,3)
 *
 * hand-dim at the pace T, the run with the most second tries. The tracker runs with the option on. On every frame it
 * tried again, both steps are run REPEATS times more by `trackFrame` with a real clock, turn about, on the poses the
 * lock held, and each step's time is its median. Run alone: another process would be in the times.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
process.env.ST_WT ??= "D:/kalwalt-github/webarkit-wt/320-second-try";
const HERE = dirname(fileURLToPath(import.meta.url));
const { SCHEDULES, WT, at, greyFrames, probe, median } = await import(`file:///${join(HERE, "..", "2026-12-25-second-try", "common.mjs").replace(/\\/g, "/")}`);
const { stepMs, acquireMs, detectMs } = SCHEDULES.T;
const REPEATS = 15;
const { runSeeding } = await import(at("scripts/replay-seeding.mjs"));
const { PAGE_PROCESSING_BOX, nextFrameIndex } = await import(at("examples/js/bench-metrics.mjs"));
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(at("packages/cv-backend-jsfeatnext/dist/index.js"));
const { decode, NftTracker } = await import(at("packages/nft-tracker/dist/index.js"));
const { trackFrame } = await import(at("packages/nft-tracker/dist/tracking/track_frame.js"));
const cv = await createJsfeatNextBackend();
const target = decode(new Uint8Array(readFileSync(join(WT, "examples/targets/pinball.wnft")))).target;
const CLIP = process.argv[2];
const { width: sw, height: sh, pts } = probe(CLIP);
const { width, height } = fitSize(sw, sh, PAGE_PROCESSING_BOX.width, PAGE_PROCESSING_BOX.height);
const frames = greyFrames(CLIP, width, height);
const K = intrinsics(width, height);
const now = () => performance.now();
const tries = [];
const held = [];
for (const start of (process.env.ST_STARTS ?? "0,1,2,3").split(",").map(Number)) {
    const seeding = runSeeding(start + 1, "frame");
    const tracker = new NftTracker(cv, target, K, { secondTry: { mode: "last-pose" }, clock: now, rngFor: seeding.rngFor });
    for (let i = start; i < pts.length; ) {
        seeding.frame(pts[i]);
        const lock = tracker.lock;
        const r = tracker.process(frames[i], pts[i] * 1000);
        if (r.secondTry !== null) {
            const runs = { first: [], second: [] };
            for (let k = 0; k < REPEATS; k++) {
                runs.first.push(trackFrame(frames[i], tracker.track, lock.previous, lock.current, tracker.trackOptions, now).timings);
                runs.second.push(trackFrame(frames[i], tracker.track, null, lock.current, tracker.trackOptions, now).timings);
            }
            const m = (a, f) => median(a.map((x) => x[f]));
            tries.push({ kept: r.secondTry.kept, frameMs: r.timings.trackMs, first: m(runs.first, "trackMs"), second: m(runs.second, "trackMs"), secondPyramid: m(runs.second, "pyramidMs"), firstPyramid: m(runs.first, "pyramidMs") });
        } else if (r.state === "TRACK") held.push(r.timings.trackMs);
        i = nextFrameIndex(pts, i, acquireMs + (r.tracking ? stepMs : 0) + (r.secondTry ? stepMs : 0) + (r.state === "TRACK" ? 0 : detectMs));
    }
}
const med = (f) => median(tries.map(f));
const sum = (f) => tries.reduce((s, x) => s + f(x), 0);
const out = {
    secondTries: tries.length,
    kept: tries.filter((x) => x.kept).length,
    medianStepOnAHeldFrameMs: median(held),
    medianFirstStepMs: med((x) => x.first),
    medianSecondTryMs: med((x) => x.second),
    ratioSecondToFirst: med((x) => x.second / x.first),
    ratioSecondToAHeldStep: med((x) => x.second) / median(held),
    pyramidShareOfSecondTries: sum((x) => x.secondPyramid) / sum((x) => x.second),
    medianPyramidMs: med((x) => x.secondPyramid),
    maxPyramidMs: Math.max(...tries.map((x) => x.secondPyramid)),
};
writeFileSync(join(HERE, "out", "cost.json"), JSON.stringify(out, null, 1) + "\n");
console.log(out);
