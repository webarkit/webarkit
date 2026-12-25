/**
 * The reading, second half: the rule and the tables, from out/read/*.json (r1-read.mjs), out/mirror and out/timing.
 * usage: node r2-tables.mjs   ->  out/tables.txt (and the same on stdout), out/read/rule.json
 * Definitions: 00-fissato.md and its note 1. Every figure of due-partenze.md is in out/tables.txt.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SIX, MAIN, QUIET, SEEDS, LIMIT, REACH } from "./r1-read.mjs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const JL = (p) =>
    readFileSync(U(p), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
const L = [];
const say = (x = "") => L.push(x);
const med = (v) => {
    const a = [...v].sort((x, y) => x - y);
    const n = a.length;
    return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : NaN;
};
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const min = (v) => v.reduce((a, b) => Math.min(a, b), Infinity);
const max = (v) => v.reduce((a, b) => Math.max(a, b), -Infinity);
const sum = (v) => v.reduce((a, b) => a + b, 0);
const f2 = (x) => (x === null || x === undefined || Number.isNaN(x) ? "-" : x.toFixed(2));
const f1 = (x) => (x === null || x === undefined || Number.isNaN(x) ? "-" : x.toFixed(1));
const f3 = (x) => (x === null || x === undefined || Number.isNaN(x) ? "-" : x.toFixed(3));
const sg = (x) => (x >= 0 ? "+" : "") + x.toFixed(2);
const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);

const runs = J("out/read/runs.json");
const saved = J("out/read/saved.json");
const losses = J("out/read/losses.json");
const far = J("out/read/far.json");
const special = J("out/read/special.json");
const R = new Map(runs.map((m) => [`${m.tag}|${m.sched}|${m.arm}|${m.seed}`, m]));
const get = (tag, p, a, k) => R.get(`${tag}|${p}|${a}|${k}`) ?? null;
const share = (m) => (100 * m.track) / m.processed;
const SCHED = ["D15", "D25"];

say(`runs read: ${runs.length}`);

// ---------------------------------------------------------------------------------------------------------
// The mirrored frames: every held state of arm S (every frame, seed 1, the eight clips), both starts.
const mirror = {};
for (const c of MAIN) {
    const f = `out/mirror/${c}.every.s1.mirror.jsonl`;
    if (!existsSync(U(f))) continue;
    const rows = JL(f).filter((r) => r.loop >= 1 && r.loop <= 4);
    const k = (sel) => {
        const A = rows.filter(sel);
        return [A.length, uniq(A.map((r) => r.frame)).length];
    };
    mirror[c] = {
        states: k(() => true),
        shipped: k((r) => r.m1.ok),
        second: k((r) => r.m2.ok),
        both: k((r) => r.m1.ok && r.m2.ok),
        extra: k((r) => !r.m1.ok && r.m2.ok),
        extraNC: k((r) => !r.cross && !r.m1.ok && r.m2.ok),
        // where W would run its second start on the mirrored frame: shipped refused, or accepted with 13 inliers or fewer
        wRuns: k((r) => !r.m1.ok || r.m1.inliers <= 13),
        lowShipped: k((r) => r.m1.ok && r.m1.inliers <= 13),
        lowReplaced: k((r) => r.m1.ok && r.m1.inliers <= 13 && r.m2.ok && r.m2.inliers > r.m1.inliers),
        list: rows.filter((r) => r.m1.ok || r.m2.ok).map((r) => `${r.loop}:${r.frame} shipped ${r.m1.ok ? r.m1.inliers : r.m1.loss}, second ${r.m2.ok ? r.m2.inliers : r.m2.loss}`),
    };
}
writeFileSync(U("out/read/mirror.json"), JSON.stringify(mirror));
const mirrorExtra = sum(Object.values(mirror).map((m) => m.extra[0]));
const mirrorShipped = sum(Object.values(mirror).map((m) => m.shipped[0]));
const mirrorSecond = sum(Object.values(mirror).map((m) => m.second[0]));

// ---------------------------------------------------------------------------------------------------------
// The rule, arm by arm and schedule by schedule.
function gain(arm, p) {
    const rows = MAIN.map((c) => {
        const d = SEEDS.map((k) => {
            const a = get(c, p, arm, k);
            const s = get(c, p, "S", k);
            return a && s ? share(a) - share(s) : NaN;
        });
        return { clip: c, d, median: med(d), worst: min(d), best: max(d) };
    });
    const seedFalls = rows.flatMap((r) => r.d.map((v, i) => (v < -0.5 ? `${r.clip} seed ${SEEDS[i]} ${sg(v)}` : null)).filter(Boolean));
    const up = rows.filter((r) => SIX.includes(r.clip) && r.median >= 1.0).map((r) => r.clip);
    const down = rows.filter((r) => r.median < -0.5).map((r) => r.clip);
    return { rows, up, down, seedFalls, holds: up.length >= 2 && down.length === 0 };
}
function safety(arm, p) {
    // exit-board: no large step, with any seed
    const board = SEEDS.map((k) => get("exit-board", p, arm, k).board);
    const large = sum(board.map((b) => b.large));
    const largeNC = sum(board.map((b) => b.largeNC));
    // far poses: every clip run but exit-board, every seed: the arm's distinct far frames against S's
    const more = [];
    const moreNC = [];
    const table = [];
    for (const c of [...SIX, "exit", ...QUIET]) {
        const seeds = QUIET.includes(c) ? [1] : SEEDS;
        const per = seeds.map((k) => {
            const a = get(c, p, arm, k);
            const s = get(c, p, "S", k);
            const fresh = a.farFrames.filter((f) => !s.farFrames.includes(f));
            if (a.farFrames.length > s.farFrames.length) more.push(`${c} seed ${k}: ${a.farFrames.length} > ${s.farFrames.length}`);
            if (a.farFramesNC.length > s.farFramesNC.length) moreNC.push(`${c} seed ${k}: ${a.farFramesNC.length} > ${s.farFramesNC.length}`);
            return { k, a: a.farFrames, s: s.farFrames, fresh, unjA: a.unjudgedFrames.length, unjS: s.unjudgedFrames.length };
        });
        const ua = uniq(per.flatMap((x) => x.a));
        const us = uniq(per.flatMap((x) => x.s));
        table.push({ clip: c, per, unionArm: ua, unionS: us, fresh: uniq(per.flatMap((x) => x.fresh)) });
    }
    const unionMore = table.filter((t) => t.unionArm.length > t.unionS.length).map((t) => t.clip);
    return {
        large,
        largeNC,
        undecided: sum(board.map((b) => b.undecided)),
        boardMax: max(board.map((b) => b.maxET.eT)),
        more,
        moreNC,
        unionMore,
        table,
        mirrorExtra,
        holds: large === 0 && more.length === 0 && mirrorExtra === 0,
        holdsNC: largeNC === 0 && moreNC.length === 0 && sum(Object.values(mirror).map((m) => m.extraNC[0])) === 0,
    };
}
function cost(arm, p) {
    const rows = MAIN.map((c) => {
        const v = SEEDS.map((k) => {
            const a = get(c, p, arm, k);
            return (100 * a.ss) / a.processed;
        });
        const nc = SEEDS.map((k) => {
            const a = get(c, p, arm, k);
            return (100 * a.ssNC) / a.processed;
        });
        const mps = max(SEEDS.map((k) => get(c, p, arm, k).maxPerSecond));
        return { clip: c, v, worst: max(v), median: med(v), worstNC: max(nc), maxPerSecond: mps };
    });
    const over = rows.filter((r) => SIX.includes(r.clip) && r.worst > 10).map((r) => r.clip);
    const overMedian = rows.filter((r) => SIX.includes(r.clip) && r.median > 10).map((r) => r.clip);
    const overNC = rows.filter((r) => SIX.includes(r.clip) && r.worstNC > 10).map((r) => r.clip);
    return { rows, over, overMedian, overNC, holds: over.length === 0 };
}
const rule = {};
say("\n##### THE RULE (00-fissato.md): Z and W are judged; Zx and Wx stand beside (note 1) and decide nothing");
for (const arm of ["Z", "W", "Zx", "Wx"]) {
    rule[arm] = {};
    say(`\n=================== arm ${arm}${arm.endsWith("x") ? " (BESIDE: no second start on a step across the loop)" : ""}`);
    for (const p of SCHED) {
        const g = gain(arm, p);
        const s = safety(arm, p);
        const c = cost(arm, p);
        rule[arm][p] = { gain: g.holds, safety: s.holds, cost: c.holds, all: g.holds && s.holds && c.holds, up: g.up, down: g.down, large: s.large, more: s.more, over: c.over, safetyNC: s.holdsNC, seedFalls: g.seedFalls, median: Object.fromEntries(g.rows.map((r) => [r.clip, r.median])), worst: Object.fromEntries(c.rows.map((r) => [r.clip, r.worst])), costMedian: Object.fromEntries(c.rows.map((r) => [r.clip, r.median])), mirrorExtra, moreNC: s.moreNC, unionMore: s.unionMore, overMedian: c.overMedian, overNC: c.overNC, worstNC: Object.fromEntries(c.rows.map((r) => [r.clip, r.worstNC])) };
        say(`\n--- ${arm} on ${p}`);
        say(`1. GAIN: TRACK share, ${arm} - S on the same seed, percentage points; median of the 8 seeds`);
        for (const r of g.rows)
            say(`   ${r.clip.padEnd(20)} median ${sg(r.median).padStart(6)}  [${sg(r.worst)} .. ${sg(r.best)}]  seeds 1-8: ${r.d.map(sg).join(" ")}${SIX.includes(r.clip) ? (r.median >= 1 ? "   >= 1.0" : "") : "   (exit clip)"}${r.median < -0.5 ? "   FALLS by more than 0.5" : ""}`);
        say(`   of the six clips, median >= 1.0 on ${g.up.length} (${g.up.join(", ") || "none"}); of the eight, median < -0.5 on ${g.down.length} (${g.down.join(", ") || "none"})  ->  GAIN ${g.holds ? "HOLDS" : "does not hold"}`);
        say(`   beside, the worst seed: a seed falls by more than 0.5 in ${g.seedFalls.length} clip-and-seed pairs${g.seedFalls.length ? ": " + g.seedFalls.join("; ") : ""}  ->  on a reading of "none of the 8" as seeds, GAIN ${g.up.length >= 2 && g.seedFalls.length === 0 ? "would hold" : "would not hold"}`);
        say(`2. SAFETY`);
        say(`   exit-board against the reference: large steps over the 8 seeds ${s.large} (without the steps across the loop ${s.largeNC}); undecided ${s.undecided}; largest error ${f2(s.boardMax)} target px (limit ${f2(LIMIT)})`);
        say(`   far poses, distinct frames, ${arm} against S on the same seed: more than S in ${s.more.length} clip-and-seed pairs${s.more.length ? ": " + s.more.join("; ") : ""}`);
        say(`      beside, without the steps across the loop: more than S in ${s.moreNC.length}${s.moreNC.length ? ": " + s.moreNC.join("; ") : ""}; beside, on the union of the seeds: more than S on ${s.unionMore.length} clips${s.unionMore.length ? " (" + s.unionMore.join(", ") + ")" : ""}`);
        for (const t of s.table)
            say(`      ${t.clip.padEnd(20)} ${arm} per seed ${t.per.map((x) => x.a.length).join(" ")} | S per seed ${t.per.map((x) => x.s.length).join(" ")} | union ${arm} [${t.unionArm.join(" ")}] S [${t.unionS.join(" ")}] | new in ${arm} [${t.fresh.join(" ")}] | unjudged frames ${arm} ${sum(t.per.map((x) => x.unjA))} S ${sum(t.per.map((x) => x.unjS))}`);
        say(`   mirrored frames (every frame, seed 1, the eight clips; not by schedule): accepted by the shipped start ${mirrorShipped}, by the second start ${mirrorSecond}, by the second where the shipped is refused ${mirrorExtra}`);
        say(`   ->  SAFETY ${s.holds ? "HOLDS" : "does not hold"}${s.holds !== s.holdsNC ? `   (without the steps across the loop it ${s.holdsNC ? "would hold" : "would not hold"})` : ""}`);
        say(`3. COST: second starts per 100 processed frames, per seed; the worst seed decides, on the six clips`);
        for (const r of c.rows)
            say(`   ${r.clip.padEnd(20)} worst ${f2(r.worst).padStart(6)}  median ${f2(r.median).padStart(6)}  seeds 1-8: ${r.v.map(f2).join(" ")}  | without the steps across the loop, worst ${f2(r.worstNC)} | most in one second ${r.maxPerSecond}${SIX.includes(r.clip) ? (r.worst > 10 ? "   OVER 10" : "") : "   (exit clip: decides nothing)"}`);
        say(`   over 10 on ${c.over.length} of the six (${c.over.join(", ") || "none"}); by the median ${c.overMedian.length}; without the steps across the loop ${c.overNC.length}  ->  COST ${c.holds ? "HOLDS" : "does not hold"}`);
        say(`   => ${arm} on ${p}: gain ${g.holds ? "yes" : "no"}, safety ${s.holds ? "yes" : "no"}, cost ${c.holds ? "yes" : "no"}  ->  ${g.holds && s.holds && c.holds ? "ALL THREE" : "not all three"}`);
    }
    rule[arm].opens = rule[arm].D15.all && rule[arm].D25.all;
    say(`\n=> arm ${arm}: all three on D15 ${rule[arm].D15.all ? "yes" : "no"}, on D25 ${rule[arm].D25.all ? "yes" : "no"}  ->  ${rule[arm].opens ? "MEETS THE RULE" : "does not meet the rule"}`);
}
const opens = ["Z", "W"].filter((a) => rule[a].opens);
say(`\nOUTCOME: ${opens.length ? "M18 opens, by arm " + opens.join(" and ") : "neither Z nor W meets all three parts on both schedules: M18 does not open on this idea"}`);
say(`BESIDE: ${["Zx", "Wx"].filter((a) => rule[a].opens).length ? "with no second start on the steps across the loop, " + ["Zx", "Wx"].filter((a) => rule[a].opens).join(" and ") + " would meet all three" : "with no second start on the steps across the loop (Zx, Wx) the outcome is the same: neither meets all three"}`);
writeFileSync(U("out/read/rule.json"), JSON.stringify(rule, null, 1));

// ---------------------------------------------------------------------------------------------------------
say("\n##### 1. THE LOCK: per clip, schedule and arm (loops 1 to 4)");
say("share: TRACK frames / processed frames, %, median [min .. max] of the seeds; diff: arm - S on the same seed, points");
say("held: held steps; refused: held steps the shipped start refused; losses: held steps that end with no pose (of them across the loop);");
say("second: second starts run / accepted / kept; saved: locks saved (not across the loop); distinct: distinct frames processed / in TRACK. Sums over the seeds unless said.");
const armsOf = (c, p) => (p === "every" ? ["S", "Z", "W", "B"] : QUIET.includes(c) ? ["S", "Z", "W", "Zx", "Wx", "Sp", "B"] : ["S", "Z", "W", "Zx", "Wx", "Sp", "B", ...(p === "D15" ? ["Z0"] : [])]);
const seedsOf = (c, p, a) => (p === "every" || QUIET.includes(c) || a === "B" || a === "Z0" ? [1] : SEEDS);
for (const c of [...MAIN, ...QUIET, "pinball-bench-table@41"])
    for (const p of ["every", "D15", "D25"]) {
        if (c.includes("@") && p === "every") continue;
        say(`\n-- ${c} ${p}`);
        for (const a of c.includes("@") ? ["S", "Z", "W", "Zx", "Wx"] : armsOf(c, p)) {
            const seeds = c.includes("@") ? SEEDS : seedsOf(c, p, a);
            const M = seeds.map((k) => get(c, p, a, k)).filter(Boolean);
            if (!M.length) {
                say(`   ${a.padEnd(3)} MISSING`);
                continue;
            }
            const sh = M.map(share);
            const d = M.map((m) => share(m) - share(get(c, p, "S", m.seed)));
            const sv = saved.filter((s) => s.tag === c && s.sched === p && s.arm === a);
            const len = sv.map((s) => s.frames).sort((x, y) => x - y);
            const sec = sv.map((s) => s.seconds).sort((x, y) => x - y);
            say(
                `   ${a.padEnd(3)} seeds ${seeds.length}: share ${f2(med(sh))} [${f2(min(sh))} .. ${f2(max(sh))}]  diff ${sg(med(d))} [${sg(min(d))} .. ${sg(max(d))}] | processed ${sum(M.map((m) => m.processed))} TRACK ${sum(M.map((m) => m.track))} | held ${sum(M.map((m) => m.held))} refused ${sum(M.map((m) => m.heldShippedRefused))} losses ${sum(M.map((m) => m.heldLoss))} (${sum(M.map((m) => m.crossHeldLoss))}) | second ${sum(M.map((m) => m.ss))} / ${sum(M.map((m) => m.ssOk))} / ${sum(M.map((m) => m.ssKept))} (across the loop ${sum(M.map((m) => m.ssCross))} / ${sum(M.map((m) => m.ssCrossOk))}) | saved ${sum(M.map((m) => m.saved))} (${sum(M.map((m) => m.savedNC))}) replaced ${sum(M.map((m) => m.replaced))}${sv.length ? ` | a saved lock lasts, frames: median ${med(len)} min ${len[0]} max ${len[len.length - 1]}; seconds: median ${f2(med(sec))} max ${f2(sec[sec.length - 1])}; one frame only ${sv.filter((s) => s.frames === 1).length} of ${sv.length}` : ""} | distinct ${f1(med(M.map((m) => m.processedFrames)))} / ${f1(med(M.map((m) => m.trackFrames)))}`,
            );
        }
    }

say("\n##### 1b. THE INSTRUMENT'S OWN MOVEMENT (note 1): Sp - S, TRACK share, points; Sp is the shipped tracker with one step's time more at each refused step across the loop");
for (const p of SCHED)
    for (const c of MAIN) {
        const d = SEEDS.map((k) => share(get(c, p, "Sp", k)) - share(get(c, p, "S", k)));
        say(`   ${p} ${c.padEnd(20)} median ${sg(med(d)).padStart(6)}  [${sg(min(d))} .. ${sg(max(d))}]  seeds 1-8: ${d.map(sg).join(" ")}`);
    }

say("\n##### 1b2. BESIDE: each arm against Sp on the same seed (Sp is S with the loop's delay and no second start); TRACK share, points, median of the 8 seeds [min .. max]");
for (const p of SCHED)
    for (const c of MAIN) {
        const parts = [];
        for (const a of ["Z", "W"]) {
            const d = SEEDS.map((k) => share(get(c, p, a, k)) - share(get(c, p, "Sp", k)));
            parts.push(`${a} - Sp median ${sg(med(d))} [${sg(min(d))} .. ${sg(max(d))}]`);
        }
        say(`   ${p} ${c.padEnd(20)} ${parts.join(" | ")}`);
    }
for (const p of SCHED)
    for (const a of ["Z", "W"]) {
        const up = SIX.filter((c) => med(SEEDS.map((k) => share(get(c, p, a, k)) - share(get(c, p, "Sp", k)))) >= 1.0);
        say(`   ${p} ${a} against Sp: median >= 1.0 on ${up.length} of the six (${up.join(", ") || "none"})`);
    }
say("\n##### 1b3. BESIDE: the far-pose condition applied to Sp, which runs no second start: clip-and-seed pairs where Sp has more distinct far frames than S");
for (const p of SCHED) {
    const more = [];
    for (const c of [...SIX, "exit", ...QUIET])
        for (const k of QUIET.includes(c) ? [1] : SEEDS) {
            const a = get(c, p, "Sp", k);
            const s = get(c, p, "S", k);
            if (a.farFrames.length > s.farFrames.length) more.push(`${c} seed ${k}: ${a.farFrames.length} > ${s.farFrames.length} [${a.farFrames.join(" ")}] against [${s.farFrames.join(" ")}]`);
        }
    say(`   ${p}: Sp has more than S in ${more.length} pairs${more.length ? ": " + more.join("; ") : ""}`);
    say(`   ${p}: pinball-bench, distinct far frames per seed: S ${SEEDS.map((k) => get("pinball-bench", p, "S", k).farFrames.length).join(" ")} | Sp ${SEEDS.map((k) => get("pinball-bench", p, "Sp", k).farFrames.length).join(" ")}`);
}
say("\n##### 1b4. BESIDE: arm S on D15 and on D25: the same processed frames, states and poses?");
for (const c of MAIN) {
    const same = SEEDS.filter((k) => {
        const a = get(c, "D15", "S", k);
        const b = get(c, "D25", "S", k);
        return a.processed === b.processed && a.track === b.track && a.heldLoss === b.heldLoss && JSON.stringify(a.farFrames) === JSON.stringify(b.farFrames) && a.processedFrames === b.processedFrames;
    });
    say(`   ${c.padEnd(20)} the same counts with ${same.length} seeds of 8`);
}

say("\n##### 1e. HELD LOSSES NOT ACROSS THE LOOP, summed over the seeds (loops 1 to 4): arm S, then each arm; and the second starts run / accepted on steps not across the loop");
say("   in square brackets the distinct frames of the clip, over the seeds: of the losses; of the second starts run / accepted; and of the locks saved");
for (const p of SCHED) {
    const tot = {};
    const dist = {};
    for (const c of MAIN) {
        const parts = [];
        for (const a of ["S", "Z", "W", "Zx", "Wx"]) {
            const M = SEEDS.map((k) => get(c, p, a, k));
            const n = sum(M.map((m) => m.heldLossNC));
            const ss = sum(M.map((m) => m.ssNC));
            const ok = sum(M.map((m) => m.ssOk - m.ssCrossOk));
            (tot[a] ??= [0, 0, 0])[0] += n;
            tot[a][1] += ss;
            tot[a][2] += ok;
            const dl = uniq(M.flatMap((m) => m.heldLossNCFrames)).length;
            const ds = uniq(M.flatMap((m) => m.ssNCFrames)).length;
            const dk = uniq(M.flatMap((m) => m.ssNCOkFrames)).length;
            const dv = uniq(M.flatMap((m) => m.savedNCFrames)).length;
            (dist[a] ??= [0, 0, 0, 0])[0] += dl;
            dist[a][1] += ds;
            dist[a][2] += dk;
            dist[a][3] += dv;
            parts.push(`${a} ${n} [${dl}]${a === "S" ? "" : ` (${ss} / ${ok}) [${ds} / ${dk}; saved ${dv}]`}`);
        }
        say(`   ${p} ${c.padEnd(20)} ${parts.join(" | ")}`);
    }
    {
        const M = MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, "S", k)));
        say(`   ${p} arm S's held losses not across the loop that a detection on the same frame makes good: ${sum(M.map((m) => m.heldLossNCDetected))} of ${sum(M.map((m) => m.heldLossNC))}; per clip: ${MAIN.map((c) => `${c} ${sum(SEEDS.map((k) => get(c, p, "S", k).heldLossNCDetected))}/${sum(SEEDS.map((k) => get(c, p, "S", k).heldLossNC))}`).join(", ")}`);
    }
    say(`   ${p} the eight clips       ${Object.entries(tot).map(([a, v]) => `${a} ${v[0]} [${dist[a][0]}]${a === "S" ? "" : ` (${v[1]} / ${v[2]}) [${dist[a][1]} / ${dist[a][2]}; saved ${dist[a][3]}]`}`).join(" | ")}`);
}

say("\n##### 1e2. HELD LOSSES WITH THE STEPS ACROSS THE LOOP KEPT IN, the eight clips, summed over the seeds; and the second starts across the loop: run / accepted");
for (const p of SCHED) {
    const tot = (a, f) => sum(MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, a, k)[f])));
    say(`   ${p}: held losses S ${tot("S", "heldLoss")} | Z ${tot("Z", "heldLoss")} | W ${tot("W", "heldLoss")} | Zx ${tot("Zx", "heldLoss")} | Wx ${tot("Wx", "heldLoss")}; of them across the loop S ${tot("S", "crossHeldLoss")} | Z ${tot("Z", "crossHeldLoss")} | W ${tot("W", "crossHeldLoss")}`);
    say(`   ${p}: second starts across the loop, run / accepted: Z ${tot("Z", "ssCross")} / ${tot("Z", "ssCrossOk")} | W ${tot("W", "ssCross")} / ${tot("W", "ssCrossOk")}; W's on exit alone ${sum(SEEDS.map((k) => get("exit", p, "W", k).ssCross))} / ${sum(SEEDS.map((k) => get("exit", p, "W", k).ssCrossOk))}`);
}
{
    const tot = (a, f) => sum(SCHED.flatMap((p) => MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, a, k)[f]))));
    say(`   D15 and D25 together: second starts across the loop, run / accepted: Z ${tot("Z", "ssCross")} / ${tot("Z", "ssCrossOk")} | W ${tot("W", "ssCross")} / ${tot("W", "ssCrossOk")}`);
}

say("\n##### 1d. FRAMES WITH NO POSE: LOST frames / processed frames, %, median of the seeds [min .. max]; and DETECT frames (a pose from a detection, not from a step), median");
for (const c of MAIN)
    for (const p of ["every", "D15", "D25"]) {
        const parts = [];
        for (const a of p === "every" ? ["S", "Z", "W"] : ["S", "Z", "W", "Zx", "Wx"]) {
            const M = seedsOf(c, p, a).map((k) => get(c, p, a, k)).filter(Boolean);
            const lost = M.map((m) => (100 * m.lostState) / m.processed);
            const det = M.map((m) => (100 * m.detect) / m.processed);
            parts.push(`${a} lost ${f2(med(lost))} [${f2(min(lost))} .. ${f2(max(lost))}] detect ${f2(med(det))}`);
        }
        say(`   ${c.padEnd(20)} ${p.padEnd(5)} ${parts.join(" | ")}`);
    }

{
    const rowsOf = MAIN.flatMap((c) => SCHED.map((p) => [c, p]));
    const m = (c, p, a, f) => med(SEEDS.map((k) => (100 * get(c, p, a, k)[f]) / get(c, p, a, k).processed));
    const fewerD = rowsOf.filter(([c, p]) => m(c, p, "Z", "detect") < m(c, p, "S", "detect"));
    const moreD = rowsOf.filter(([c, p]) => m(c, p, "Z", "detect") > m(c, p, "S", "detect"));
    const moreL = rowsOf.filter(([c, p]) => m(c, p, "Z", "lostState") > m(c, p, "S", "lostState"));
    const fewerL = rowsOf.filter(([c, p]) => m(c, p, "Z", "lostState") < m(c, p, "S", "lostState"));
    say(`   of the ${rowsOf.length} clip-and-schedule rows (D15, D25), by the median: Z has fewer DETECT frames than S on ${fewerD.length}, more on ${moreD.length} (${moreD.map((x) => x.join(" ")).join(", ") || "none"}); fewer frames with no pose on ${fewerL.length}, more on ${moreL.length} (${moreL.map((x) => x.join(" ")).join(", ") || "none"})`);
}

say("\n##### 1c. AGAINST THE CHAT'S SMOKE TEST: D15, seed 1, no time charged (arm Z0). Shares over loops 1 to 4 and over all six; held losses not across the loop, loops 1 to 4");
const CHAT = { "pinball-bench": [76.2, 79.7, 4, 4], "pinball-bench-table": [85.9, 87.3, 6, 0], "pinball-fast": [93.3, 94.6, 36, 16], "pinball-fast-locked": [97.4, 97.5, 6, 4], "pinball-distance": [99.6, 99.9, 8, 0], "pinball-edge": [99.3, 99.8, 8, 0] };
for (const c of SIX) {
    const s = get(c, "D15", "S", 1);
    const z = get(c, "D15", "Z0", 1);
    const zc = get(c, "D15", "Z", 1);
    const all = (m) => (100 * m.allTrack) / m.allProcessed;
    const ch = CHAT[c];
    const eq = (x, y) => x.toFixed(1) === y.toFixed(1);
    say(`   ${c.padEnd(20)} S ${f2(share(s))} (all loops ${f2(all(s))}; chat ${ch[0].toFixed(1)})  Z0 ${f2(share(z))} (all loops ${f2(all(z))}; chat ${ch[1].toFixed(1)})  held losses ${s.heldLossNC} -> ${z.heldLossNC} (chat ${ch[2]} -> ${ch[3]})  ${(eq(share(s), ch[0]) || eq(all(s), ch[0])) && (eq(share(z), ch[1]) || eq(all(z), ch[1])) && s.heldLossNC === ch[2] && z.heldLossNC === ch[3] ? "AS THE CHAT'S" : "DIFFERENT"} | with the charge, Z ${f2(share(zc))}, held losses ${zc.heldLossNC}`);
}

// ---------------------------------------------------------------------------------------------------------
say("\n##### 2. WHY THE STEPS FAIL: arm S's held losses, loops 1 to 4 (every frame seed 1; D15 and D25 seeds 1 to 8)");
say(`eP, eL: the prediction's and the last pose's error against SIFT's estimate of the frame, px, over the grid centres in view. Reach ${REACH} px.`);
const cls = (r) => (r.eP === null || r.eL === null ? "unjudged" : r.eP > REACH && r.eL <= REACH ? "the prediction's fault" : r.eP <= REACH && r.eL <= REACH ? "both within reach" : r.eP > REACH && r.eL > REACH ? "both beyond reach" : "prediction within, last pose beyond");
const CLS = ["the prediction's fault", "both within reach", "both beyond reach", "prediction within, last pose beyond", "unjudged"];
for (const part of ["not across the loop", "across the loop"]) {
    say(`\n-- ${part}`);
    for (const p of ["every", "D15", "D25"]) {
        const A = losses.filter((r) => r.sched === p && !r.tag.includes("@") && r.cross === (part === "across the loop"));
        const key = (r) => `${r.tag}|${r.frame}`;
        const D = [...new Map(A.map((r) => [key(r), r])).values()];
        say(`   ${p}: losses ${A.length}, distinct (clip, frame) ${D.length}`);
        for (const k of CLS) {
            const a = A.filter((r) => cls(r) === k);
            const d = uniq(a.map(key));
            if (a.length) say(`      ${k.padEnd(36)} ${String(a.length).padStart(5)} losses, ${String(d.length).padStart(4)} distinct | the second start from S's state: accepted ${a.filter((r) => r.second && r.second.ok).length}, of them far from SIFT ${a.filter((r) => r.second && r.second.ok && r.e2T !== null && r.e2T >= LIMIT).length}`);
        }
        const near = A.filter((r) => r.eP !== null && r.eL !== null);
        say(`      the last pose is nearer than the prediction in ${near.filter((r) => r.eL < r.eP).length} of ${near.length}; over the whole grid in ${near.filter((r) => r.eLw < r.ePw).length}`);
        {
            const clsW = (r) => (r.ePw > REACH && r.eLw <= REACH ? CLS[0] : r.ePw <= REACH && r.eLw <= REACH ? CLS[1] : r.ePw > REACH && r.eLw > REACH ? CLS[2] : CLS[3]);
            const G = (k) => near.filter((r) => clsW(r) === k);
            const dG = (X) => uniq(X.map(key)).length;
            const changed = uniq(near.filter((r) => clsW(r) !== cls(r)).map((r) => r.tag));
            say(`      beside, the same classes with the two errors over the whole grid: the prediction's fault ${G(CLS[0]).length} losses, ${dG(G(CLS[0]))} distinct, the second start accepted in ${G(CLS[0]).filter((r) => r.second && r.second.ok).length}; both within ${G(CLS[1]).length}, ${dG(G(CLS[1]))} distinct; both beyond ${G(CLS[2]).length}, ${dG(G(CLS[2]))} distinct; prediction within, last pose beyond ${G(CLS[3]).length}, ${dG(G(CLS[3]))} distinct; clips whose losses change class: ${changed.join(", ") || "none"}`);
        }
        say(`      the second start from S's state is accepted in ${A.filter((r) => r.second && r.second.ok).length} of ${A.length}`);
        {
            const N = near.filter((r) => r.eL < r.eP);
            const OK = A.filter((r) => r.second && r.second.ok);
            const dn = (X) => uniq(X.map(key)).length;
            const both = N.filter((r) => r.second && r.second.ok);
            const C = A.filter((r) => cls(r) === "both within reach");
            say(`      the two together: the last pose nearer AND the second start accepted ${both.length} (distinct ${dn(both)}); nearer and still refused ${N.length - both.length}; accepted although the prediction was the nearer ${OK.length - both.length}; distinct frames: nearer ${dn(N)}, accepted ${dn(OK)}`);
            say(`      inside "both within reach" (${C.length}): the last pose nearer ${C.filter((r) => r.eL < r.eP).length}, the second start accepted ${C.filter((r) => r.second && r.second.ok).length}, both ${C.filter((r) => r.eL < r.eP && r.second && r.second.ok).length}`);
            const F = A.filter((r) => cls(r) === "prediction within, last pose beyond");
            say(`      "prediction within, last pose beyond": ${F.length} losses on ${dn(F)} distinct frames (${uniq(F.map((r) => r.tag)).join(", ") || "none"})`);
        }
        for (const c of [...MAIN, ...QUIET]) {
            const a = A.filter((r) => r.tag === c);
            if (!a.length) continue;
            const e = (x) => a.map((r) => r[x]).filter((v) => v !== null).sort((x1, y1) => x1 - y1);
            say(`      ${c.padEnd(20)} ${String(a.length).padStart(4)} losses, ${uniq(a.map((r) => r.frame)).length} distinct frames: ${CLS.map((k) => `${a.filter((r) => cls(r) === k).length}`).join(" / ")} | eP median ${f2(med(e("eP")))} max ${f2(max(e("eP")))}; eL median ${f2(med(e("eL")))} max ${f2(max(e("eL")))} | second start accepted ${a.filter((r) => r.second && r.second.ok).length} | why the shipped start failed: ${Object.entries(a.reduce((o, r) => ((o[r.shipped.loss] = (o[r.shipped.loss] ?? 0) + 1), o), {})).map(([k, v]) => `${k} ${v}`).join(", ")}`);
        }
    }
}
say(`   (classes in the per-clip rows, in order: ${CLS.join(" / ")})`);
say("\n-- pinball-bench, frames 191 and 271: the shipped start, the second start, and the two starting places against SIFT's estimate");
for (const f of [191, 271])
    for (const p of ["every", "D15", "D25"])
        for (const a of ["S", "Z", "W", "B"]) {
            const A = special.filter((r) => r.frame === f && r.sched === p && r.arm === a && r.tag === "pinball-bench" && r.held);
            if (!A.length) continue;
            const key = (r) => `shipped ${r.shipped.ok ? `accepted, ${r.shipped.inliers} inliers, ${f1(r.e1T)} target px from SIFT` : `refused (${r.shipped.loss})`}; second ${r.second ? `${r.secondRan ? "" : "(what-if) "}${r.second.ok ? `accepted, ${r.second.inliers} inliers, ${f1(r.e2T)} target px` : `refused (${r.second.loss})`}` : "not run"}; kept ${r.keptT === null ? "none" : f1(r.keptT) + " target px"}; eP ${f2(r.eP)} px, eL ${f2(r.eL)} px`;
            const G = new Map();
            for (const r of A) G.set(key(r), [...(G.get(key(r)) ?? []), r]);
            for (const [k, v] of G) say(`   frame ${f} ${p} ${a}: ${v.length} steps (seeds ${uniq(v.map((r) => r.seed)).join(",")}; loops ${uniq(v.map((r) => r.loop)).join(",")}): ${k}`);
        }

// ---------------------------------------------------------------------------------------------------------
say("\n##### 3. WRONG POSES");
say("-- exit-board against M17's reference (primary reading), loops 1 to 4, per seed: accepted steps / large / undecided (of them above the limit); largest error, target px");
for (const p of ["every", "D15", "D25"])
    for (const a of ["S", "Z", "W", "Zx", "Wx", "Sp", "B"]) {
        const seeds = p === "every" || a === "B" ? [1] : SEEDS;
        const M = seeds.map((k) => get("exit-board", p, a, k)).filter(Boolean);
        if (!M.length) continue;
        const mx = M.reduce((x, m) => (m.board.maxET.eT > x.board.maxET.eT ? m : x));
        say(`   ${p} ${a.padEnd(3)} accepted ${M.map((m) => m.board.accepted).join(" ")} | large ${M.map((m) => m.board.large).join(" ")} | undecided ${M.map((m) => `${m.board.undecided}(${m.board.undecidedAbove})`).join(" ")}, in all ${sum(M.map((m) => m.board.undecided))} | largest ${f2(mx.board.maxET.eT)} target px (${f2(mx.board.maxET.e)} px; seed ${mx.seed}, loop ${mx.board.maxET.loop}, frame ${mx.board.maxET.frame}, ${mx.board.maxET.inliers} inliers, r ${f2(mx.board.maxET.r)} px, limit ${f2(mx.board.maxET.lim)} px)`);
    }
say(`\n-- against SIFT's estimate (an estimate, not a reference): accepted steps at ${f2(LIMIT)} target px or more, loops 1 to 4`);
say("   far: steps / distinct frames, summed over the seeds (distinct: of the union); by what the pose is to S's run on the same seed: same / saved / replaced / following (accepted, far)");
for (const c of [...MAIN, ...QUIET])
    for (const p of ["every", "D15", "D25"]) {
        say(`   ${c} ${p}`);
        for (const a of armsOf(c, p)) {
            const seeds = seedsOf(c, p, a);
            const M = seeds.map((k) => get(c, p, a, k)).filter(Boolean);
            if (!M.length) continue;
            const mx = M.filter((m) => m.maxET).reduce((x, m) => (x === null || m.maxET.eT > x.maxET.eT ? m : x), null);
            say(
                `      ${a.padEnd(3)} accepted ${sum(M.map((m) => m.accepted))} | far ${sum(M.map((m) => m.farSteps))} / ${uniq(M.flatMap((m) => m.farFrames)).length} [${uniq(M.flatMap((m) => m.farFrames)).join(" ")}] per seed ${M.map((m) => m.farFrames.length).join(" ")} | same ${sum(M.map((m) => m.cat.same[0]))}, ${sum(M.map((m) => m.cat.same[1]))}; saved ${sum(M.map((m) => m.cat.saved[0]))}, ${sum(M.map((m) => m.cat.saved[1]))}; replaced ${sum(M.map((m) => m.cat.replaced[0]))}, ${sum(M.map((m) => m.cat.replaced[1]))}; following ${sum(M.map((m) => m.cat.following[0]))}, ${sum(M.map((m) => m.cat.following[1]))} | unjudged ${sum(M.map((m) => m.unjudgedSteps))} | far without the steps across the loop ${sum(M.map((m) => m.farStepsNC))} | far detections ${sum(M.map((m) => m.farDetectSteps))} [${uniq(M.flatMap((m) => m.farDetectFrames)).join(" ")}]${mx ? ` | largest ${f1(mx.maxET.eT)} target px (frame ${mx.maxET.frame}, ${mx.maxET.inliers} inliers)` : ""}`,
            );
        }
    }
say("\n-- beside: detection poses far from SIFT's estimate, totals over the clips run (the eight, and the four quiet ones at seed 1): steps summed over the seeds. The detector is the same in every arm; the arms change which frames go to detection");
for (const p of SCHED) {
    const cell = (a) => sum([...MAIN, ...QUIET].flatMap((c) => seedsOf(c, p, a).map((k) => get(c, p, a, k)).filter(Boolean).map((m) => m.farDetectSteps)));
    say(`   ${p}: far detection steps  ${["S", "Z", "W", "Zx", "Wx", "Sp"].map((a) => `${a} ${cell(a)}`).join(" | ")}`);
}
say("\n-- far poses that a second start itself gave (a lock it saved, or a pose that replaced the shipped one), loops 1 to 4: steps; distinct frames; seeds; target px; in view px; inliers; steps across the loop");
{
    const G = new Map();
    for (const x of far) {
        if (x.unjudged || x.large || x.tag.includes("@") || (x.cat !== "saved" && x.cat !== "replaced")) continue;
        const k = `${x.tag} ${x.sched} ${x.arm} ${x.cat}`;
        const g = G.get(k) ?? { n: 0, frames: new Set(), seeds: new Set(), eT: [], eV: [], inl: [], cross: 0 };
        g.n++;
        g.frames.add(x.frame);
        g.seeds.add(x.seed);
        g.eT.push(x.eT);
        g.eV.push(x.eV);
        g.inl.push(x.inliers);
        if (x.cross) g.cross++;
        G.set(k, g);
    }
    for (const [k, g] of [...G].sort()) say(`   ${k.padEnd(40)} ${g.n} steps; frames [${uniq([...g.frames]).join(" ")}]; seeds ${uniq([...g.seeds]).join(",")}; ${f1(min(g.eT))}-${f1(max(g.eT))} target px; in view ${f2(min(g.eV))}-${f2(max(g.eV))} px; inliers ${min(g.inl)}-${max(g.inl)}; across the loop ${g.cross}`);
    say("   far steps by what the pose is to S's run, D15 and D25 together, summed over the seeds: same / saved / replaced / following");
    for (const a of ["S", "Z", "W", "Zx", "Wx", "Sp", "B"]) {
        const A = far.filter((x) => !x.unjudged && !x.large && !x.tag.includes("@") && x.sched !== "every" && x.arm === a);
        const n = (c) => A.filter((x) => x.cat === c).length;
        say(`      ${a.padEnd(3)} ${A.length} far steps: ${n("same")} / ${n("saved")} / ${n("replaced")} / ${n("following")}`);
    }
}
{
    const R = (X) => (X.length ? `${f2(min(X.map((x) => x.eV)))} to ${f2(max(X.map((x) => x.eV)))} px in view, ${f1(min(X.map((x) => x.eT)))} to ${f1(max(X.map((x) => x.eT)))} target px` : "none");
    const D = far.filter((x) => !x.unjudged && !x.large && !x.tag.includes("@") && x.sched !== "every");
    say(`   on D15 and D25: arm S's own far poses ${R(D.filter((x) => x.arm === "S"))}; the far poses a second start gave in Z and W ${R(D.filter((x) => ["Z", "W"].includes(x.arm) && (x.cat === "saved" || x.cat === "replaced")))}; in every arm and schedule ${R(far.filter((x) => !x.unjudged && !x.large && !x.tag.includes("@") && (x.cat === "saved" || x.cat === "replaced")))}`);
    const sFrames = uniq(D.filter((x) => x.arm === "S").map((x) => `${x.tag} ${x.frame}`));
    const big = uniq(D.filter((x) => x.arm === "S" && x.eV > 3.2).map((x) => `${x.tag} ${x.frame}`));
    say(`   arm S's distinct far frames on D15 and D25: ${sFrames.length}; of them above 3.20 px in view: ${big.length} (${big.join(", ")})`);
    say("   the pairs that fail the far-pose condition, with the far STEPS behind the distinct frames (arm against S, loops 1 to 4):");
    for (const a of ["Z", "W", "Zx", "Wx"])
        for (const p of SCHED)
            for (const c of [...SIX, "exit", ...QUIET])
                for (const k of QUIET.includes(c) ? [1] : SEEDS) {
                    const x = get(c, p, a, k);
                    const s = get(c, p, "S", k);
                    if (x.farFrames.length > s.farFrames.length) say(`      ${a} ${p} ${c} seed ${k}: frames ${x.farFrames.length} > ${s.farFrames.length}; far steps ${x.farSteps} against ${s.farSteps}; of the arm's, given by a second start ${x.cat.saved[1] + x.cat.replaced[1]}, of the lock that follows ${x.cat.following[1]}, S's own ${x.cat.same[1]}`);
                }
}
say("\n-- arm S's far frames that an arm does not have on the same seed (avoided), and the arm's that S does not have (new); distinct frames, per seed, then the frames");
for (const c of [...SIX, "exit", ...QUIET])
    for (const p of SCHED) {
        const seeds = QUIET.includes(c) ? [1] : SEEDS;
        const sAll = seeds.map((k) => get(c, p, "S", k).farFrames);
        if (!["S", "Z", "W", "Zx", "Wx"].some((a) => seeds.some((k) => get(c, p, a, k).farFrames.length))) continue;
        for (const a of ["Z", "W", "Zx", "Wx"]) {
            const av = seeds.map((k, i) => sAll[i].filter((f) => !get(c, p, a, k).farFrames.includes(f)));
            const nw = seeds.map((k, i) => get(c, p, a, k).farFrames.filter((f) => !sAll[i].includes(f)));
            say(`   ${c.padEnd(20)} ${p} ${a.padEnd(3)} avoided per seed ${av.map((x) => x.length).join(" ")} [${uniq(av.flat()).join(" ")}] | new per seed ${nw.map((x) => x.length).join(" ")} [${uniq(nw.flat()).join(" ")}]`);
        }
    }

say("\n-- every distinct far pose (clip, schedule, frame), with the arms and seeds that accept it; in view: its error over the centres in view, px");
{
    const G = new Map();
    for (const x of far) {
        if (x.unjudged || x.large || x.tag.includes("@")) continue;
        const k = `${x.tag}|${x.sched}|${x.frame}`;
        const g = G.get(k) ?? { tag: x.tag, sched: x.sched, frame: x.frame, arms: {}, eT: [], eV: [], inl: [], cats: new Set() };
        (g.arms[x.arm] ??= new Set()).add(x.seed);
        g.eT.push(x.eT);
        g.eV.push(x.eV);
        g.inl.push(x.inliers);
        g.cats.add(x.cat);
        G.set(k, g);
    }
    for (const g of [...G.values()].sort((a, b) => a.tag.localeCompare(b.tag) || a.sched.localeCompare(b.sched) || a.frame - b.frame))
        say(`   ${g.tag} ${g.sched} frame ${g.frame}: ${f1(min(g.eT))}-${f1(max(g.eT))} target px, in view ${f2(min(g.eV.filter((v) => v !== null)))}-${f2(max(g.eV.filter((v) => v !== null)))} px, inliers ${min(g.inl)}-${max(g.inl)}; ${Object.entries(g.arms).map(([a, s]) => `${a}: ${[...s].sort((x, y) => x - y).join(",")}`).join("; ")}; ${[...g.cats].join(", ")}`);
    say(`   distinct far poses: ${G.size}`);
}

// ---------------------------------------------------------------------------------------------------------
say("\n##### 4. THE MIRRORED FRAMES: from every held state of arm S (every frame, seed 1), both starts on the frame mirrored left to right; loops 1 to 4; steps / distinct frames");
for (const c of MAIN) {
    const m = mirror[c];
    if (!m) {
        say(`   ${c}: MISSING`);
        continue;
    }
    const s = (x) => `${x[0]} / ${x[1]}`;
    say(`   ${c.padEnd(20)} states ${s(m.states)} | accepted by the shipped start ${s(m.shipped)} | by the second start ${s(m.second)} | by both ${s(m.both)} | by the second where the shipped is refused ${s(m.extra)} (not across the loop ${s(m.extraNC)}) | the shipped accepted with 13 inliers or fewer ${s(m.lowShipped)}, replaced by the second ${s(m.lowReplaced)}`);
    for (const x of m.list.slice(0, 40)) say(`        ${x}`);
}
say(`   total: held states ${sum(Object.values(mirror).map((m) => m.states[0]))}, distinct frames ${sum(Object.values(mirror).map((m) => m.states[1]))}`);
say(`   total: accepted by the shipped start ${mirrorShipped}, by the second start ${mirrorSecond}, by the second where the shipped is refused ${mirrorExtra}${mirrorShipped === 0 && mirrorSecond === 0 ? "  ->  BOTH 0: the test passes but shows little" : ""}`);

// ---------------------------------------------------------------------------------------------------------
say("\n##### 5. THE COST");
say("-- second starts per 100 processed frames (median of the seeds; worst seed) and the most in any one second, per clip, schedule and arm");
for (const c of [...MAIN, ...QUIET])
    for (const p of ["every", "D15", "D25"]) {
        const parts = [];
        for (const a of armsOf(c, p).filter((x) => !["S", "Sp"].includes(x))) {
            const M = seedsOf(c, p, a).map((k) => get(c, p, a, k)).filter(Boolean);
            if (!M.length) continue;
            const v = M.map((m) => (100 * m.ss) / m.processed);
            parts.push(`${a} ${f2(med(v))} (${f2(max(v))}) max/s ${max(M.map((m) => m.maxPerSecond))}`);
        }
        say(`   ${c.padEnd(20)} ${p.padEnd(5)} ${parts.join(" | ")}`);
    }
say("\n-- on this desktop, one process at a time: arm B, every frame, seed 1; the tracker's own trackMs of each held step; ms");
{
    const all1 = [];
    const all2 = [];
    for (const c of MAIN) {
        const f = `out/timing/timing-${c}.every.B.s1.json`;
        if (!existsSync(U(f))) {
            say(`   ${c}: MISSING`);
            continue;
        }
        const T = J(f).filter((t) => t[1] !== null);
        const a = T.map((t) => t[0]).sort((x, y) => x - y);
        const b = T.map((t) => t[0] + t[1]).sort((x, y) => x - y);
        all1.push(...a);
        all2.push(...b);
        say(`   ${c.padEnd(20)} held steps ${T.length}: a step alone median ${f3(med(a))} p95 ${f3(pct(a, 0.95))}; with the second start median ${f3(med(b))} p95 ${f3(pct(b, 0.95))}; ratio of the medians ${f2(med(b) / med(a))}, of the 95th percentiles ${f2(pct(b, 0.95) / pct(a, 0.95))}`);
    }
    if (all1.length) {
        all1.sort((x, y) => x - y);
        all2.sort((x, y) => x - y);
        say(`   all eight clips       held steps ${all1.length}: a step alone median ${f3(med(all1))} p95 ${f3(pct(all1, 0.95))}; with the second start median ${f3(med(all2))} p95 ${f3(pct(all2, 0.95))}; ratio of the medians ${f2(med(all2) / med(all1))}, of the 95th percentiles ${f2(pct(all2, 0.95) / pct(all1, 0.95))}`);
    }
}
writeFileSync(U("out/tables.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
