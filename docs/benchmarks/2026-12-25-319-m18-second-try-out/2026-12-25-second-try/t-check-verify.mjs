/**
 * Is the failure of T's check real? Read-only on saved files: nothing is replayed and T is not changed.
 * usage: node t-check-verify.mjs  ->  out/t-check-verify.txt
 * 1. The replay side against rows made by other code: arm S of the first check (a5-starts.mjs), where the schedule
 *    is the same as T's: for each kind of frame, the clip frames T and the saved schedule advance.
 * 2. The export side counted again, straight from the files.
 * 3. Beside: the exports' own medians clip by clip, and the LOST frames' times, which T does not use.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCHEDULES, WT, median } from "./common.mjs";
const U = (p) => new URL(p, import.meta.url);
const L = [];
const OLD = { D15: { stepMs: 15, acquireMs: 20.4, detectMs: 83.2 }, D25: SCHEDULES.D25 };
const adv = (s, fps) => {
    const f = (ms) => Math.ceil((ms * fps) / 1000 - 1e-9);
    return { track: f(s.acquireMs + s.stepMs), "step refused, detection": f(s.acquireMs + s.stepMs + s.detectMs), "no lock, detection": f(s.acquireMs + s.detectMs) };
};
L.push("1. clip frames advanced after each kind of frame (busy time ÷ the clip's frame gap, rounded up)");
for (const fps of [25, 30]) {
    for (const [n, s] of Object.entries({ T: SCHEDULES.T, ...OLD })) L.push(`   ${fps} fps, ${n}: ${JSON.stringify(adv(s, fps))}`);
    const kept = (s) => Math.ceil(((s.acquireMs + 2 * s.stepMs) * fps) / 1000 - 1e-9);
    const ref = (s) => Math.ceil(((s.acquireMs + 2 * s.stepMs + s.detectMs) * fps) / 1000 - 1e-9);
    L.push(`   ${fps} fps, a second try kept / refused: T ${kept(SCHEDULES.T)} / ${ref(SCHEDULES.T)}, D25 ${kept(OLD.D25)} / ${ref(OLD.D25)}`);
}
for (const [clip, p] of [["pinball-bench", "D25"], ["pinball-bench-table", "D15"], ["pinball-bench-table", "D25"]]) {
    const out = [];
    let t = 0, n = 0;
    for (let s = 1; s <= 8; s++) {
        const R = readFileSync(U(`../2026-12-25-two-starts/out/runs/${clip}.${p}.S.s${s}.frames.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.loop >= 1 && r.loop <= 4);
        const k = R.filter((r) => r.state === "TRACK").length;
        out.push(`${k}/${R.length} ${((100 * k) / R.length).toFixed(1)}`);
        t += k; n += R.length;
    }
    L.push(`   the first check's arm S, ${clip}, ${p}, seeds 1 to 8: ${out.join("; ")}; pooled ${((100 * t) / n).toFixed(2)}%`);
}
L.push("", "2 and 3. the exports");
const D = join(WT, "docs/benchmarks");
for (const set of ["wall", "table"]) {
    const F = readdirSync(D).filter((f) => new RegExp(`^2026-11-12-tab9-m9-${set}-\\d+\\.json$`).test(f)).flatMap((f) => JSON.parse(readFileSync(join(D, f), "utf8")).frames);
    const by = (s) => F.filter((r) => r.state === s);
    const m = (a, g) => median(a.map(g)).toFixed(2);
    const T = by("TRACK");
    L.push(`   ${set}: frames ${F.length}, TRACK ${T.length}, DETECT ${by("DETECT").length}, LOST ${by("LOST").length}; TRACK share ${((100 * T.length) / F.length).toFixed(2)}%`);
    L.push(`      medians, ms: step ${m(T, (r) => r.trackerTimings.trackMs)}, rest of a TRACK frame ${m(T, (r) => r.timings.total - r.trackerTimings.trackMs)}, whole TRACK frame ${m(T, (r) => r.timings.total)}; detection on DETECT frames ${m(by("DETECT"), (r) => r.trackerTimings.detectMs)}, on LOST frames ${m(by("LOST"), (r) => r.trackerTimings.detectMs)}; whole LOST frame ${m(by("LOST"), (r) => r.timings.total)}`);
}
writeFileSync(U("out/t-check-verify.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
