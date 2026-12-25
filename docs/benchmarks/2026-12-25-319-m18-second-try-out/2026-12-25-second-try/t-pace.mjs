/**
 * The tablet's pace T, and its check (the brief's A2). No arm runs here: only the shipped tracker, by the
 * repository's own `replayRun`.
 *
 * usage: node t-pace.mjs   ->  out/t-values.txt, out/t-values.json, out/t-check.txt
 *
 * How it is read, written before the replay ran:
 * - the exports are the sixteen of docs/benchmarks/2026-11-12-tab9-m9-{table,wall}-*.json, all synchronous and in
 *   tracking mode (checked here); their `frames` cover loops 1 to 4, and all of them are pooled;
 * - T goes into `replayRun`'s own busy time: `acquireMs` is the rest of a frame, `stepMs` the step, `detectMs` the
 *   detection. The next frame is the first at or after this frame's time plus the busy time. A LOST frame is
 *   charged the DETECT frames' detection, as the brief's three medians say;
 * - "looped as on the tablet": six loops, loops 1 to 4 read, seed 1, seed policy "frame", as the exports have;
 * - the TRACK share: TRACK frames ÷ processed frames, clip by clip, against that clip's eight exports pooled.
 *   Within 5 points is |difference| <= 5;
 * - the advance after a TRACK frame: clip frames from it to the next processed one, modulo the clip's length at a
 *   wrap. The most frequent must be 2 in the exports and in the replay, clip by clip;
 * - seed 1 decides. Seeds 1 to 8 pooled are beside: if they say otherwise, the report says so.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCHEDULES, WT, at, git, greyFrames, median, probe, sha } from "./common.mjs";
const U = (p) => new URL(p, import.meta.url);

const D = join(WT, "docs/benchmarks");
const files = readdirSync(D).filter((f) => /^2026-11-12-tab9-m9-(table|wall)-\d+\.json$/.test(f)).sort();
if (files.length !== 16) throw new Error(`${files.length} exports, not 16`);
const step = [];
const rest = [];
const detect = [];
const exp = { table: [], wall: [] };
const L = [];
for (const f of files) {
    const text = readFileSync(join(D, f), "utf8");
    const j = JSON.parse(text);
    if (j.detection.path !== "sync" || j.mode !== "tracking" || j.seed !== 1 || j.seedPolicy !== "frame" || j.loops.firstLoop !== 1 || j.loops.loopCount !== 4) throw new Error(`${f}: not the run expected`);
    for (const r of j.frames) {
        if (r.state === "TRACK") {
            step.push(r.trackerTimings.trackMs);
            rest.push(r.timings.total - r.trackerTimings.trackMs);
        }
        if (r.state === "DETECT") detect.push(r.trackerTimings.detectMs);
    }
    exp[f.includes("table") ? "table" : "wall"].push(j);
    L.push(`${f} ${sha(text)} ${j.bundledClip}, ${j.frames.length} frames`);
}
const v = { step: median(step), rest: median(rest), detect: median(detect) };
const round = (x) => Math.round(x * 100) / 100;
const T = { stepMs: round(v.step), acquireMs: round(v.rest), detectMs: round(v.detect) };
L.push(
    "",
    `the step: median trackMs of ${step.length} TRACK frames ${v.step} -> ${T.stepMs} ms`,
    `the rest of a frame: median (total - trackMs) of the same frames ${v.rest} -> ${T.acquireMs} ms`,
    `the detection: median detectMs of ${detect.length} DETECT frames ${v.detect} -> ${T.detectMs} ms`,
    `a second try is charged one more step: ${T.stepMs} ms`,
);
if (JSON.stringify(T) !== JSON.stringify(SCHEDULES.T)) throw new Error(`common.mjs's T is ${JSON.stringify(SCHEDULES.T)}, the exports give ${JSON.stringify(T)}`);
writeFileSync(U("out/t-values.json"), JSON.stringify({ ...T, trackFrames: step.length, detectFrames: detect.length, raw: v }, null, 2) + "\n");
writeFileSync(U("out/t-values.txt"), L.join("\n") + "\n");
console.log(L.slice(-4).join("\n"));

const { replayRun } = await import(at("scripts/replay-run.mjs"));
const { runSeeding, seedingRefusal, countGlobalRandomReads } = await import(at("scripts/replay-seeding.mjs"));
const { PAGE_PROCESSING_BOX, targetCorners, framesAt } = await import(at("examples/js/bench-metrics.mjs"));
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const { createJsfeatNextBackend, intrinsics } = await import(at("packages/cv-backend-jsfeatnext/dist/index.js"));
const { decode, NftTracker } = await import(at("packages/nft-tracker/dist/index.js"));
const cv = await createJsfeatNextBackend();
if (seedingRefusal(cv)) throw new Error(seedingRefusal(cv));
const { target } = decode(new Uint8Array(readFileSync(join(WT, "examples/targets/pinball.wnft"))));

const LOOPS = 6;
const C = [`head ${git("rev-parse", "HEAD")}, node ${process.version}; T ${JSON.stringify(T)}`];
const mode = (h) => Number(Object.entries(h).sort((a, b) => b[1] - a[1])[0][0]);
const hist = (h) => Object.entries(h).map(([k, n]) => `${k}: ${n}`).join(", ");
let pass = true;
for (const [set, clip] of [["wall", "pinball-bench.mp4"], ["table", "pinball-bench-table.mp4"]]) {
    const path = join(WT, "examples/videos", clip);
    const { width: sw, height: sh, pts } = probe(path);
    const { width, height } = fitSize(sw, sh, PAGE_PROCESSING_BOX.width, PAGE_PROCESSING_BOX.height);
    const n = pts.length;
    /** Share and advances of one run's records over loops 1 to 4. `idx` the clip frame of each record, `next` that of the record after the last one read. */
    const read = (recs, idx, acc) => {
        for (let i = 0; i < recs.length; i++) {
            acc.n++;
            if (recs[i].state !== "TRACK") continue;
            acc.track++;
            if (i + 1 >= recs.length) continue;
            const d = (idx[i + 1] - idx[i] + n) % n;
            acc.adv[d] = (acc.adv[d] ?? 0) + 1;
        }
        return acc;
    };
    const zero = () => ({ n: 0, track: 0, adv: {} });
    const E = zero();
    const each = [];
    for (const j of exp[set]) {
        if (j.bundledClip !== clip || j.processingResolution.width !== width) throw new Error(`${clip}: another clip or size in the exports`);
        const idx = framesAt(pts, j.frames.map((r) => r.mediaTimeSeconds));
        const one = read(j.frames, idx, zero());
        each.push(((100 * one.track) / one.n).toFixed(1));
        read(j.frames, idx, E);
    }
    const frames = greyFrames(path, width, height);
    if (frames.length !== n) throw new Error(`${clip}: ${frames.length} frames, ${n} times`);
    const run = (seed) => {
        const { value, reads } = countGlobalRandomReads(() =>
            replayRun({
                NftTracker, cv, target, targetPoints: targetCorners(target.meta.widthPx, target.meta.heightPx),
                detectMs: T.detectMs, stepMs: T.stepMs, acquireMs: T.acquireMs,
                frames, pts, K: intrinsics(width, height), mode: "tracking", order: null, options: {}, probe: null,
                loops: LOOPS, unwrapped: true, seeding: runSeeding(seed, "frame"),
            }),
        );
        if (reads) throw new Error(`${reads} reads of the global Math.random`);
        const idx = framesAt(pts, value.map((r) => r.mediaTimeSeconds));
        let loop = 0;
        const loops = idx.map((f, i) => (i > 0 && f <= idx[i - 1] ? ++loop : loop));
        const keep = value.map((_, i) => i).filter((i) => loops[i] >= 1 && loops[i] <= 4);
        return { recs: keep.map((i) => value[i]), idx: keep.map((i) => idx[i]) };
    };
    const all = zero();
    let one = null;
    const seeds = [];
    for (let s = 1; s <= 8; s++) {
        const r = run(s);
        const a = read(r.recs, r.idx, zero());
        if (s === 1) one = a;
        seeds.push(((100 * a.track) / a.n).toFixed(1));
        read(r.recs, r.idx, all);
    }
    const share = (a) => (100 * a.track) / a.n;
    const d = share(one) - share(E);
    const okS = Math.abs(d) <= 5;
    const okA = mode(E.adv) === 2 && mode(one.adv) === 2;
    if (!okS || !okA) pass = false;
    C.push(
        "",
        `${clip}, ${n} frames, ${width}x${height}`,
        `  exports, eight runs pooled: TRACK ${E.track} of ${E.n}, ${share(E).toFixed(2)}%; each ${each.join(" ")}; advance after TRACK ${hist(E.adv)}; most frequent ${mode(E.adv)}`,
        `  replay on T, seed 1:        TRACK ${one.track} of ${one.n}, ${share(one).toFixed(2)}%; advance after TRACK ${hist(one.adv)}; most frequent ${mode(one.adv)}`,
        `  difference ${d.toFixed(2)} points: ${okS ? "within 5" : "MORE THAN 5"}; the most frequent advance: ${okA ? "2 in both" : "NOT 2 IN BOTH"}`,
        `  beside, seeds 1 to 8 pooled: ${share(all).toFixed(2)}% (difference ${(share(all) - share(E)).toFixed(2)}); each ${seeds.join(" ")}; most frequent advance ${mode(all.adv)}`,
    );
}
C.push("", pass ? "T'S CHECK PASSED" : "T'S CHECK FAILED");
writeFileSync(U("out/t-check.txt"), C.join("\n") + "\n");
console.log(C.join("\n"));
