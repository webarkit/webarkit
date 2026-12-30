import fs from "node:fs";
import { load, compute, CLIPS, FIG, HERE } from "./calcola.mjs";
const x = compute(load());
for (const c of CLIPS) for (const a of ["off", "on"]) { const P = x.poses[c][a], d = [...P.dists].sort((p, q) => p - q); delete P.dists; P.medianPx = (d[(d.length - 1) >> 1] + d[d.length >> 1]) / 2; P.maxPx = d.at(-1); }
fs.writeFileSync(HERE + "risultato.json", JSON.stringify(x, null, 1) + "\n");
const n = (v, k = 4) => v.toFixed(k), L = [], row = (...a) => L.push("| " + a.join(" | ") + " |"), head = (...a) => { row(...a); row(...a.map(() => "---")); };
const NAME = { interruptionsPerMin: "interruptions per minute", waitSPerMin: "wait, s per minute", trackPct: "TRACK share, %" };
L.push("# Independent recount", "", "Written by `scrivi.mjs` from `calcola.mjs` and `regola.mjs`; full precision in `risultato.json`.", "", "## 1. The 48 runs", "");
head("run", "clip", "pair", "arm", "interruptions/min", "wait s/min", "TRACK %", "interruptions", "wait ms", "TRACK/frames");
for (const r of x.perRun) row(r.run, r.clip, r.pair, r.arm, n(r.interruptionsPerMin), n(r.waitSPerMin), n(r.trackPct), r.totals.interruptions, n(r.totals.waitMs, 1), `${r.totals.track}/${r.totals.frames}`);
L.push("", "## 2. Per clip", "");
head("figure", "clip", "off mean", "on mean", "m_c", "s_c", "95% low", "95% high");
for (const f of FIG) for (const c of CLIPS) { const s = x.clips[f][c]; row(NAME[f], c, n(s.off), n(s.on), n(s.m), n(s.s), n(s.lo), n(s.hi)); }
L.push("", "## 3. The three clips together", "");
head("figure", "off", "on", "D", "SE", "nu", "t", "95% low", "95% high", "D, % of off");
for (const f of FIG) { const s = x.all[f]; row(NAME[f], n(s.off), n(s.on), n(s.D), n(s.SE), n(s.nu), n(s.t), n(s.lo), n(s.hi), n(s.pctOfOff)); }
L.push("", "## 4. R5 and the second tries (counted loops, whole)", "");
head("clip", "distinct frames kept", "wrong", "share %", "tries run", "tries kept", "run, from the starts", "kept, from the starts");
const S = (k) => CLIPS.reduce((a, c) => a + x.tries[c][k], 0);
for (const c of CLIPS) row(c, x.r5[c].distinct, x.r5[c].wrong, n(x.r5[c].sharePct), x.tries[c].run, x.tries[c].kept, x.tries[c].runFromStart, x.tries[c].keptFromStart);
row("all", x.r5.all.distinct, x.r5.all.wrong, n(x.r5.all.sharePct), S("run"), S("kept"), S("runFromStart"), S("keptFromStart"));
const worst = x.keptList.reduce((a, b) => (b.d > a.d ? b : a)); L.push("", `Largest distance of a kept try: ${n(worst.d)} px (${worst.clip}, run ${worst.run}, loop ${worst.loop}, t ${worst.t}).`);
L.push("", "## 5. Poses, and wrong poses", "");
head("clip", "arm", "poses, all", "wrong", "poses, from the starts", "wrong", "DETECT", "wrong", "TRACK", "wrong");
for (const c of CLIPS) for (const a of ["off", "on"]) { const P = x.poses[c][a]; row(c, a, P.all, P.allWrong, P.fromStart, P.fromStartWrong, P.detect, P.detectWrong, P.track, P.trackWrong); }
L.push("", "The DETECT and TRACK columns are over the counted loops whole.", "", "## 6. Loops without a common start", "", x.noStart.length ? JSON.stringify(x.noStart) : "None: all 96 have one.", "", "## 7. The rule", "");
head("clause", "reads"); for (const k in x.rule) row(k, x.rule[k] ? "holds" : "fails"); L.push("", `Outcome: **${x.outcome}**.`, "");
fs.writeFileSync(HERE + "risultato.md", L.join("\n"));
