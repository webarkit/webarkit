/**
 * The loader on a clip stored sideways with a rotation tag: the same sizes, times and picture as on the committed clip.
 * usage: node loader-test.mjs <common.mjs to test> <sideways clip>
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const [lib, side] = process.argv.slice(2);
const { WT, at, greyFrames, probe } = await import(pathToFileURL(lib).href);
const { fitSize } = await import(at("examples/js/pinball-shared.mjs"));
const load = (path) => {
    const p = probe(path);
    const { width, height } = fitSize(p.width, p.height, 480, 360);
    return { size: `${p.width}x${p.height}`, proc: `${width}x${height}`, pts: p.pts, frames: greyFrames(path, width, height) };
};
const a = load(join(WT, "examples/videos/pinball-static.mp4"));
const b = load(side);
let bad = 0;
const is = (what, ok, text) => { if (!ok) bad++; console.log(`${ok ? "ok" : "FAILS"}: ${what}: ${text}`); };
is("the clip's size", a.size === b.size, `committed ${a.size}, sideways ${b.size}`);
is("the processing size", a.proc === "203x360" && b.proc === a.proc, `committed ${a.proc}, sideways ${b.proc}`);
is("the frame times", a.pts.length === b.pts.length && a.pts.every((t, i) => Math.abs(t - b.pts[i]) < 1e-4), `${a.pts.length} and ${b.pts.length} frames`);
if (a.proc === b.proc) {
    let most = 0, sum = 0, n = 0;
    a.frames.forEach((f, i) => f.data.forEach((v, j) => { const d = Math.abs(v - b.frames[i].data[j]); if (d > most) most = d; sum += d; n++; }));
    is("the picture, every pixel of every frame", most <= 2, `largest difference ${most} grey levels of 255, mean ${(sum / n).toFixed(4)}, ${n} pixels`);
} else is("the picture", false, "not the same shape");
console.log(bad ? `THE LOADER FAILS: ${bad}` : "THE LOADER PASSES");
process.exitCode = bad ? 1 : 0;
