/**
 * Every saved row against the rules: what the harness's fatal checks do not cover. The first check's
 * c2-audit-rows.mjs, for one pass. Read-only on the rows; nothing is run again; the clips' times are read
 * again with ffprobe.
 * usage: node c2-audit.mjs <tag,tag,...> [out file]   (the summaries out/runs/<tag>.<schedule>.<arms>.summary.json)
 *
 * On every row: A the timeline and the run's start and seed; B the lock's mirror, made again from the states alone;
 * C a second try exactly on a held step the shipped step refused, in Z only; D it is kept exactly when accepted;
 * E state, inliers, loss and pose are the kept start's; F the charge; G the next frame is the schedule's, charge
 * included, and the run ends only where none is left; H on every held step, the last pose is that of the row at
 * `cur`, and the prediction is `predictHomography` of the poses at `prev` and `cur`.
 * And Z's first difference from S, exact: a second try kept on S's own frame after a step with S's outcome, or
 * another frame than S's, moved by exactly the charge; at the record the harness wrote down.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { SCHEDULES, at, sha } from "./common.mjs";
const U = (p) => new URL(p, import.meta.url);
const tags = process.argv[2].split(",");
const { predictHomography } = await import(at("packages/nft-tracker/dist/index.js"));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const L = [];
const viol = {};
const bad = (what, where) => (viol[what] ??= []).push(where);
const tot = { runs: 0, rows: 0, held: 0, tries: 0, kept: 0, lock: 0 };
const firsts = {};

for (const f of readdirSync(U("out/runs/")).filter((f) => f.endsWith(".summary.json")).sort()) {
    const s = JSON.parse(readFileSync(U("out/runs/" + f), "utf8"));
    if (!tags.includes(s.tag)) continue;
    const { stepMs, acquireMs, detectMs } = SCHEDULES[s.schedule.name];
    if (s.schedule.stepMs !== stepMs || s.schedule.acquireMs !== acquireMs || s.schedule.detectMs !== detectMs) bad("the schedule's times", f);
    const times = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts_time", "-of", "csv=p=0", s.clip.path], { maxBuffer: 1 << 26 })
        .toString().split(/\r?\n/).map((l) => l.replace(/,.*$/, "").trim()).filter(Boolean).map(Number);
    if (times.length !== s.clip.frames) bad("the clip's frames", f);
    const next = (i, ms) => {
        const until = times[i] + ms / 1000;
        for (let j = i + 1; j < times.length; j++) if (times[j] >= until) return j;
        return times.length;
    };
    const byStart = new Map();
    for (const run of s.runs) {
        const { arm, start } = run;
        const where = `${s.tag} ${s.schedule.name} ${arm} k${start}`;
        const p = U(`out/runs/${s.tag}.${s.schedule.name}.${arm}.k${start}.frames.jsonl`);
        if (!existsSync(p)) { bad("the rows are missing", where); continue; }
        const text = readFileSync(p, "utf8");
        if (sha(text) !== run.framesSha256) bad("not the rows the summary hashed", where);
        const R = text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
        if (R.length !== run.processed) bad("the count of rows", where);
        tot.runs++;
        tot.rows += R.length;
        const pose = new Map();
        let from = null;
        R.forEach((r, j) => {
            const v = (what) => bad(what, `${where} row ${j} frame ${r.frame}`);
            // A
            if (r.proc !== j || r.media !== times[r.frame] || (j === 0 && r.frame !== start)) v("A the timeline");
            if (r.arm !== arm || r.start !== start || r.seed !== start + 1) v("A the run's arm, start and seed");
            // B
            if (r.step !== (from !== null) || r.prev !== (from?.prev ?? null) || r.cur !== (from?.cur ?? null) || r.held !== (from === null ? null : from.prev !== null)) v("B the lock's mirror");
            if ((r.sh !== null) !== r.step) v("B a step without its outcome");
            const held = r.held === true;
            if (held) tot.held++;
            // C
            const wants = arm === "Z" && held && !r.sh.ok;
            if ((r.ss !== null) !== wants) v("C the second try against the rule");
            // D
            if (r.kept !== (r.ss !== null && r.ss.ok)) v("D which pose is kept");
            if (r.ss !== null) tot.tries++;
            if (r.kept) tot.kept++;
            // E
            if (r.step) {
                const o = r.kept ? r.ss : r.sh;
                if (o.ok !== (r.state === "TRACK") || o.inliers !== r.inliers || o.rms !== r.rms) v("E the frame's result is not the kept start's");
                if ((r.state === "TRACK" ? null : r.sh.loss) !== r.loss) v("E the loss");
                if (r.kept && !same(r.Ht, r.H2)) v("E the pose is not the kept second try's");
            } else if (r.state === "TRACK" || r.loss !== null) v("E TRACK or a loss without a step");
            if ((r.state === "TRACK") !== Array.isArray(r.Ht) || (r.state === "DETECT") !== Array.isArray(r.Hd)) v("E the state and the pose");
            // F
            if (r.charged !== (r.ss !== null ? 1 : 0)) v("F the charge");
            // G
            const busy = acquireMs + (r.step ? stepMs : 0) + (r.ss !== null ? stepMs : 0) + (r.state === "TRACK" ? 0 : detectMs);
            if ((j + 1 < R.length ? R[j + 1].frame : times.length) !== next(r.frame, busy)) v("G the next frame is not the schedule's");
            // H
            if (held) {
                tot.lock++;
                const cur = pose.get(from.cur);
                const prev = pose.get(from.prev);
                if (!same(r.last, cur)) v("H the last pose is not that of the row at cur");
                const q = predictHomography(Float64Array.from(prev), Float64Array.from(cur));
                if (!same(r.pred, q.ok ? [...q.H] : "none")) v("H the prediction is not that of the poses at prev and cur");
            } else if (r.last !== null || r.pred !== null) v("H a starting pose without a held step");
            if (r.state === "TRACK") { pose.set(r.frame, r.Ht); from = { prev: from ? from.cur : null, cur: r.frame }; }
            else if (r.state === "DETECT") { pose.set(r.frame, r.Hd); from = { prev: null, cur: r.frame }; }
            else from = null;
        });
        if (arm === "S") { byStart.set(start, R); continue; }
        const S = byStart.get(start);
        const core = (r) => JSON.stringify([r.frame, r.state, r.reason, r.loss, r.inliers, r.rms, r.matches, r.detInliers, r.Ht, r.Hd]);
        let d = 0;
        while (d < R.length && d < S.length && core(R[d]) === core(S[d])) d++;
        let kind = "no difference";
        let ok = true;
        let atRow = d;
        if (d === R.length && d === S.length) atRow = null;
        else if (R[d] && S[d] && R[d].frame === S[d].frame) {
            kind = "a second try kept on S's frame";
            ok = R[d].kept && R[d].held === true && same(R[d].sh, S[d].sh);
        } else {
            kind = "moved by exactly the charge";
            const b = R[d - 1];
            const base = b ? acquireMs + (b.step ? stepMs : 0) + (b.state === "TRACK" ? 0 : detectMs) : 0;
            ok = Boolean(b && S[d] && b.ss !== null && next(b.frame, base) === S[d].frame && next(b.frame, base + stepMs) === (R[d]?.frame ?? times.length));
        }
        if (!ok) bad(`Z's first difference from S: not ${kind}`, `${where} row ${d}`);
        if (run.check.at !== atRow || run.check.ok !== true) bad("the harness's first difference is another", where);
        firsts[`${s.schedule.name}, ${kind}`] = (firsts[`${s.schedule.name}, ${kind}`] ?? 0) + 1;
    }
}
L.push(`runs ${tot.runs}, rows ${tot.rows}, held steps ${tot.held}, second tries ${tot.tries}, kept ${tot.kept}; held steps whose two poses were checked ${tot.lock}`);
for (const [k, n] of Object.entries(firsts).sort()) L.push(`   Z's first difference from S: ${k}: ${n} runs`);
for (const [k, v] of Object.entries(viol)) L.push(`VIOLATION, ${v.length} x ${k}: ${v.slice(0, 3).join(" | ")}`);
const n = Object.values(viol).reduce((a, v) => a + v.length, 0);
L.push(n ? `VIOLATIONS: ${n}` : tot.runs ? "ALL ROWS AS THE RULES SAY" : "NO RUN READ");
if (process.argv[3]) writeFileSync(U(process.argv[3]), L.join("\n") + "\n");
console.log(L.join("\n"));
process.exit(n || !tot.runs ? 1 : 0);
