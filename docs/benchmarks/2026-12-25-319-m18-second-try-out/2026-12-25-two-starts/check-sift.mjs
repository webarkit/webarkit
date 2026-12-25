/**
 * The SIFT estimates of this check (s2-sift.py) against the ones M17 saved, where M17 has them: pinball-bench
 * (its second reading's out/bench-sift.json, target px to 480 x 270 px) and exit (its first reading's
 * out/s2-exit.json, pinball.jpg px to clip px, brought to the same frame here). usage: node check-sift.mjs  ->  out/check-sift.txt
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const L = [];
const say = (x = "") => L.push(x);
const project = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
const mul = (A, B) => Array.from({ length: 9 }, (_, k) => [0, 1, 2].reduce((s, m) => s + A[3 * Math.floor(k / 3) + m] * B[3 * m + (k % 3)], 0));
const Q = [
    [-0.5, -0.5],
    [511.5, -0.5],
    [511.5, 639.5],
    [-0.5, 639.5],
    [255.5, 319.5],
];
const gap = (a, b) => Math.max(...Q.map(([x, y]) => Math.hypot(project(a, x, y)[0] - project(b, x, y)[0], project(a, x, y)[1] - project(b, x, y)[1])));
{
    const a = J("out/sift/pinball-bench.json").frames;
    const b = J("../2026-12-24-316-tablet-pace/out/bench-sift.json");
    const same = a.filter((x, i) => JSON.stringify(x.H) === JSON.stringify(b[i].H) && x.nin === b[i].nin).length;
    say(`pinball-bench: ${a.length} frames here, ${b.length} in M17's; the same nine numbers and the same inliers in ${same}`);
}
{
    const a = J("out/sift/exit.json").frames;
    const b = J("../2026-12-24-316-exit-reading/out/s2-exit.json");
    const T = [0.375, 0, -0.3125, 0, 0.375, -0.3125, 0, 0, 1];
    const JJ = [614 / 512, 0, -0.4074, 0, 1.2, -0.3, 0, 0, 1];
    let both = 0;
    let worst = 0;
    let nin = 0;
    a.forEach((x, i) => {
        const h = b.H[i];
        if (!x.H || !h || !h.flat().every(Number.isFinite)) return;
        both++;
        worst = Math.max(worst, gap(x.H, mul(mul(T, h.flat()), JJ)));
        if (x.nin === b.nin[i]) nin++;
    });
    say(`exit: ${a.length} frames here, ${b.H.length} in M17's; an estimate in both for ${both}; the same inliers in ${nin}; the target's corners and centre apart by at most ${worst.toExponential(1)} px`);
}
say("");
for (const f of readdirSync(U("out/sift/")).filter((x) => /^(pinball|exit).*\.txt$/.test(x)).sort()) say(readFileSync(U("out/sift/" + f), "utf8").trim());
const all = readdirSync(U("out/sift/")).filter((x) => x.endsWith(".json")).map((x) => J("out/sift/" + x).frames);
say(`\n${all.length} clips, ${all.reduce((n, f) => n + f.length, 0)} frames, without an estimate ${all.reduce((n, f) => n + f.filter((x) => !x.H).length, 0)}`);
writeFileSync(U("out/check-sift.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
