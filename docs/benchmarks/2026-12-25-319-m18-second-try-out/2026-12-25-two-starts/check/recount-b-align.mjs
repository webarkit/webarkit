// recount-b-align.mjs — is frame i of the rows frame i of the estimates?
// For the every-frame run of S (seed 1) of each clip: the median, over the accepted steps on the counted
// loops, of e in target px against the estimate of frame + d, for d from −2 to 2. If the rows and the
// estimates number the frames alike, the least median is at d = 0. On exit-board the same against R1.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "..", "out");
const REFERENCE = path.resolve(HERE, "..", "..", "2026-12-24-316-exit-reading", "out", "s3-reference.json");
const CLIPS = ["pinball-bench", "pinball-bench-table", "pinball-fast", "pinball-fast-locked", "pinball-distance", "pinball-edge", "exit", "exit-board", "pinball-static", "pinball-tilt-cross", "pinball-tilt-mid", "pinball-tilt-sweep"];
const grid = [];
for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) grid.push([(i + 0.5) * 64 - 0.5, (j + 0.5) * 80 - 0.5]);
const put = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
const det3 = (H) => H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]);
const scale = (M) => {
    const w = M[6] * 255.5 + M[7] * 319.5 + M[8];
    return Math.sqrt(Math.abs(det3(M) / (w * w * w)));
};
const eT = (H, M) => {
    let s = 0;
    for (const [x, y] of grid) {
        const a = put(H, x, y);
        const b = put(M, x, y);
        s += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    }
    return Math.sqrt(s / 64) / scale(M);
};
const median = (a) => {
    const s = [...a].sort((x, y) => x - y);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const lines = [];
const say = (s) => {
    lines.push(s);
    console.log(s);
};
say("median e (target px) of S's accepted steps, every frame, seed 1, counted loops, against the estimate of frame + d");
say("clip                   against   steps     d=-2     d=-1      d=0      d=+1     d=+2   least at");
let bad = 0;
for (const clip of CLIPS) {
    const rows = fs
        .readFileSync(path.join(OUT, "runs", `${clip}.every.S.s1.frames.jsonl`), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((r) => r.loop >= 1 && r.loop <= 4 && r.state === "TRACK");
    const sources = [["SIFT", JSON.parse(fs.readFileSync(path.join(OUT, "sift", `${clip}.json`), "utf8")).frames.map((f) => f.H)]];
    if (clip === "exit-board") sources.push(["R1", JSON.parse(fs.readFileSync(REFERENCE, "utf8")).frames.map((f) => f.R1)]);
    for (const [name, est] of sources) {
        const med = [];
        for (let d = -2; d <= 2; d++) {
            const v = [];
            for (const r of rows) {
                const M = est[r.frame + d];
                if (M) v.push(eT(r.Ht, M));
            }
            med.push(median(v));
        }
        const least = med.indexOf(Math.min(...med)) - 2;
        if (least !== 0) bad++;
        say(`${clip.padEnd(22)} ${name.padEnd(7)} ${String(rows.length).padStart(7)} ${med.map((m) => m.toFixed(3).padStart(8)).join(" ")}   d=${least}${least !== 0 ? "  NOT AT 0" : ""}`);
    }
}
say(`clips and sources whose least median is not at d = 0: ${bad}`);
fs.writeFileSync(path.join(HERE, "recount-b-align.txt"), lines.join("\n") + "\n");
