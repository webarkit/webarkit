// A reviewer's post-hoc check, read-only, on the rows of the jobs that have finished (a summary exists):
// the arms' rules on EVERY row, the charge, the schedule, the lock's mirror, and the strict form of the first
// difference from S. It prints counts of rows checked and of violations, and no figure of the check's rule.
// usage: node posthoc.mjs <report folder>/out/runs <videos dir> <exit clips dir>
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
const [RUNS, V, M] = process.argv.slice(2);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const ptsCache = new Map();
const ptsOf = (file) => {
    if (!ptsCache.has(file)) {
        const path = (file.startsWith("exit") ? M : V) + "/" + file;
        ptsCache.set(file, JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts_time", "-of", "json", path], { maxBuffer: 64 << 20 }).toString()).frames.map((f) => Number(f.pts_time)));
    }
    return ptsCache.get(file);
};
const W13 = 13;
const CMP = ["k", "state", "reason", "loss", "attempted", "observed", "unconverged", "rejected", "lost", "stepInliers", "rms", "matches", "detInliers", "H", "Ht"];
const key = (r) => JSON.stringify(CMP.map((f) => r[f]));
const tot = { summaries: 0, runs: 0, rows: 0, firstKinds: {}, firstVsSummary: 0 };
const V_ = {};
const viol = (what, where) => {
    (V_[what] ??= []).push(where);
};
for (const f of readdirSync(RUNS).filter((x) => x.endsWith(".summary.json")).sort()) {
    const s = JSON.parse(readFileSync(`${RUNS}/${f}`, "utf8"));
    tot.summaries++;
    const { name: sched, stepMs: STEP, acquireMs: ACQ, detectMs: DET } = s.schedule;
    const pts = ptsOf(s.clip.file);
    const n = pts.length;
    if (n !== s.clip.framesPerLoop) viol("frames a loop differ from ffprobe's", f);
    const period = pts[n - 1] - pts[0] + (pts[1] - pts[0]);
    const times = Array.from({ length: s.loops * n }, (_, k) => pts[k % n] + Math.floor(k / n) * period);
    const next = (i, busyMs) => {
        const until = times[i] + busyMs / 1000;
        let j = i + 1;
        while (j < times.length && times[j] < until) j++;
        return j;
    };
    if (s.fault !== null) viol("a fault was set", f);
    const bySeed = new Map();
    for (const r of s.runs) if (r.arm) (bySeed.get(r.seed) ?? bySeed.set(r.seed, []).get(r.seed)).push(r);
    const checksOf = new Map(s.runs.filter((r) => r.checks).map((r) => [r.seed, r.checks]));
    for (const [seed, list] of bySeed) {
        let S = null;
        for (const run of list) {
            const arm = run.arm;
            const where = `${s.clip.tag} ${sched} ${arm} s${seed}`;
            const p = `${RUNS}/${s.clip.tag}.${sched}.${arm}.s${seed}.frames.jsonl`;
            if (!existsSync(p)) {
                viol("rows missing", where);
                continue;
            }
            const text = readFileSync(p, "utf8");
            if (sha(text) !== run.framesSha256) viol("rows differ from the summary's hash", where);
            const R = text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
            tot.runs++;
            tot.rows += R.length;
            if (R.length !== run.processed) viol("row count differs from the summary's", where);
            const kind = { S: "S", Sp: "S", Z: "Z", Z0: "Z", Zx: "Z", W: "W", Wx: "W", B: "B" }[arm];
            const skipCross = arm === "Zx" || arm === "Wx";
            let from = null;
            R.forEach((r, j) => {
                const at = `${where} row ${j}`;
                if (times[r.k] !== r.time || r.k !== r.loop * n + r.frame || pts[r.frame] !== r.media) viol("k, time or media", at);
                if (r.seed !== seed || r.arm !== arm) viol("arm or seed field", at);
                // the lock's mirror, re-derived from the states alone
                const loop = Math.floor(r.k / n);
                const cross = from !== null && (from.cur < loop * n || (from.prev !== null && from.prev < loop * n));
                if (r.step !== (from !== null)) viol("a step without a lock, or a lock without a step", at);
                if ((r.prev ?? null) !== (from ? from.prev : null) || (r.cur ?? null) !== (from ? from.cur : null) || r.cross !== cross) viol("prev, cur or cross", at);
                if (r.held !== (from === null ? null : from.prev !== null)) viol("held", at);
                if ((r.sh !== null) !== r.step) viol("sh without a step", at);
                const held = r.held === true;
                const want = r.step && held && (kind === "B" || (kind === "Z" && !r.sh.ok) || (kind === "W" && (!r.sh.ok || r.sh.inliers <= W13))) && !(skipCross && cross);
                if (r.ss !== null && !held) viol("a second start on a step that is not held", at);
                if ((r.ss !== null) !== !!want) viol("the second start ran, or did not, against the arm's rule", at);
                const kept = r.ss !== null && r.ss.kept === true;
                if (r.ss !== null && kept !== (r.ss.ok && (!r.sh.ok || r.ss.inliers > r.sh.inliers))) viol("which pose is kept", at);
                if (r.step) {
                    const ok = kept ? true : r.sh.ok;
                    if (ok !== (r.state === "TRACK")) viol("the state is not the kept start's", at);
                    if ((kept ? r.ss.inliers : r.sh.inliers) !== r.stepInliers) viol("the step's inliers are not the kept start's", at);
                    if ((ok ? null : r.sh.loss) !== r.loss) viol("the loss is not the shipped start's", at);
                    if (r.state === "TRACK" && (r.Ht === null || r.Ht.length !== 9)) viol("no pose on a TRACK row", at);
                } else if (r.state === "TRACK" || r.loss !== null || r.ss !== null) viol("TRACK, a loss or a second start without a step", at);
                const phantom = arm === "Sp" && held && cross && r.step && !r.sh.ok;
                const charge = STEP === null ? 0 : (arm !== "Z0" && r.ss !== null ? 1 : 0) + (phantom ? 1 : 0);
                if (r.charged !== charge) viol("charged is not one per second start that ran (or Sp's rule)", at);
                const base = ACQ + (r.step ? STEP : 0) + (r.state === "TRACK" ? 0 : DET);
                const kn = j + 1 < R.length ? R[j + 1].k : times.length;
                const expect = STEP === null ? r.k + 1 : next(r.k, base + charge * STEP);
                if (expect !== kn) viol("the next frame is not the schedule's", at);
                from = r.state === "TRACK" ? { prev: from.cur, cur: r.k } : r.state === "DETECT" ? { prev: null, cur: r.k } : null;
            });
            if (arm === "S") {
                S = R;
                continue;
            }
            if (!S) {
                viol("no S rows before this arm", where);
                continue;
            }
            // the first difference from S, strict
            const m = Math.min(R.length, S.length);
            let d = -1;
            for (let i = 0; i < m; i++)
                if (key(R[i]) !== key(S[i])) {
                    d = i;
                    break;
                }
            if (d < 0 && R.length !== S.length) d = m;
            let kindOf;
            if (d < 0) kindOf = "none";
            else if (d < R.length && d < S.length && R[d].k === S[d].k) {
                const a = R[d];
                const b = S[d];
                const fine = a.held === true && a.ss !== null && a.ss.kept === true && JSON.stringify(a.sh) === JSON.stringify(b.sh) && (!a.sh.ok || JSON.stringify(a.H1) === JSON.stringify(b.Ht));
                kindOf = fine ? "kept second start, same frame, same shipped start" : "VIOLATION same frame";
                if (!fine) viol("first difference on the same frame is not a kept second start after an equal shipped start", `${where} row ${d}`);
            } else if (d >= S.length) {
                kindOf = "VIOLATION longer than S";
                viol("the arm has a row S never had", `${where} row ${d}`);
            } else {
                const b = d > 0 ? R[d - 1] : null;
                const baseS = b ? ACQ + (b.step ? STEP : 0) + (b.state === "TRACK" ? 0 : DET) : 0;
                const fine = b !== null && STEP !== null && b.charged > 0 && b.held === true && (d < R.length ? R[d].k : times.length) === next(b.k, baseS + b.charged * STEP) && S[d].k === next(b.k, baseS);
                kindOf = fine ? "moved by exactly the charge on the row before" : "VIOLATION moved";
                if (!fine) viol("first difference on another frame is not the charge's", `${where} row ${d}`);
            }
            tot.firstKinds[kindOf] = (tot.firstKinds[kindOf] ?? 0) + 1;
            const theirs = checksOf.get(seed)?.first?.[arm];
            if (!theirs || theirs.ok !== true || (theirs.at ?? -1) !== d) {
                tot.firstVsSummary++;
                viol("the summary's first difference is absent, not ok, or at another record", `${where}: rows ${d}, summary ${JSON.stringify(theirs)}`);
            }
        }
        const c = checksOf.get(seed);
        if (!c) viol("no checks entry for a seed", `${s.clip.tag} ${sched} s${seed}`);
        else if (seed === 1 && !/^equal to replayRun, \d+ records$/.test(c.armS ?? "")) viol("seed 1 not compared with replayRun", `${s.clip.tag} ${sched}`);
    }
}
console.log(JSON.stringify(tot, null, 1));
const names = Object.keys(V_);
console.log(names.length ? "VIOLATIONS" : "no violation");
for (const k of names) console.log(` ${V_[k].length} x ${k}: ${V_[k].slice(0, 4).join(" | ")}`);
