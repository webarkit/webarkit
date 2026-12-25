/**
 * Beside the rule (00-fissato.md: "Accanto do ogni conteggio anche senza di loro, e dico se l'esito cambierebbe"):
 * the gain counted without the frames whose tracking step is a step across the loop.
 *
 * The rule's TRACK share is frames with state TRACK / frames processed, loops 1 to 4, all of them. Here the frames
 * on which a tracking step ran across the loop (row.step && row.cross) are left out of both counts. Read from the
 * rows; nothing else is used. It decides nothing.
 *
 * usage: node c6-gain-without-cross.mjs  ->  out/gain-without-cross.txt, out/read/gain-nc.json
 */
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { SIX, MAIN, SEEDS } from "./r1-read.mjs";

const U = (p) => new URL(p, import.meta.url);
const med = (v) => {
    const a = [...v].sort((x, y) => x - y);
    const n = a.length;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
};
const f4 = (x) => (x >= 0 ? "+" : "") + x.toFixed(4);
const SCHED = ["D15", "D25"];
const ARMS = ["S", "Z", "W"];

async function run(c, p, a, k) {
    const m = { processed: 0, track: 0, crossFrames: 0, crossTrack: 0 };
    const rl = createInterface({ input: createReadStream(fileURLToPath(U(`out/runs/${c}.${p}.${a}.s${k}.frames.jsonl`))), crlfDelay: Infinity });
    for await (const line of rl) {
        if (!line) continue;
        const r = JSON.parse(line);
        if (r.loop < 1 || r.loop > 4) continue;
        m.processed++;
        if (r.state === "TRACK") m.track++;
        if (r.step && r.cross) {
            m.crossFrames++;
            if (r.state === "TRACK") m.crossTrack++;
        }
    }
    return m;
}

const R = {};
for (const c of MAIN)
    for (const p of SCHED)
        for (const a of ARMS)
            for (const k of SEEDS) R[`${c}|${p}|${a}|${k}`] = await run(c, p, a, k);

const share = (m) => (100 * m.track) / m.processed;
const shareNC = (m) => (100 * (m.track - m.crossTrack)) / (m.processed - m.crossFrames);
const L = [];
const say = (x = "") => L.push(x);
const out = {};
say("BESIDE: the gain without the frames whose tracking step is a step across the loop (it decides nothing).");
say("TRACK share, arm - S on the same seed, percentage points, median of the 8 seeds; loops 1 to 4.");
say("with: as the rule counts (every processed frame). without: those frames left out of both counts.");
for (const a of ["Z", "W"]) {
    out[a] = {};
    for (const p of SCHED) {
        say(`\n--- ${a} on ${p}`);
        const rows = MAIN.map((c) => {
            const d = SEEDS.map((k) => share(R[`${c}|${p}|${a}|${k}`]) - share(R[`${c}|${p}|S|${k}`]));
            const dn = SEEDS.map((k) => shareNC(R[`${c}|${p}|${a}|${k}`]) - shareNC(R[`${c}|${p}|S|${k}`]));
            const x = (arm) => SEEDS.reduce((s, k) => s + R[`${c}|${p}|${arm}|${k}`].crossFrames, 0);
            const xt = (arm) => SEEDS.reduce((s, k) => s + R[`${c}|${p}|${arm}|${k}`].crossTrack, 0);
            return { clip: c, with: med(d), without: med(dn), crossS: x("S"), crossArm: x(a), crossTrackS: xt("S"), crossTrackArm: xt(a) };
        });
        for (const r of rows)
            say(`   ${r.clip.padEnd(20)} with ${f4(r.with).padStart(9)}  without ${f4(r.without).padStart(9)}  | frames left out, 8 seeds: S ${r.crossS} (TRACK ${r.crossTrackS}), ${a} ${r.crossArm} (TRACK ${r.crossTrackArm})`);
        const up = rows.filter((r) => SIX.includes(r.clip) && r.without >= 1.0).map((r) => r.clip);
        const down = rows.filter((r) => r.without < -0.5).map((r) => r.clip);
        const upWith = rows.filter((r) => SIX.includes(r.clip) && r.with >= 1.0).map((r) => r.clip);
        const downWith = rows.filter((r) => r.with < -0.5).map((r) => r.clip);
        const holds = up.length >= 2 && down.length === 0;
        const holdsWith = upWith.length >= 2 && downWith.length === 0;
        say(`   without: median >= 1.0 on ${up.length} of the six (${up.join(", ") || "none"}); < -0.5 on ${down.length} of the eight (${down.join(", ") || "none"})  ->  GAIN ${holds ? "would hold" : "would not hold"}`);
        say(`   with, as the rule counts: on ${upWith.length} of the six; < -0.5 on ${downWith.length}  ->  GAIN ${holdsWith ? "holds" : "does not hold"}${holds === holdsWith ? "  (the same)" : "  (IT CHANGES)"}`);
        const moved = rows.reduce((x, r) => Math.max(x, Math.abs(r.without - r.with)), 0);
        say(`   the largest change of a median: ${moved.toFixed(4)} points`);
        out[a][p] = { rows, up, down, holds, upWith, downWith, holdsWith, moved };
    }
}
writeFileSync(U("out/gain-without-cross.txt"), L.join("\n") + "\n");
writeFileSync(U("out/read/gain-nc.json"), JSON.stringify(out, null, 1) + "\n");
console.log(L.join("\n"));
