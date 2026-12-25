/**
 * The facts of a clip before any arm runs, and one processed frame of it as a picture. No tracker runs.
 * It refuses a clip that is not shown at 720x1280, or with a gap more than 2 ms from 33.33 (00-fissato-nota-1.md, points 2 and 3).
 * usage: node clip-facts.mjs <tag=clip.mp4[@sha256]> ...  ->  out/clip-facts/<tag>.json, <tag>.png (the middle frame, as the tracker gets it)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCHEDULES, at, greyFrames, median, probe, sha } from "./common.mjs";
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const U = (p) => new URL(p, import.meta.url);
mkdirSync(U("out/clip-facts/"), { recursive: true });
let bad = 0;
for (const x of process.argv.slice(2)) {
    const tag = x.slice(0, x.indexOf("="));
    const [clip, want] = x.slice(x.indexOf("=") + 1).split("@");
    const hash = sha(readFileSync(clip));
    const p = probe(clip);
    const { width, height } = fitSize(p.width, p.height, 480, 360);
    const gaps = p.pts.slice(1).map((t, i) => (t - p.pts[i]) * 1000);
    const far = (ms) => gaps.map((g, i) => [i, g]).filter(([, g]) => Math.abs(g - 100 / 3) > ms + 5e-4);
    const frames = greyFrames(clip, width, height);
    const busy = SCHEDULES.F.stepMs + SCHEDULES.F.acquireMs;
    const why = [
        want && want !== hash ? `the hash given is ${want}` : null,
        p.width === 720 && p.height === 1280 ? null : `shown at ${p.width}x${p.height}, not 720x1280`,
        far(2).length ? `${far(2).length} gaps more than 2 ms from 33.33` : null,
        frames.length === p.pts.length ? null : `${frames.length} frames decoded, ${p.pts.length} times`,
    ].filter(Boolean);
    const facts = {
        clip, sha256: hash, stored: p.stored, rotation: p.rotation, shown: [p.width, p.height], processing: [width, height], frames: frames.length,
        seconds: p.pts.at(-1) - p.pts[0], gapsMs: { least: Math.min(...gaps), median: median(gaps), most: Math.max(...gaps) },
        beyond09: far(0.9).map(([i, g]) => [i, Number(g.toFixed(3))]), shorterThanF: gaps.filter((g) => g < busy - 1e-6).length, refused: why,
    };
    writeFileSync(U(`out/clip-facts/${tag}.json`), JSON.stringify(facts, null, 1) + "\n");
    const mid = frames[frames.length >> 1];
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${width}x${height}`, "-i", "-", "-frames:v", "1", fileURLToPath(U(`out/clip-facts/${tag}.png`))], { input: Buffer.from(mid.data) });
    console.log(`${tag}: ${hash}\n   stored ${p.stored.join("x")}, rotation ${p.rotation}, shown ${p.width}x${p.height}, processed ${width}x${height}; ${frames.length} frames, ${facts.seconds.toFixed(2)} s; gaps ${facts.gapsMs.least.toFixed(3)} to ${facts.gapsMs.most.toFixed(3)} ms, ${facts.beyond09.length} beyond 0.9 ms, ${facts.shorterThanF} shorter than F's ${busy.toFixed(1)}\n   ${why.length ? `REFUSED: ${why.join("; ")}` : "AS ASKED"}`);
    if (why.length) bad++;
}
process.exitCode = bad ? 1 : 0;
