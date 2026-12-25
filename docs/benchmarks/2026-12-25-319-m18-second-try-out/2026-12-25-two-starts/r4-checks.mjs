/**
 * The gate before the reading: the processes, their summaries and the rows they hashed, and the three fatal
 * checks as the harness made them. usage: node r4-checks.mjs  ->  out/checks.txt; exit 1 unless everything holds.
 * r1-read.mjs refuses to read the rows unless this file ends in GATE PASSED (and check-m17.mjs and
 * c2-audit-rows.mjs passed too).
 * A process that fails a fatal check stops with a non-zero exit before it writes a summary; the rows of its
 * earlier arms stay on disk, so the gate asks that every run the reading expects is named in a summary and that
 * its rows are the ones the summary hashed.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { expected } from "./r1-read.mjs";
const U = (p) => new URL(p, import.meta.url);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const L = [];
const say = (x = "") => L.push(x);
let fails = 0;
const must = (ok, what) => {
    if (!ok) fails++;
    say(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const lines = (f) => readFileSync(U(f), "utf8").split("\n").filter(Boolean);
const planned = lines("out/jobs.txt");
const jobs = lines("out/run-all.txt");
const done = new Set(jobs.filter((j) => j.startsWith("exit 0 ")).map((j) => j.slice(7)));
must(planned.length === jobs.length && planned.every((p) => done.has(p)), `processes: ${planned.length} planned, ${jobs.length} ended, ${done.size} with exit 0`);
for (const j of jobs.filter((x) => !x.startsWith("exit 0 "))) say(`     not exit 0: ${j}`);
const S = readdirSync(U("out/runs/"))
    .filter((f) => f.endsWith(".summary.json") && !/^(neg|timing)-/.test(f))
    .map((f) => ({ f, ...JSON.parse(readFileSync(U("out/runs/" + f), "utf8")) }));
must(S.length === planned.length, `summaries: ${S.length}, one per process`);
const one = (name, v) => {
    const u = [...new Set(v)];
    must(u.length === 1, `${name}: ${u.length === 1 ? u[0] : "DIFFERENT VALUES " + u.join(" | ")}`);
};
one("head", S.map((s) => s.head));
one("node", S.map((s) => s.node));
one("ffmpeg", S.map((s) => s.ffmpeg));
one("target sha256", S.map((s) => s.target.sha256));
const fixed = sha(readFileSync(U("00-fissato.md")));
const script = sha(readFileSync(U("a5-starts.mjs")));
const first = (f) => readFileSync(U(f), "utf8").trim().split(/\s+/)[0];
must(S.every((s) => s.fixedSha256 === fixed) && first("out/00-fissato.sha256") === fixed, `00-fissato.md is ${fixed}: as recorded before the runs, and in every summary`);
must(S.every((s) => s.scriptSha256 === script) && first("out/a5-starts.sha256") === script, `a5-starts.mjs is ${script}: as recorded before the sweep, and in every summary`);
must(!S.some((s) => s.fault !== null), "no summary with a fault injected (TS_FAULT)");
must(S.every((s) => s.schedule.acquireMs === (s.clip.tag.includes("@41") ? 41 : 20.4) && s.schedule.detectMs === 83.2 && s.schedule.stepMs === { every: null, D15: 15, D25: 25 }[s.schedule.name]), "every schedule's times: acquisition 20.4 ms (41 for the tag @41), detection 83.2 ms, step null, 15 or 25 ms");
const clips = new Map();
for (const s of S) clips.set(s.clip.file, new Set([...(clips.get(s.clip.file) ?? []), `${s.clip.sha256} ${s.clip.source} -> ${s.clip.processing}, ${s.clip.framesPerLoop} frames`]));
say("clips:");
for (const [c, v] of [...clips].sort()) say(`     ${c}: ${[...v].join(" | ")}`);
must([...clips.values()].every((v) => v.size === 1), "each clip has one hash, one size and one frame count in every summary");
const M17 = { "exit.mp4": "60e19cdfc8703e5e1034a1f6a1e0c7172e9e2ee0a6cf979871a46d16fe677e59", "exit-board.mp4": "59e6a7d7f0adb4421bfb17a4cc273a07611b6ba24127ce2d997bf5368a47444d" };
must(Object.entries(M17).every(([c, h]) => [...(clips.get(c) ?? [])].every((x) => x.startsWith(h))), "exit.mp4 and exit-board.mp4 have the SHA-256 of M17's record");

// Every run the reading expects: named in a summary, and its rows the ones the summary hashed.
const named = new Map();
for (const s of S) for (const r of s.runs) if (r.arm) named.set(`${s.clip.tag}|${s.schedule.name}|${r.arm}|${r.seed}`, r);
let absent = 0;
let other = 0;
let rows = 0;
for (const [tag, p, arm, seed] of expected()) {
    const r = named.get(`${tag}|${p}|${arm}|${seed}`);
    const base = `out/runs/${tag}.${p}.${arm}.s${seed}`;
    if (!r || !existsSync(U(base + ".frames.jsonl")) || !existsSync(U(base + ".steps.jsonl"))) {
        absent++;
        continue;
    }
    const text = readFileSync(U(base + ".frames.jsonl"), "utf8");
    rows += text.split("\n").length - 1;
    if (sha(text) !== r.framesSha256 || sha(readFileSync(U(base + ".steps.jsonl"), "utf8")) !== r.stepsSha256) other++;
}
must(absent === 0 && other === 0, `runs the reading expects: ${expected().length}; not in a summary or without rows ${absent}; rows that are not the ones the summary hashed ${other}; rows ${rows}`);
must(named.size === expected().length, `runs named in the summaries: ${named.size}`);

say("\nFATAL CHECK 1: arm S, through the override, against replayRun on an untouched NftTracker (every record but its timings), at seed 1");
let n1 = 0;
let bad1 = 0;
const seen1 = [];
for (const s of S)
    for (const r of s.runs)
        if (r.checks && r.checks.plainRecords !== null) {
            n1++;
            const ok = typeof r.checks.armS === "string" && r.checks.armS.startsWith("equal to replayRun");
            if (!ok) bad1++;
            seen1.push(`${s.clip.tag} ${s.schedule.name} seed ${r.seed}: ${r.checks.armS}`);
        }
for (const x of seen1.sort()) say(`     ${x}`);
const want1 = new Set(expected().filter(([, , a, k]) => a === "S" && k === 1).map(([t, p]) => `${t}|${p}`));
must(bad1 === 0 && n1 === want1.size, `arm S compared with replayRun in ${n1} clip-and-schedule runs at seed 1 (expected ${want1.size}), equal in ${n1 - bad1}`);

say("\nFATAL CHECK 2, as the harness made it: each arm's first difference from S is on a frame where its second start ran on a held step, or on the frame after a charged step and another frame of the clip. Its exact form, on every run, is c2-audit-rows.mjs's (out/audit-rows.txt)");
let n2 = 0;
let bad2 = 0;
for (const s of S)
    for (const r of s.runs)
        if (r.checks)
            for (const d of Object.values(r.checks.first)) {
                n2++;
                if (!d.ok) bad2++;
            }
must(bad2 === 0 && n2 === named.size - [...named.keys()].filter((k) => k.split("|")[2] === "S").length, `${n2} arm runs compared with S, ${n2 - bad2} allowed`);

say("\nFATAL CHECK 3: reads of the global Math.random in a seeded run");
must(done.size === jobs.length, `${named.size} arm runs and ${n1} replayRun runs went through countGlobalRandomReads; a read stops the process, and ${jobs.length - done.size} processes stopped`);
say(`\nsecond starts run over all the runs (six loops): ${[...named.values()].reduce((a, r) => a + r.secondStarts, 0)}; processed frames: ${[...named.values()].reduce((a, r) => a + r.processed, 0)}`);
say(`\n${fails === 0 ? "GATE PASSED" : "GATE FAILED: " + fails}`);
writeFileSync(U("out/checks.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
process.exit(fails ? 1 : 0);
