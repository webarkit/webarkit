/**
 * Part A, the clips read: from `out/clips-steps.jsonl` (the accepted TRACK steps of the desktop
 * replay), the distributions of the inliers, of their hull / the target's area and of `u`, on the
 * counted loops 1 to 4, and the share of steps beyond the values Part B1 reads (its thresholds at
 * 0, 0.1% and 1% of the right fits refused, arm D and all 20 arms, pooled). No ground truth: this
 * says nothing about which steps are right.
 *
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a6-clips-read.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pct, sortNum } from "./lib.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
const steps = readFileSync(join(OUT, "clips-steps.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const summary = JSON.parse(readFileSync(join(OUT, "clips-summary.json"), "utf8"));
/** B1's values, read from `out/b1-curves.txt` (pooled over the five images and both kinds of view). */
const b1 = readFileSync(join(OUT, "b1-curves.txt"), "utf8");
const valuesOf = (set, signal) => {
    const start = b1.indexOf(`== ${set} | ${signal}`);
    if (start < 0) throw new Error(`no B1 section for ${set} ${signal}`);
    const block = b1.slice(start).split("\n").slice(2, 11);
    const at = (share) => {
        const line = block.find((l) => l.startsWith(`<= ${share}%`));
        const m = /\| (?:u >|hull <|inliers <) ([\d.]+)/.exec(line);
        if (!m) throw new Error(`no threshold in: ${line}`);
        return Number(m[1]);
    };
    return [at("0.00"), at("0.10"), at("1.00")];
};
const U = {
    D: valuesOf("D alone", "u (refused when high)"),
    all: valuesOf("all 20 arms", "u (refused when high)"),
};
const HULL = {
    D: valuesOf("D alone", "the inliers' hull"),
    all: valuesOf("all 20 arms", "the inliers' hull"),
};
const uOf = (s) => (s.u === null ? Infinity : s.u);
const L = [];
L.push(
    `The clips' accepted TRACK steps (${summary.steps} over six loops; every frame; the shipped target, ${summary.target.patches} patches; seed ${summary.seed}, policy ${summary.seedPolicy}; processing 480x270), read on the counted loops 1 to 4. No ground truth: nothing here says which steps are right.`,
);
L.push(
    `B1's thresholds at 0, 0.1% and 1% of the right fits refused: u above ${U.D.join(", ")} px (arm D) and ${U.all.join(", ")} px (all 20 arms); hull below ${HULL.D.join(", ")} (arm D) and ${HULL.all.join(", ")} (all 20 arms).`,
);
const q = (v, ps) => ps.map((p) => pct(v, p));
const fm = (x, d) => (x === Infinity ? "inf" : x.toFixed(d));
for (const c of summary.clips) {
    const all = steps.filter((s) => s.clip === c.clip);
    const S = all.filter((s) => s.loop >= 1 && s.loop <= 4);
    const perLoop = [0, 1, 2, 3, 4, 5].map((l) => all.filter((s) => s.loop === l).length);
    L.push(
        "",
        `== ${c.clip}: ${c.framesPerLoop} frames a loop, ${c.processed} processed, ${c.stepsRun} steps run, ${c.acceptedSteps} accepted (per loop ${perLoop.join(", ")}); loops 1 to 4: ${S.length} accepted steps; states ${JSON.stringify(c.states)} ==`,
    );
    const ps = [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99];
    const row = (name, v, d) =>
        `${name}: min ${fm(v[0], d)}, p01 ${fm(pct(v, 0.01), d)}, p05 ${fm(pct(v, 0.05), d)}, p25 ${fm(pct(v, 0.25), d)}, p50 ${fm(pct(v, 0.5), d)}, p75 ${fm(pct(v, 0.75), d)}, p95 ${fm(pct(v, 0.95), d)}, p99 ${fm(pct(v, 0.99), d)}, max ${fm(v[v.length - 1], d)}`;
    void q;
    void ps;
    L.push(row("inliers", sortNum(S.map((s) => s.inliers)), 0));
    L.push(row("inliers' hull / target's area", sortNum(S.map((s) => s.hull)), 3));
    L.push(row("u, px", sortNum(S.map(uOf)), 3));
    L.push(row("the fit's RMS, px", sortNum(S.map((s) => s.rms)), 3));
    L.push(
        row("apparent scale of the fit at the target's centre", sortNum(S.map((s) => s.scale)), 3),
    );
    L.push(row("attempted patches", sortNum(S.map((s) => s.attempted)), 0));
    const share = (n) => `${n} (${((100 * n) / S.length).toFixed(2)}%)`;
    L.push(
        `u above B1's values, arm D (${U.D.join(", ")}): ${U.D.map((t) => share(S.filter((s) => uOf(s) > t).length)).join(", ")}; all 20 arms (${U.all.join(", ")}): ${U.all.map((t) => share(S.filter((s) => uOf(s) > t).length)).join(", ")}`,
    );
    L.push(
        `hull below B1's values, arm D (${HULL.D.join(", ")}): ${HULL.D.map((t) => share(S.filter((s) => s.hull < t).length)).join(", ")}; all 20 arms (${HULL.all.join(", ")}): ${HULL.all.map((t) => share(S.filter((s) => s.hull < t).length)).join(", ")}`,
    );
    L.push(
        `inliers under 9, under 11, under 14: ${[9, 11, 14].map((t) => share(S.filter((s) => s.inliers < t).length)).join(", ")}`,
    );
    L.push(
        `steps with 13 inliers or fewer AND a hull under 0.2: ${share(S.filter((s) => s.inliers <= 13 && s.hull < 0.2).length)}; with u above 1 px: ${share(S.filter((s) => uOf(s) > 1).length)}`,
    );
    // The same shares by loop, to show the loops repeat.
    L.push(
        `u above ${U.D[2]} px per loop 0 to 5: ${[0, 1, 2, 3, 4, 5].map((l) => all.filter((s) => s.loop === l && uOf(s) > U.D[2]).length).join(", ")}`,
    );
}
writeFileSync(join(OUT, "a6-clips.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
