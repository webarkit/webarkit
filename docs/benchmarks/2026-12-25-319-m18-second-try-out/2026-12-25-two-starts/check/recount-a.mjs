// recount-a.mjs: an independent recount, part A: the lock, the gain and the cost.
//
// Applies 00-fissato.md (section 2, "Come la leggo") to the saved rows, with the fields as
// README-rows.md describes them. It counts from the frame rows of out/runs and from nothing else
// of the author's: no script, no table, no count. It runs no tracker and decodes no video.
//
//   reads   ../00-fissato.md and ../README-rows.md (only to print their SHA-256; the definitions
//           were read by hand and are written out below, each beside the line that applies it),
//           ../out/runs/<tag>.<schedule>.<arm>.s<seed>.frames.jsonl,
//           ../out/runs/*.summary.json: the one field 'fixedSha256' (the hash of 00-fissato.md
//           that each process recorded), and no other field
//   writes  ./recount-a.txt, ./recount-a.json
//
//   node --max-old-space-size=8192 recount-a.mjs

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.resolve(HERE, "..");
const RUNS = path.join(BASE, "out", "runs");
const OUT_TXT = path.join(HERE, "recount-a.txt");
const OUT_JSON = path.join(HERE, "recount-a.json");

// README-rows.md, "The runs": frames a loop.
const FRAMES_PER_LOOP = {
    "pinball-bench": 298,
    "pinball-bench-table": 267,
    "pinball-fast": 898,
    "pinball-fast-locked": 905,
    "pinball-distance": 1486,
    "pinball-edge": 1136,
    exit: 2118,
    "exit-board": 490,
    "pinball-static": 363,
    "pinball-tilt-cross": 417,
    "pinball-tilt-mid": 657,
    "pinball-tilt-sweep": 868,
};
const SIX = [
    "pinball-bench",
    "pinball-bench-table",
    "pinball-fast",
    "pinball-fast-locked",
    "pinball-distance",
    "pinball-edge",
];
const EIGHT = [...SIX, "exit", "exit-board"];
const QUIET = ["pinball-static", "pinball-tilt-cross", "pinball-tilt-mid", "pinball-tilt-sweep"];
const CLIP_ORDER = [...EIGHT, ...QUIET];
const SCHED_ORDER = ["every", "D15", "D25"];
const ARM_ORDER = ["S", "Sp", "Z", "Zx", "W", "Wx", "B", "Z0"];
const RULE_ARMS = ["Z", "W", "Zx", "Wx"];
const RULE_SCHEDS = ["D15", "D25"];
const SEEDS8 = [1, 2, 3, 4, 5, 6, 7, 8];
const LOOPS = 6;
const COUNTED_FIRST = 1; // 00-fissato.md: "Contati: i giri 1-4 di sei (indici 0-5)."
const COUNTED_LAST = 4;
const STEP_MS = { every: null, D15: 15, D25: 25 };
const ACQUIRE_MS = 20.4;
const DETECT_MS = 83.2;
const W_INLIERS = 13; // the brief's table: "accepted with 13 inliers or fewer"

// 00-fissato.md, "Che cosa si era visto prima della regola": the chat's table, D15, seed 1, no time
// charged. Copied here only to be printed beside this recount's own figures (section 6).
const BRIEF_TABLE = {
    "pinball-bench": { s: 76.2, z: 79.7, lossS: 4, lossZ: 4 },
    "pinball-bench-table": { s: 85.9, z: 87.3, lossS: 6, lossZ: 0 },
    "pinball-fast": { s: 93.3, z: 94.6, lossS: 36, lossZ: 16 },
    "pinball-fast-locked": { s: 97.4, z: 97.5, lossS: 6, lossZ: 4 },
    "pinball-distance": { s: 99.6, z: 99.9, lossS: 8, lossZ: 0 },
    "pinball-edge": { s: 99.3, z: 99.8, lossS: 8, lossZ: 0 },
};

const counted = (r) => r.loop >= COUNTED_FIRST && r.loop <= COUNTED_LAST;

// ---------------------------------------------------------------------------------------------
// What does not fit README-rows.md is collected here, never thrown away. (Both maps are swapped
// for empty ones while the checks are tried on altered rows, further down.)
let findings = new Map();
function flag(kind, where) {
    let f = findings.get(kind);
    if (!f) findings.set(kind, (f = { count: 0, examples: [] }));
    f.count++;
    if (f.examples.length < 5) f.examples.push(where);
}
let checksDone = new Map();
function did(kind, n = 1) {
    checksDone.set(kind, (checksDone.get(kind) ?? 0) + n);
}

// ---------------------------------------------------------------------------------------------
// The files.
const NAME = /^(.+)\.(every|D15|D25)\.([A-Za-z0-9]+)\.s(\d+)\.frames\.jsonl$/;
const all = fs
    .readdirSync(RUNS)
    .filter((f) => f.endsWith(".frames.jsonl"))
    .sort();
const runFiles = [];
const beside = [];
const unparsed = [];
for (const f of all) {
    const m = NAME.exec(f);
    if (!m) {
        unparsed.push(f);
        continue;
    }
    const run = { file: f, tag: m[1], sched: m[2], arm: m[3], seed: Number(m[4]) };
    if (run.tag.includes("@")) beside.push(run);
    else runFiles.push(run);
}
const order = (list, x) => {
    const i = list.indexOf(x);
    return i < 0 ? list.length : i;
};
runFiles.sort(
    (a, b) =>
        order(CLIP_ORDER, a.tag) - order(CLIP_ORDER, b.tag) ||
        order(SCHED_ORDER, a.sched) - order(SCHED_ORDER, b.sched) ||
        order(ARM_ORDER, a.arm) - order(ARM_ORDER, b.arm) ||
        a.seed - b.seed,
);

function readRows(file) {
    const text = fs.readFileSync(path.join(RUNS, file), "utf8");
    if (text.includes("\r")) flag("a file has a carriage return", file);
    const lines = text.split("\n");
    if (lines.at(-1) === "") lines.pop();
    else flag("a file does not end with a newline", file);
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i] === "") {
            flag("a file has an empty line", `${file} line ${i + 1}`);
            continue;
        }
        rows.push(JSON.parse(lines[i]));
    }
    return rows;
}

// The time of every frame of the six loops, from the every-frame run of arm S at seed 1, which
// processes them all. It serves the two checks on the schedule below and nothing in the counts.
const timelines = new Map();
function timelineOf(tag) {
    if (timelines.has(tag)) return timelines.get(tag);
    const file = `${tag}.every.S.s1.frames.jsonl`;
    let T = null;
    if (fs.existsSync(path.join(RUNS, file))) {
        const rows = readRows(file);
        const total = FRAMES_PER_LOOP[tag] * LOOPS;
        if (rows.length !== total) {
            flag(
                "the every-frame run of S does not hold every frame",
                `${file}: ${rows.length} rows, ${total} frames`,
            );
        } else {
            T = new Float64Array(total);
            for (let i = 0; i < total; i++) {
                if (rows[i].k !== i) {
                    flag("the every-frame run of S skips a frame", `${file} row ${i}`);
                    T = null;
                    break;
                }
                T[i] = rows[i].time;
            }
        }
    } else flag("no every-frame run of S for a clip", file);
    timelines.set(tag, T);
    return T;
}

// ---------------------------------------------------------------------------------------------
// One run.
const micro = (t) => Math.round(t * 1e6);

function mostInOneSecond(us) {
    // us: the times of the second starts, in whole microseconds, in row order.
    let half = 0; // a window [t, t + 1 s)
    let closed = 0; // a window [t, t + 1 s]
    let j = 0;
    let jc = 0;
    for (let i = 0; i < us.length; i++) {
        if (j < i) j = i;
        while (j < us.length && us[j] - us[i] < 1_000_000) j++;
        if (j - i > half) half = j - i;
        if (jc < i) jc = i;
        while (jc < us.length && us[jc] - us[i] <= 1_000_000) jc++;
        if (jc - i > closed) closed = jc - i;
    }
    const bins = new Map(); // the whole seconds of the timeline: [n, n + 1)
    let binned = 0;
    for (const u of us) {
        const b = Math.floor(u / 1_000_000);
        const n = (bins.get(b) ?? 0) + 1;
        bins.set(b, n);
        if (n > binned) binned = n;
    }
    return { half, closed, binned };
}

function countRun(run, rows) {
    const { file, tag, sched, arm, seed } = run;
    const N = FRAMES_PER_LOOP[tag];
    const stepMs = STEP_MS[sched];
    const at = (i) => `${file} row ${i} (k ${rows[i].k})`;
    const c = {
        tag,
        sched,
        arm,
        seed,
        rows: rows.length,
        processed: 0,
        track: 0,
        held: 0,
        heldShippedRefused: 0,
        heldLoss: 0,
        heldLossCross: 0,
        ss: 0,
        ssOk: 0,
        ssKept: 0,
        ssCross: 0,
        saved: 0,
        savedNotCross: 0,
        savedFrames: [],
        maxPerSecond: 0,
        // beside, not in recount-a.json
        savedSeconds: [],
        savedAt: [],
        unbroken: [],
        maxClosed: 0,
        maxBinned: 0,
        maxAllLoops: 0,
        maxFloat: 0,
        sets: {
            processed: new Set(),
            track: new Set(),
            heldLoss: new Set(),
            ss: new Set(),
            saved: new Set(),
        },
        // the same counts from the row's own 'held', 'cross', 'loss' and 'state', to compare
        own: { held: 0, heldShippedRefused: 0, heldLoss: 0, heldLossCross: 0, ssCross: 0, saved: 0, savedNotCross: 0 },
    };
    const ssTimesCounted = [];
    const ssTimesAll = [];
    const ssRawCounted = [];
    const loopsSeen = new Set();

    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        loopsSeen.add(r.loop);

        // -- what README-rows.md says of a row -------------------------------------------------
        did("rows against README-rows.md");
        if (r.arm !== arm || r.seed !== seed) flag("arm or seed is not the file's", at(i));
        if (r.clip !== `${tag}.mp4`) flag("clip is not the file's", at(i));
        if (r.proc !== i) flag("proc is not the count of rows before", at(i));
        if (!Number.isInteger(r.loop) || r.loop < 0 || r.loop >= LOOPS) flag("loop outside 0-5", at(i));
        if (!Number.isInteger(r.frame) || r.frame < 0 || r.frame >= N) flag("frame outside the clip", at(i));
        if (r.k !== r.loop * N + r.frame) flag("k is not loop x frames a loop + frame", at(i));
        if (i > 0 && !(r.k > rows[i - 1].k)) flag("k does not rise", at(i));
        if (i > 0 && !(r.time > rows[i - 1].time)) flag("time does not rise", at(i));
        if (Math.abs(r.time * 1e6 - micro(r.time)) > 1e-3) flag("time has more than six decimals", at(i));
        if (!["TRACK", "DETECT", "LOST"].includes(r.state)) flag("unknown state", at(i));
        if (typeof r.step !== "boolean") flag("step is not a boolean", at(i));

        const step = r.step === true;
        if (step ? r.cur === null : r.cur !== null || r.prev !== null) flag("prev/cur do not fit step", at(i));
        if (step !== (r.sh !== null)) flag("sh does not fit step", at(i));
        // 00-fissato.md: "Passo tenuto: un passo che parte con lock.previous !== null."
        const held = step && r.prev !== null;
        // 00-fissato.md: "A cavallo del giro: un passo la cui posa previous o current viene da prima
        // del primo fotogramma del giro in corso." Read from prev and cur; the fields are compared.
        const loopStart = r.loop * N;
        const cross = step && ((r.prev !== null && r.prev < loopStart) || (r.cur !== null && r.cur < loopStart));
        if (r.held !== (step ? held : null)) flag("held is not (prev not null)", at(i));
        if (r.cross !== cross) flag("cross is not (prev or cur before the loop's first frame)", at(i));
        if (step && r.prev !== null && !(r.prev < r.cur)) flag("prev is not before cur", at(i));
        if (step && !(r.cur < r.k)) flag("cur is not before the frame", at(i));

        const shOk = step && r.sh !== null && r.sh.ok === true;
        const ssRan = r.ss !== null;
        const ssOk = ssRan && r.ss.ok === true;
        const ssKept = ssRan && r.ss.kept === true;
        // a pose comes out of the step: the shipped start's, or an accepted second start's
        const poseOut = step && (shOk || ssOk);
        if (step && r.sh !== null && typeof r.sh.ok !== "boolean") flag("sh.ok is not a boolean", at(i));
        if (ssRan && (typeof r.ss.ok !== "boolean" || typeof r.ss.kept !== "boolean")) {
            flag("ss.ok or ss.kept is not a boolean", at(i));
        }
        if ((r.state === "TRACK") !== poseOut) flag("TRACK is not (a start gave a pose)", at(i));
        if ((r.Ht !== null) !== (r.state === "TRACK")) flag("Ht does not fit TRACK", at(i));
        if ((r.loss === null) !== (!step || poseOut)) flag("loss does not fit the starts' outcomes", at(i));
        if ((r.matches === null) !== (r.state === "TRACK")) flag("matches does not fit TRACK", at(i));
        if ((r.H !== null) !== (r.state === "DETECT")) flag("H does not fit DETECT", at(i));
        if ((r.reason !== null) !== (r.state === "LOST")) flag("reason does not fit LOST", at(i));
        if (step && r.sh !== null && (r.sh.ok === true) !== (r.sh.loss === null)) {
            flag("sh.loss does not fit sh.ok", at(i));
        }
        if (ssRan && (r.ss.ok === true) !== (r.ss.loss === null)) flag("ss.loss does not fit ss.ok", at(i));

        // which arm runs the second start, and which pose it keeps (the brief's table; the three
        // arms beside as the task gives them)
        if (ssRan && !held) flag("a second start ran on a step that is not held", at(i));
        const weak = step && (!shOk || r.sh.inliers <= W_INLIERS);
        let ssDue;
        if (arm === "S" || arm === "Sp") ssDue = false;
        else if (arm === "Z" || arm === "Z0") ssDue = held && !shOk;
        else if (arm === "Zx") ssDue = held && !shOk && !cross;
        else if (arm === "W") ssDue = held && weak;
        else if (arm === "Wx") ssDue = held && weak && !cross;
        else if (arm === "B") ssDue = held;
        else {
            ssDue = ssRan;
            flag("an arm this recount does not know", `${file}`);
        }
        if (ssRan !== ssDue) flag("the second start did not run as the arm says", at(i));
        if (ssRan) {
            const keptDue = ssOk && (!shOk || (arm.startsWith("Z") ? true : r.ss.inliers > r.sh.inliers));
            if (ssKept !== keptDue) flag("kept is not as the arm says", at(i));
            if (arm.startsWith("Z") && shOk) flag("arm Z ran a second start on an accepted step", at(i));
        }
        const wiDue = (arm === "S" || arm === "Sp") && held && weak;
        if ((r.wi !== null) !== wiDue) flag("wi is not on S's held steps refused or with 13 inliers or fewer", at(i));
        if (step) {
            const kept = ssKept ? r.ss : r.sh;
            if (
                r.stepInliers !== kept.inliers ||
                r.observed !== kept.observed ||
                r.attempted !== kept.attempted ||
                r.rms !== kept.rms
            ) {
                flag("the step's counts are not the kept start's", at(i));
            }
        }
        const second = ssRan || r.wi !== null;
        const secondOk = ssOk || (r.wi !== null && r.wi.ok === true);
        if ((r.H1 !== null) !== (second && shOk)) flag("H1 does not fit", at(i));
        if ((r.H2 !== null) !== secondOk) flag("H2 does not fit", at(i));
        if ((r.pred !== null) !== (held && weak) || (r.last !== null) !== (held && weak)) {
            flag("pred/last are not on held steps refused or with 13 inliers or fewer", at(i));
        }
        let chargedDue;
        if (sched === "every" || arm === "Z0") chargedDue = 0;
        else if (arm === "Sp") chargedDue = held && cross && !shOk ? 1 : 0;
        else chargedDue = ssRan ? 1 : 0;
        if (r.charged !== chargedDue) flag("charged is not as README-rows.md says", at(i));

        // -- the counts, on the counted loops --------------------------------------------------
        if (ssRan) ssTimesAll.push(micro(r.time));
        if (!counted(r)) continue;
        // "Fotogramma elaborato: ogni fotogramma dato al tracker, comunque finisca."
        c.processed++;
        c.sets.processed.add(r.frame);
        if (r.state === "TRACK") {
            c.track++;
            c.sets.track.add(r.frame);
        }
        if (held) {
            c.held++;
            if (!shOk) c.heldShippedRefused++;
            if (!poseOut) {
                // "Perdita tenuta: un passo tenuto da cui non esce nessuna posa (in S, lo spedito
                // rifiutato; negli altri bracci, rifiutate tutte le partenze eseguite)."
                c.heldLoss++;
                c.sets.heldLoss.add(r.frame);
                if (cross) c.heldLossCross++;
            }
        }
        if (ssRan) {
            c.ss++;
            c.sets.ss.add(r.frame);
            ssTimesCounted.push(micro(r.time));
            ssRawCounted.push(r.time);
            if (ssOk) c.ssOk++; // "Seconda partenza accettata: trackFrame dà ok."
            if (ssKept) c.ssKept++; // "Tenuta: è la posa che il braccio usa."
            if (cross) c.ssCross++;
        }
        if (held && !shOk && ssOk) {
            // "Aggancio salvato: un passo tenuto in cui lo spedito è rifiutato e la seconda
            // partenza è accettata."
            c.saved++;
            c.sets.saved.add(r.frame);
            if (!cross) c.savedNotCross++;
            if (!ssKept) flag("a saved lock whose second start is not kept", at(i));
            if (r.state !== "TRACK") flag("a saved lock that is not TRACK", at(i));
            // "Quanto dura: i fotogrammi elaborati di seguito in TRACK da quello (compreso) fino al
            // primo non TRACK o alla fine del giro 5": the rows after it are read to the end of the
            // file, which is the end of loop 5.
            let j = i;
            while (j + 1 < rows.length && rows[j + 1].state === "TRACK") j++;
            const before = c.savedAt.at(-1);
            if (!before || r.k > before.toK) c.unbroken.push(j - i + 1);
            c.savedFrames.push(j - i + 1);
            c.savedSeconds.push(rows[j].time - r.time);
            c.savedAt.push({
                k: r.k,
                loop: r.loop,
                frame: r.frame,
                cross,
                toK: rows[j].k,
                toEnd: j === rows.length - 1,
                inside: Boolean(before && r.k <= before.toK),
            });
        }
        // the other path: the row's own fields
        if (r.held === true) {
            c.own.held++;
            if (r.sh.ok === false) c.own.heldShippedRefused++;
            if (r.loss !== null) {
                c.own.heldLoss++;
                if (r.cross === true) c.own.heldLossCross++;
            }
            if (r.sh.ok === false && r.ss !== null && r.ss.ok === true) {
                c.own.saved++;
                if (r.cross !== true) c.own.savedNotCross++;
            }
        }
        if (r.ss !== null && r.cross === true) c.own.ssCross++;
    }

    for (let l = 0; l < LOOPS; l++) {
        if (!loopsSeen.has(l)) flag("a run with no row in a loop", `${file} loop ${l}`);
    }

    const m = mostInOneSecond(ssTimesCounted);
    c.maxPerSecond = m.half;
    c.maxClosed = m.closed;
    c.maxBinned = m.binned;
    c.maxAllLoops = mostInOneSecond(ssTimesAll).half;
    // the same window on the times as floating-point numbers, to see whether the microseconds matter
    {
        let best = 0;
        let j = 0;
        for (let i = 0; i < ssRawCounted.length; i++) {
            if (j < i) j = i;
            while (j < ssRawCounted.length && ssRawCounted[j] - ssRawCounted[i] < 1) j++;
            if (j - i > best) best = j - i;
        }
        c.maxFloat = best;
    }
    c.ownDiffers = Object.keys(c.own).filter((k) => c.own[k] !== c[k]);

    // -- the schedule: is the time of a second start really charged? ---------------------------
    // README-rows.md: "the next frame processed is the first whose time is at or after this
    // frame's time plus the time it cost". The time it cost, as I read the schedule: acquisition,
    // a step if one ran, one more step for each one charged, a detection if one ran (no TRACK).
    const T = timelineOf(tag);
    if (T) {
        if (rows.length && rows[0].k !== 0) flag("a run does not start at frame 0", file);
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            did("frame times against the every-frame run");
            if (r.time !== T[r.k]) flag("a frame's time differs from the every-frame run's", at(i));
            const next = i + 1 < rows.length ? rows[i + 1].k : T.length;
            if (sched === "every") {
                did("next frame against the schedule");
                if (next !== r.k + 1) flag("the every-frame schedule skips a frame", at(i));
                continue;
            }
            const costMs =
                ACQUIRE_MS + (r.step ? stepMs : 0) + r.charged * stepMs + (r.state !== "TRACK" ? DETECT_MS : 0);
            const due = r.time + costMs / 1000;
            const first = (limit) => {
                let k = r.k + 1;
                while (k < T.length && T[k] < limit) k++;
                return k;
            };
            did("next frame against the schedule");
            const want = first(due);
            if (next === want) continue;
            // the saved times are rounded to the microsecond: a frame within one of the limit may
            // fall either way
            if (next === first(due - 1.5e-6) || next === first(due + 1.5e-6)) {
                flag("schedule: the next frame is within a microsecond of the limit (no contradiction)", at(i));
                continue;
            }
            // would it fit without the charge? then the charge is recorded and not applied
            if (r.charged) {
                const without = first(r.time + (costMs - r.charged * stepMs) / 1000);
                if (next === without) {
                    flag("schedule: a charged step's next frame is the one with no charge", at(i));
                    continue;
                }
            }
            flag(
                "schedule: the next frame is not the first at or after the time this one cost",
                `${at(i)}: next ${next}, due ${want}`,
            );
        }
    }
    return c;
}

// ---------------------------------------------------------------------------------------------
// Exact fractions [numerator, denominator > 0] as BigInt, so that no comparison with 1.0, -0.5 or
// 10 rests on a rounded float. "Nessun arrotondamento prima del confronto."
const cmp = (a, b) => {
    const l = a[0] * b[1];
    const r = b[0] * a[1];
    return l < r ? -1 : l > r ? 1 : 0;
};
const num = (a) => Number(a[0]) / Number(a[1]);
// "Mediana di 8: la media dei due valori centrali."
function median(list) {
    const s = [...list].sort(cmp);
    if (s.length % 2 === 1) return s[(s.length - 1) / 2];
    const a = s[s.length / 2 - 1];
    const b = s[s.length / 2];
    return [a[0] * b[1] + b[0] * a[1], 2n * a[1] * b[1]];
}
const medOf = (list) => {
    if (list.length === 0) return null;
    const s = [...list].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// ---------------------------------------------------------------------------------------------
const started = new Date();
const runs = [];
const byKey = new Map();
const key = (tag, sched, arm, seed) => `${tag}|${sched}|${arm}|${seed}`;
let n = 0;
for (const run of runFiles) {
    if (!(run.tag in FRAMES_PER_LOOP)) {
        flag("a clip README-rows.md does not list", run.file);
        continue;
    }
    const rows = readRows(run.file);
    const c = countRun(run, rows);
    runs.push(c);
    byKey.set(key(run.tag, run.sched, run.arm, run.seed), c);
    if (++n % 100 === 0) process.stderr.write(`  ${n} of ${runFiles.length} runs read\n`);
}

// ---------------------------------------------------------------------------------------------
// The row checks, tried: "no finding" is worth something only if a wrong row gives one. Each trial
// reads a run again, alters the rows IN MEMORY (no file is changed), runs the same countRun, and
// asks for the finding that should follow. The first trial alters nothing and must find nothing.
const trials = [];
function trial(label, from, alter, expected) {
    const file = `${from.tag}.${from.sched}.${from.arm}.s${from.seed}.frames.jsonl`;
    if (!fs.existsSync(path.join(RUNS, file))) {
        trials.push({ label, ok: false, got: [`no file ${file}`], expected });
        return;
    }
    const rows = readRows(file);
    const keepFindings = findings;
    const keepChecks = checksDone;
    findings = new Map();
    checksDone = new Map();
    let got;
    try {
        const as = alter(rows) ?? from;
        countRun({ ...from, ...as, file: `[altered copy of ${file}]` }, rows);
        got = [...findings.keys()];
    } catch (e) {
        got = [`threw: ${e.message}`];
    }
    findings = keepFindings;
    checksDone = keepChecks;
    const ok = expected === null ? got.length === 0 : got.some((k) => k.startsWith(expected));
    trials.push({ label, ok, got, expected });
}
{
    const W = { tag: "pinball-bench", sched: "D15", arm: "W", seed: 1 };
    const Z = { tag: "pinball-bench", sched: "D15", arm: "Z", seed: 1 };
    const Z0 = { tag: "pinball-bench", sched: "D15", arm: "Z0", seed: 1 };
    const S = { tag: "pinball-bench", sched: "D15", arm: "S", seed: 1 };
    const firstAt = (rows, test) => {
        const i = rows.findIndex(test);
        if (i < 0) throw new Error("no row to alter");
        return i;
    };
    const mid = (r) => r.loop === 2;
    trial("nothing altered", W, () => undefined, null);
    trial(
        "a second start's charge set to 0",
        W,
        (rows) => {
            rows[firstAt(rows, (r) => mid(r) && r.ss !== null)].charged = 0;
        },
        "charged is not",
    );
    trial(
        "Z0's rows (no time charged) given as arm Z with the charge written in",
        Z0,
        (rows) => {
            for (const r of rows) {
                r.arm = "Z";
                r.charged = r.ss !== null ? 1 : 0;
            }
            return { arm: "Z" };
        },
        "schedule: a charged step's next frame is the one with no charge",
    );
    trial(
        "'cross' turned on a held step",
        W,
        (rows) => {
            const r = rows[firstAt(rows, (x) => mid(x) && x.held === true)];
            r.cross = !r.cross;
        },
        "cross is not",
    );
    trial(
        "'held' turned on a held step",
        W,
        (rows) => {
            rows[firstAt(rows, (x) => mid(x) && x.held === true)].held = false;
        },
        "held is not",
    );
    trial(
        "a TRACK row called LOST",
        W,
        (rows) => {
            rows[firstAt(rows, (x) => mid(x) && x.state === "TRACK")].state = "LOST";
        },
        "TRACK is not",
    );
    trial(
        "a second start taken away from a row where W runs it",
        W,
        (rows) => {
            rows[firstAt(rows, (x) => mid(x) && x.ss !== null)].ss = null;
        },
        "the second start did not run as the arm says",
    );
    trial(
        "'kept' turned on a second start",
        W,
        (rows) => {
            const r = rows[firstAt(rows, (x) => mid(x) && x.ss !== null)];
            r.ss.kept = !r.ss.kept;
        },
        "kept is not as the arm says",
    );
    trial(
        "a TRACK row taken out of the file",
        W,
        (rows) => {
            rows.splice(firstAt(rows, (x) => mid(x) && x.state === "TRACK" && x.frame > 100), 1);
        },
        "proc is not",
    );
    trial(
        "a TRACK row taken out and 'proc' made good after it",
        W,
        (rows) => {
            const i = firstAt(rows, (x) => mid(x) && x.state === "TRACK" && x.frame > 100);
            rows.splice(i, 1);
            for (let j = i; j < rows.length; j++) rows[j].proc = j;
        },
        "schedule: the next frame is not the first",
    );
    trial(
        "a frame's time moved by a microsecond",
        W,
        (rows) => {
            rows[firstAt(rows, mid)].time += 1e-6;
        },
        "a frame's time differs",
    );
    trial(
        "a row's loop changed",
        W,
        (rows) => {
            rows[firstAt(rows, mid)].loop = 3;
        },
        "k is not",
    );
    trial(
        "Z's rows given as arm Zx",
        Z,
        (rows) => {
            for (const r of rows) r.arm = "Zx";
            return { arm: "Zx" };
        },
        "the second start did not run as the arm says",
    );
    trial(
        "S's rows given as arm Sp",
        S,
        (rows) => {
            for (const r of rows) r.arm = "Sp";
            return { arm: "Sp" };
        },
        "charged is not",
    );
    trial(
        "a second start put on a lock's first step",
        W,
        (rows) => {
            const donor = rows[firstAt(rows, (x) => x.ss !== null)].ss;
            rows[firstAt(rows, (x) => mid(x) && x.held === false)].ss = { ...donor };
        },
        "a second start ran on a step that is not held",
    );
}
const trialsFailed = trials.filter((t) => !t.ok);

// The runs the rule needs.
const missing = [];
for (const tag of EIGHT)
    for (const sched of RULE_SCHEDS)
        for (const arm of ["S", ...RULE_ARMS])
            for (const seed of SEEDS8) {
                if (!byKey.has(key(tag, sched, arm, seed))) missing.push(key(tag, sched, arm, seed));
            }
for (const tag of QUIET)
    for (const sched of RULE_SCHEDS)
        for (const arm of ["S", ...RULE_ARMS]) {
            if (!byKey.has(key(tag, sched, arm, 1))) missing.push(key(tag, sched, arm, 1));
        }

// ---------------------------------------------------------------------------------------------
// Part 1, the gain. "Per video, ritmo e seme: quota TRACK del braccio - quota di S, in punti
// percentuali. Poi la mediana degli 8 semi. Vale se la mediana è >= 1,0 su almeno 2 dei 6 video e
// non è < -0,5 su nessuno degli 8 video con otto semi (i sei, exit ed exit-board). Nessun
// arrotondamento prima del confronto. Accanto: il seme peggiore."
// "Quota TRACK: fotogrammi elaborati con stato TRACK ÷ fotogrammi elaborati, sui giri contati, tutti."
function shareDiff(a, s) {
    // 100 x (a.track / a.processed - s.track / s.processed), exactly
    return [
        100n * (BigInt(a.track) * BigInt(s.processed) - BigInt(s.track) * BigInt(a.processed)),
        BigInt(a.processed) * BigInt(s.processed),
    ];
}
function gainOf(arm, sched, against) {
    const med = {};
    const detail = {};
    const up = [];
    const down = [];
    const upFloat = [];
    const downFloat = [];
    let complete = true;
    for (const tag of EIGHT) {
        const diffs = [];
        for (const seed of SEEDS8) {
            const a = byKey.get(key(tag, sched, arm, seed));
            const s = byKey.get(key(tag, sched, against, seed));
            if (!a || !s || a.processed === 0 || s.processed === 0) continue;
            diffs.push({ seed, d: shareDiff(a, s) });
        }
        if (diffs.length !== SEEDS8.length) {
            complete = false;
            med[tag] = null;
            detail[tag] = { diffs, median: null, worst: null, isUp: false, isDown: false };
            continue;
        }
        const m = median(diffs.map((x) => x.d));
        med[tag] = num(m);
        let worst = diffs[0];
        for (const x of diffs) if (cmp(x.d, worst.d) < 0) worst = x;
        const isUp = cmp(m, [1n, 1n]) >= 0;
        const isDown = cmp(m, [-1n, 2n]) < 0;
        if (SIX.includes(tag) && isUp) up.push(tag);
        if (isDown) down.push(tag);
        // the same with plain floats, only to say whether exactness changes a verdict
        const mf = medOf(diffs.map((x) => num(x.d)));
        if (SIX.includes(tag) && mf >= 1.0) upFloat.push(tag);
        if (mf < -0.5) downFloat.push(tag);
        detail[tag] = { diffs, median: m, worst, isUp, isDown };
    }
    return {
        json: { median: med, up, down, holds: complete && up.length >= 2 && down.length === 0 },
        detail,
        complete,
        floatSame: up.join() === upFloat.join() && down.join() === downFloat.join(),
    };
}
const gain = {};
const gainDetail = {};
for (const arm of RULE_ARMS) {
    gain[arm] = {};
    gainDetail[arm] = {};
    for (const sched of RULE_SCHEDS) {
        const g = gainOf(arm, sched, "S");
        gain[arm][sched] = g.json;
        gainDetail[arm][sched] = g;
    }
}

// Part 3, the cost. "Per video, ritmo e seme: seconde partenze eseguite ÷ fotogrammi elaborati x
// 100, sui giri contati. Vale se è <= 10 su ognuno dei 6 video con ogni seme (il seme peggiore).
// Accanto: la mediana dei semi." "On the exit clips the cost is reported and decides nothing."
const cost = {};
const costDetail = {};
for (const arm of RULE_ARMS) {
    cost[arm] = {};
    costDetail[arm] = {};
    for (const sched of RULE_SCHEDS) {
        const worst = {};
        const med = {};
        const detail = {};
        const over = [];
        const overFloat = [];
        let complete = true;
        for (const tag of EIGHT) {
            const per = [];
            for (const seed of SEEDS8) {
                const a = byKey.get(key(tag, sched, arm, seed));
                if (!a || a.processed === 0) continue;
                per.push({
                    seed,
                    c: [100n * BigInt(a.ss), BigInt(a.processed)],
                    notCross: [100n * BigInt(a.ss - a.ssCross), BigInt(a.processed)],
                });
            }
            if (per.length !== SEEDS8.length) {
                complete = false;
                worst[tag] = null;
                med[tag] = null;
                detail[tag] = { per, worst: null, isOver: false, overSeeds: [], worstNotCross: null, overNotCross: false };
                continue;
            }
            let w = per[0];
            for (const x of per) if (cmp(x.c, w.c) > 0) w = x;
            let wn = per[0];
            for (const x of per) if (cmp(x.notCross, wn.notCross) > 0) wn = x;
            worst[tag] = num(w.c);
            med[tag] = num(median(per.map((x) => x.c)));
            const isOver = cmp(w.c, [10n, 1n]) > 0;
            if (SIX.includes(tag) && isOver) over.push(tag);
            if (SIX.includes(tag) && Math.max(...per.map((x) => num(x.c))) > 10) overFloat.push(tag);
            detail[tag] = {
                per,
                worst: w,
                isOver,
                overSeeds: per.filter((x) => cmp(x.c, [10n, 1n]) > 0).map((x) => x.seed),
                worstNotCross: wn,
                overNotCross: cmp(wn.notCross, [10n, 1n]) > 0,
            };
        }
        cost[arm][sched] = { worst, median: med, over, holds: complete && over.length === 0 };
        costDetail[arm][sched] = { detail, complete, floatSame: over.join() === overFloat.join() };
    }
}

// ---------------------------------------------------------------------------------------------
// The choices 00-fissato.md and README-rows.md leave, each with what the other reading gives.
const name = (r) => `${r.tag} ${r.sched} ${r.arm} s${r.seed}`;
const differing = (field) => runs.filter((r) => r[field] !== r.maxPerSecond);
const closedDiff = differing("maxClosed");
const binnedDiff = differing("maxBinned");
const allLoopsDiff = differing("maxAllLoops");
const floatDiff = differing("maxFloat");
const say = (list, field) => {
    if (list.length === 0) return "the same figure in every run";
    const head = `another figure in ${list.length} of ${runs.length} runs`;
    if (list.length > 6) return head;
    return `${head} (${list.map((r) => `${name(r)}: ${r[field]} for ${r.maxPerSecond}`).join("; ")})`;
};
let savedTotal = 0;
let savedInside = 0;
let savedToEnd = 0;
let unbrokenTotal = 0;
for (const r of runs) {
    savedTotal += r.saved;
    unbrokenTotal += r.unbroken.length;
    for (const a of r.savedAt) {
        if (a.toEnd) savedToEnd++;
        if (a.inside) savedInside++;
    }
}
const ownDiffer = runs.filter((r) => r.ownDiffers.length > 0);
const floatVerdictsSame = RULE_ARMS.every((arm) =>
    RULE_SCHEDS.every((sched) => gainDetail[arm][sched].floatSame && costDetail[arm][sched].floatSame),
);
const choices = [
    `The most second starts in one second. Taken: a sliding window that holds its start and not its end, [t, t + 1 s), over the 'time' of the second starts run on loops 1 to 4, with the times in whole microseconds, as they are saved. Alternatives: a window that holds both ends, [t, t + 1 s], gives ${say(closedDiff, "maxClosed")}. The same window with the times subtracted as floating-point numbers gives ${say(floatDiff, "maxFloat")}. The whole seconds of the timeline, [n, n + 1), give ${say(binnedDiff, "maxBinned")}. Counting the second starts of all six loops gives ${say(allLoopsDiff, "maxAllLoops")}. Every run where a reading differs is listed in recount-a.txt, section 3.`,
    `How long a saved lock lasts. Taken: every saved lock gets its own length, from its own frame to the last TRACK row in a row after it. So when a saved lock falls inside the TRACK run that an earlier saved lock of the same run is still counting, the two lengths overlap: this is so for ${savedInside} of ${savedTotal} saved locks, over all runs. Alternative: one length for each unbroken TRACK run, from its first saved lock (${unbrokenTotal} runs in place of ${savedTotal} lengths); recount-a.txt, section 7, gives both.`,
    `The gain of Zx and Wx. Taken: against S on the same seed, exactly as for Z and W, as the task says. Alternative: against Sp, which is S charged the same time at the loop; recount-a.txt gives those medians beside, and they decide nothing.`,
    `Not a choice the texts leave, said so that a difference can be traced: a held step, a step across the loop and a held loss are read here from 'prev', 'cur' and the two starts' outcomes ('sh.ok', 'ss.ok'), not from the fields 'held', 'cross', 'loss' and 'state'. Counting from those fields instead gives ${ownDiffer.length === 0 ? "the same counts in every run" : `other counts in ${ownDiffer.length} runs`}.`,
    `Not a choice the texts leave: a second start is a row whose 'ss' is not null. 'wi' in arms S and Sp is not one (README-rows.md: "never applied"), so S and Sp run no second start and save no lock; Sp's charged step is not one either.`,
    `Not a choice the texts leave: the length of a saved lock on loop 4 goes on into loop 5 ("o alla fine del giro 5"); the saved locks counted are those whose own frame is on loops 1 to 4. ${savedToEnd} of ${savedTotal} saved locks reach the end of loop 5.`,
    `Not a choice the texts leave: gain and cost are compared as exact fractions of the counts, with no rounding. The median of 8 is the mean of the 4th and 5th values in order; the worst seed of the cost is the largest of the 8; ">= 1.0", "< -0.5" and "<= 10" are taken as written. The numbers in recount-a.json are those fractions as doubles. Compared as doubles instead, the verdicts are ${floatVerdictsSame ? "the same" : "NOT the same"}.`,
];

// ---------------------------------------------------------------------------------------------
// recount-a.json
const json = {
    runs: runs.map((r) => ({
        tag: r.tag,
        sched: r.sched,
        arm: r.arm,
        seed: r.seed,
        processed: r.processed,
        track: r.track,
        held: r.held,
        heldShippedRefused: r.heldShippedRefused,
        heldLoss: r.heldLoss,
        heldLossCross: r.heldLossCross,
        ss: r.ss,
        ssOk: r.ssOk,
        ssKept: r.ssKept,
        ssCross: r.ssCross,
        saved: r.saved,
        savedNotCross: r.savedNotCross,
        savedFrames: r.savedFrames,
        maxPerSecond: r.maxPerSecond,
    })),
    gain,
    cost,
    choices,
};
fs.writeFileSync(OUT_JSON, JSON.stringify(json, null, 1) + "\n");

// ---------------------------------------------------------------------------------------------
// recount-a.txt
const out = [];
const P = (s = "") => out.push(s);
const pad = (s, w) => String(s).padEnd(w);
const lpad = (s, w) => String(s).padStart(w);
const f = (x, d = 3) => (x === null || x === undefined ? "-" : x.toFixed(d));
const sgn = (x, d = 3) => (x === null || x === undefined ? "-" : (x >= 0 ? "+" : "") + x.toFixed(d));
const sha = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const sum = (list) => list.reduce((a, b) => a + b, 0);
const span = (list, d = 1) =>
    list.length ? `${Math.min(...list)}/${f(medOf(list), d)}/${Math.max(...list)}` : "-";
const yes = (b) => (b ? "holds" : "does NOT hold");

P("RECOUNT A: the lock, the gain and the cost");
P("==========================================");
P(`written by check/recount-a.mjs on ${started.toISOString()}, Node ${process.version}`);
P("An independent count from the saved rows. It applies 00-fissato.md, section 2, and reads the");
P("fields as README-rows.md gives them. No tracker ran and no video was decoded. This script opens the");
P("two texts, the frames files of out/runs and, of each summary.json, the one field 'fixedSha256'.");
P("");
{
    const fixed = sha(path.join(BASE, "00-fissato.md"));
    const summaries = fs.readdirSync(RUNS).filter((x) => x.endsWith(".summary.json"));
    let same = 0;
    for (const s of summaries) {
        if (JSON.parse(fs.readFileSync(path.join(RUNS, s), "utf8")).fixedSha256 === fixed) same++;
    }
    P(`00-fissato.md   sha256 ${fixed}`);
    P(`                the summaries of out/runs record this hash in ${same} of ${summaries.length}`);
    P(`README-rows.md  sha256 ${sha(path.join(BASE, "README-rows.md"))}`);
}
P("");
P("THE TWO PARTS, FOR EACH ARM AND SCHEDULE");
P("----------------------------------------");
P(`  ${pad("arm", 5)}${pad("sched", 7)}${pad("part 1, gain", 16)}${pad(">= 1.0 on (of the 6)", 62)}${pad("< -0.5 on (of the 8)", 24)}${pad("part 3, cost", 16)}over 10 on (of the 6)`);
for (const arm of RULE_ARMS)
    for (const sched of RULE_SCHEDS) {
        const g = gain[arm][sched];
        const c = cost[arm][sched];
        P(
            `  ${pad(arm, 5)}${pad(sched, 7)}${pad(yes(g.holds), 16)}${pad(`${g.up.length}: ${g.up.join(", ") || "none"}`, 62)}${pad(`${g.down.length}: ${g.down.join(", ") || "none"}`, 24)}${pad(yes(c.holds), 16)}${c.over.length}: ${c.over.join(", ") || "none"}`,
        );
    }
P("");
for (const arm of RULE_ARMS) {
    const both = (part) => {
        const each = RULE_SCHEDS.map((s) => `${s} ${part[arm][s].holds ? "yes" : "no"}`).join(", ");
        return `${RULE_SCHEDS.every((s) => part[arm][s].holds) ? "met on both" : "NOT met on both"} (${each})`;
    };
    P(
        `  ${pad(arm, 3)} part 1 ${both(gain)}; part 3 ${both(cost)}.${arm.endsWith("x") ? "  An arm beside: it decides nothing." : ""}`,
    );
}
P("  Part 2 (safety) is not in this recount, so nothing here says whether an arm meets all three.");
P("");
P("1. THE FILES");
P("------------");
P(`frames files in out/runs: ${all.length}`);
P(`  counted here (no '@' in the tag): ${runFiles.length}`);
P(`  left out (a tag with '@', a sensitivity beside): ${beside.length}`);
P(`  with a name this recount cannot read: ${unparsed.length}${unparsed.length ? ": " + unparsed.join(", ") : ""}`);
{
    const table = new Map();
    for (const r of runs) {
        const k = `${r.sched} ${r.arm}`;
        const t = table.get(k) ?? { runs: 0, clips: new Set() };
        t.runs++;
        t.clips.add(r.tag);
        table.set(k, t);
    }
    P("  runs for each schedule and arm:");
    for (const sched of SCHED_ORDER)
        for (const arm of ARM_ORDER) {
            const t = table.get(`${sched} ${arm}`);
            if (t) P(`    ${pad(sched, 6)}${pad(arm, 4)}${lpad(t.runs, 4)} runs on ${t.clips.size} clips`);
        }
}
P(
    `runs the rule needs (S, Z, W, Zx, Wx on D15 and D25: 8 seeds on the eight clips, seed 1 on the four quiet): ${
        missing.length === 0 ? "all present" : "MISSING " + missing.join(", ")
    }`,
);
P("");
P("2. THE ROWS AGAINST README-rows.md");
P("----------------------------------");
P("Every row of every counted file was checked against what README-rows.md says of its fields, and");
P("against the arms as the brief's table and the task give them (when the second start runs, which");
P("pose is kept, what is charged). 'held' and 'cross' were derived again from 'prev' and 'cur'. The");
P("schedule was derived again: the next row must be the first frame at or after this frame's time plus");
P("acquisition 20.4 ms, a step (15 or 25 ms) if one ran, one more step for each one charged, and a");
P("detection 83.2 ms if the frame is not TRACK; the frames' times are those of the every-frame run of S");
P("at seed 1. So a charge that is recorded and not applied to the schedule would show here.");
for (const [k, v] of checksDone) P(`  checked: ${pad(k, 42)} ${v} rows`);
if (findings.size === 0) P("  findings: none. No row contradicts README-rows.md, and no file is missing.");
else {
    P("  findings:");
    for (const [k, v] of findings) {
        P(`    ${v.count} x ${k}`);
        for (const e of v.examples) P(`        e.g. ${e}`);
    }
}
P(
    `  counts from the row's own 'held', 'cross', 'loss' against those from 'prev', 'cur', 'sh', 'ss': ${
        ownDiffer.length === 0 ? "the same in every run" : "DIFFERENT in " + ownDiffer.map(name).join(", ")
    }`,
);
P("");
P("  The checks themselves were tried, so that 'none' means something: a run's rows were read again,");
P("  altered in memory (no file is changed) and checked the same way. Each altered copy must give its");
P(`  finding, and the unaltered one none: ${trials.length - trialsFailed.length} of ${trials.length} as expected.`);
for (const t of trials) {
    P(
        `    ${t.expected === null ? (t.ok ? "clean   " : "NOT CLEAN ") : t.ok ? "caught  " : "MISSED  "}${pad(t.label, 70)}${t.expected === null ? (t.ok ? "no finding, as it must be" : "findings: " + t.got.join("; ")) : t.ok ? `"${t.got.find((k) => k.startsWith(t.expected))}"` : `wanted "${t.expected}...", got: ${t.got.join("; ") || "nothing"}`}`,
    );
}
P("");
P("3. CHOICES");
P("----------");
choices.forEach((c, i) => P(`${i + 1}. ${c}`));
if (closedDiff.length || binnedDiff.length || allLoopsDiff.length || floatDiff.length) {
    P("");
    P("  Every run where another reading of 'one second' gives another figure:");
    P(`    ${pad("run", 36)}${lpad("taken", 7)}${lpad("both ends", 11)}${lpad("floats", 8)}${lpad("whole s", 9)}${lpad("six loops", 11)}`);
    const seen = new Set([...closedDiff, ...binnedDiff, ...allLoopsDiff, ...floatDiff]);
    for (const r of runs) {
        if (!seen.has(r)) continue;
        P(
            `    ${pad(name(r), 36)}${lpad(r.maxPerSecond, 7)}${lpad(r.maxClosed, 11)}${lpad(r.maxFloat, 8)}${lpad(r.maxBinned, 9)}${lpad(r.maxAllLoops, 11)}`,
        );
    }
}
P("");

P("4. THE RULE, PART 1: GAIN");
P("-------------------------");
P("TRACK share = TRACK frames ÷ processed frames, loops 1 to 4. For each clip, schedule and seed: the");
P("arm's share minus S's on the same seed, in percentage points; then the median of the 8 seeds (the");
P("mean of the two central values). Holds if the median is >= 1.0 on at least 2 of the 6 clips and is");
P("not < -0.5 on any of the 8 clips. Compared as exact fractions, nothing rounded. 'worst' is the worst");
P("seed, beside.");
for (const arm of RULE_ARMS)
    for (const sched of RULE_SCHEDS) {
        const g = gain[arm][sched];
        const d = gainDetail[arm][sched].detail;
        P("");
        P(
            `arm ${arm}, ${sched}: ${g.holds ? "HOLDS" : "DOES NOT HOLD"}   (>= 1.0 on ${g.up.length} of the 6: ${g.up.join(", ") || "none"}; < -0.5 on ${g.down.length} of the 8: ${g.down.join(", ") || "none"})`,
        );
        P(
            `  ${pad("clip", 21)}${SEEDS8.map((s) => lpad("s" + s, 9)).join("")}${lpad("median", 11)}${lpad("worst", 12)}  note`,
        );
        for (const tag of EIGHT) {
            const x = d[tag];
            const cells = SEEDS8.map((s) => {
                const e = x.diffs.find((q) => q.seed === s);
                return lpad(e ? sgn(num(e.d)) : "-", 9);
            }).join("");
            const note = [];
            if (x.isUp && SIX.includes(tag)) note.push(">= 1.0");
            if (x.isUp && !SIX.includes(tag)) note.push("(>= 1.0, but not one of the 6)");
            if (x.isDown) note.push("< -0.5");
            P(
                `  ${pad(tag, 21)}${cells}${lpad(sgn(g.median[tag], 5), 11)}${lpad(x.worst ? sgn(num(x.worst.d)) + " s" + x.worst.seed : "-", 12)}  ${note.join(" ")}`,
            );
        }
    }
P("");
P("  The medians nearest to a limit (so that it can be seen how much a verdict hangs on):");
{
    const near = [];
    for (const arm of RULE_ARMS)
        for (const sched of RULE_SCHEDS)
            for (const tag of EIGHT) {
                const m = gain[arm][sched].median[tag];
                if (m === null) continue;
                if (SIX.includes(tag)) near.push([Math.abs(m - 1), `${pad(arm, 3)}${pad(sched, 4)}${pad(tag, 21)}median ${sgn(m, 5)} against 1.0`]);
                near.push([Math.abs(m + 0.5), `${pad(arm, 3)}${pad(sched, 4)}${pad(tag, 21)}median ${sgn(m, 5)} against -0.5`]);
            }
    near.sort((a, b) => a[0] - b[0]);
    for (const x of near.slice(0, 8)) P(`    ${x[1]}   (${f(x[0], 5)} away)`);
}
P("");
P("  Beside, the TRACK shares themselves (%), median of the 8 seeds [smallest, largest]:");
for (const sched of RULE_SCHEDS) {
    P(`  ${sched}`);
    P(`    ${pad("clip", 21)}${["S", "Sp", ...RULE_ARMS].map((a) => lpad(a, 24)).join("")}`);
    for (const tag of EIGHT) {
        const cells = ["S", "Sp", ...RULE_ARMS].map((arm) => {
            const v = SEEDS8.map((s) => byKey.get(key(tag, sched, arm, s)))
                .filter(Boolean)
                .map((r) => (100 * r.track) / r.processed);
            if (v.length !== 8) return lpad("-", 24);
            return lpad(`${f(medOf(v), 2)} [${f(Math.min(...v), 2)}, ${f(Math.max(...v), 2)}]`, 24);
        });
        P(`    ${pad(tag, 21)}${cells.join("")}`);
    }
}
P("");
P("  Beside, the four quiet clips, seed 1 only (they are not in part 1): the arm's share minus S's, points:");
P(`    ${pad("clip", 21)}${pad("sched", 6)}${lpad("S %", 9)}${[...RULE_ARMS, "Sp"].map((a) => lpad(a, 9)).join("")}`);
for (const tag of QUIET)
    for (const sched of RULE_SCHEDS) {
        const s = byKey.get(key(tag, sched, "S", 1));
        if (!s) continue;
        const cells = [...RULE_ARMS, "Sp"].map((arm) => {
            const a = byKey.get(key(tag, sched, arm, 1));
            return lpad(a ? sgn(num(shareDiff(a, s))) : "-", 9);
        });
        P(`    ${pad(tag, 21)}${pad(sched, 6)}${lpad(f((100 * s.track) / s.processed, 3), 9)}${cells.join("")}`);
    }
P("");
P("  Beside, deciding nothing: the same medians taken against Sp in place of S (Sp is S charged one more");
P("  step on a held step across the loop that it refuses), points:");
P(`    ${pad("clip", 21)}${RULE_SCHEDS.flatMap((sc) => RULE_ARMS.map((a) => lpad(`${a} ${sc}`, 10))).join("")}`);
for (const tag of EIGHT) {
    const cells = [];
    for (const sched of RULE_SCHEDS)
        for (const arm of RULE_ARMS) cells.push(lpad(sgn(gainOf(arm, sched, "Sp").json.median[tag], 3), 10));
    P(`    ${pad(tag, 21)}${cells.join("")}`);
}
P("");

P("5. THE RULE, PART 3: COST");
P("-------------------------");
P("Second starts run ÷ processed frames x 100, loops 1 to 4, for each clip, schedule and seed. Holds if");
P("it is <= 10 on each of the 6 clips with every seed (the worst seed). The exit clips are reported and");
P("decide nothing. Compared as exact fractions. 'median' is the seeds' median, beside; 'no-cross' is the");
P("worst seed counting only the second starts not across the loop, beside.");
for (const arm of RULE_ARMS)
    for (const sched of RULE_SCHEDS) {
        const c = cost[arm][sched];
        const d = costDetail[arm][sched].detail;
        P("");
        P(
            `arm ${arm}, ${sched}: ${c.holds ? "HOLDS" : "DOES NOT HOLD"}   (over 10 on ${c.over.length} of the 6: ${c.over.join(", ") || "none"})`,
        );
        P(
            `  ${pad("clip", 21)}${SEEDS8.map((s) => lpad("s" + s, 8)).join("")}${lpad("worst", 9)}${lpad("median", 9)}${lpad("no-cross", 10)}  note`,
        );
        for (const tag of EIGHT) {
            const x = d[tag];
            const cells = SEEDS8.map((s) => {
                const e = x.per.find((q) => q.seed === s);
                return lpad(e ? f(num(e.c)) : "-", 8);
            }).join("");
            const note = [];
            if (x.isOver) {
                note.push(
                    SIX.includes(tag)
                        ? `> 10 (seeds ${x.overSeeds.join(",")})`
                        : `(> 10 on seeds ${x.overSeeds.join(",")}; an exit clip, decides nothing)`,
                );
            }
            P(
                `  ${pad(tag, 21)}${cells}${lpad(f(c.worst[tag]), 9)}${lpad(f(c.median[tag]), 9)}${lpad(x.worstNotCross ? f(num(x.worstNotCross.notCross)) : "-", 10)}  ${note.join(" ")}`,
            );
        }
        const overNoCross = SIX.filter((tag) => d[tag].overNotCross);
        P(
            `  without the second starts across the loop, beside: over 10 on ${overNoCross.length} of the 6${overNoCross.length ? " (" + overNoCross.join(", ") + ")" : ""}; the verdict ${overNoCross.length === c.over.length ? "would not change" : "would change"}.`,
        );
    }
P("");
P("  Beside, the most second starts in one second (the largest over the seeds), for each clip, schedule and arm:");
P(
    `    ${pad("clip", 21)}${SCHED_ORDER.flatMap((sc) => ["Z", "Zx", "W", "Wx", "B"].map((a) => lpad(`${a} ${sc.replace("every", "ev")}`, 8))).join("")}`,
);
for (const tag of CLIP_ORDER) {
    const cells = [];
    for (const sched of SCHED_ORDER)
        for (const arm of ["Z", "Zx", "W", "Wx", "B"]) {
            const v = runs.filter((r) => r.tag === tag && r.sched === sched && r.arm === arm).map((r) => r.maxPerSecond);
            cells.push(lpad(v.length ? Math.max(...v) : "-", 8));
        }
    P(`    ${pad(tag, 21)}${cells.join("")}`);
}
P("");
P("  Beside, the four quiet clips, seed 1 only (they are not in part 3): second starts per 100 processed frames:");
P(`    ${pad("clip", 21)}${pad("sched", 6)}${RULE_ARMS.map((a) => lpad(a, 9)).join("")}`);
for (const tag of QUIET)
    for (const sched of RULE_SCHEDS) {
        const cells = RULE_ARMS.map((arm) => {
            const a = byKey.get(key(tag, sched, arm, 1));
            return lpad(a ? f((100 * a.ss) / a.processed) : "-", 9);
        });
        P(`    ${pad(tag, 21)}${pad(sched, 6)}${cells.join("")}`);
    }
P("");

P("6. BESIDE: THE TABLE SEEN BEFORE THE RULE (D15, seed 1, no time charged), FROM THESE ROWS");
P("--------------------------------------------------------------------------------------");
P("00-fissato.md copies the chat's table: S and Z with no time charged, D15, seed 1, the six clips.");
P("Z0 is Z with no time charged, so the same quantities can be counted from the saved rows. They are");
P("set beside, not adopted. 'not X' leaves out the held losses across the loop.");
P(
    `  ${pad("clip", 21)}${lpad("S %", 8)}${lpad("table", 7)}${lpad("Z0 %", 9)}${lpad("table", 7)}   ${pad("held losses S -> Z0", 21)}${pad("not X: S -> Z0", 17)}${pad("table", 10)}${lpad("Z % (charged)", 14)}`,
);
let tableSame = true;
for (const tag of EIGHT) {
    const s = byKey.get(key(tag, "D15", "S", 1));
    const z0 = byKey.get(key(tag, "D15", "Z0", 1));
    const z = byKey.get(key(tag, "D15", "Z", 1));
    if (!s || !z0 || !z) continue;
    const b = BRIEF_TABLE[tag];
    const sShare = (100 * s.track) / s.processed;
    const zShare = (100 * z0.track) / z0.processed;
    if (b) {
        if (Math.abs(sShare - b.s) > 0.05 + 1e-9 || Math.abs(zShare - b.z) > 0.05 + 1e-9) tableSame = false;
        if (s.heldLoss - s.heldLossCross !== b.lossS || z0.heldLoss - z0.heldLossCross !== b.lossZ) tableSame = false;
    }
    P(
        `  ${pad(tag, 21)}${lpad(f(sShare, 2), 8)}${lpad(b ? f(b.s, 1) : "-", 7)}${lpad(f(zShare, 2), 9)}${lpad(b ? f(b.z, 1) : "-", 7)}   ${pad(`${s.heldLoss} -> ${z0.heldLoss}`, 21)}${pad(`${s.heldLoss - s.heldLossCross} -> ${z0.heldLoss - z0.heldLossCross}`, 17)}${pad(b ? `${b.lossS} -> ${b.lossZ}` : "-", 10)}${lpad(f((100 * z.track) / z.processed, 2), 14)}`,
    );
}
P(
    tableSame
        ? "  On the six clips the shares are the table's to its one decimal, and the table's held losses are\n  these rows' held losses NOT across the loop. With the steps across the loop kept in, as section 2 of\n  00-fissato.md keeps them, the counts are those of the column 'held losses S -> Z0'."
        : "  The table and these rows do NOT agree on every clip: see the columns.",
);
P("");

P("7. THE LOCK, FOR EACH CLIP, SCHEDULE AND ARM (the seeds together), LOOPS 1 TO 4");
P("--------------------------------------------------------------------------------");
P("seeds = runs; share = TRACK share %, median of the seeds [smallest, largest]; vs S = the arm's share");
P("minus S's on the same seed, points, median [smallest, largest]. The counts are sums over the seeds:");
P("held = held steps; hRef = held steps the shipped start refused; hLoss = held losses, X = of them across");
P("the loop; ss = second starts run, ok = accepted, kept, X = of those run across the loop; saved = locks");
P("saved, nX = of them not across the loop. lasts = processed frames a saved lock lasts, smallest /");
P("median / largest over all the seeds' saved locks; runs = the unbroken TRACK runs that hold them, and");
P("their lengths from the first saved lock (the other reading, choice 2). dist = distinct frames of the");
P("clip over the seeds and loops: held losses / second starts / saved.");
{
    const head = `${pad("clip", 21)}${pad("sched", 6)}${pad("arm", 4)}${lpad("seeds", 5)}  ${pad("share", 23)}${pad("vs S", 26)}${lpad("held", 7)}${lpad("hRef", 6)}${lpad("hLoss", 6)}${lpad("X", 4)}${lpad("ss", 7)}${lpad("ok", 6)}${lpad("kept", 6)}${lpad("X", 4)}${lpad("saved", 6)}${lpad("nX", 5)}  ${pad("lasts", 15)}${lpad("runs", 5)}  ${pad("their lengths", 15)}dist`;
    let lastTag = "";
    for (const tag of CLIP_ORDER)
        for (const sched of SCHED_ORDER)
            for (const arm of ARM_ORDER) {
                const group = runs.filter((r) => r.tag === tag && r.sched === sched && r.arm === arm);
                if (group.length === 0) continue;
                if (`${tag} ${sched}` !== lastTag) {
                    P("");
                    P(head);
                    lastTag = `${tag} ${sched}`;
                }
                const shares = group.map((r) => (100 * r.track) / r.processed);
                const diffs = [];
                for (const r of group) {
                    const s = byKey.get(key(tag, sched, "S", r.seed));
                    if (s) diffs.push(num(shareDiff(r, s)));
                }
                const tot = (k) => sum(group.map((r) => r[k]));
                const union = (k) => {
                    const u = new Set();
                    for (const r of group) for (const x of r.sets[k]) u.add(x);
                    return u.size;
                };
                const lasts = group.flatMap((r) => r.savedFrames);
                const unbroken = group.flatMap((r) => r.unbroken);
                P(
                    `${pad(tag, 21)}${pad(sched, 6)}${pad(arm, 4)}${lpad(group.length, 5)}  ${pad(`${f(medOf(shares), 2)} [${f(Math.min(...shares), 2)}, ${f(Math.max(...shares), 2)}]`, 23)}${pad(arm === "S" ? "-" : `${sgn(medOf(diffs), 3)} [${sgn(Math.min(...diffs), 2)}, ${sgn(Math.max(...diffs), 2)}]`, 26)}${lpad(tot("held"), 7)}${lpad(tot("heldShippedRefused"), 6)}${lpad(tot("heldLoss"), 6)}${lpad(tot("heldLossCross"), 4)}${lpad(tot("ss"), 7)}${lpad(tot("ssOk"), 6)}${lpad(tot("ssKept"), 6)}${lpad(tot("ssCross"), 4)}${lpad(tot("saved"), 6)}${lpad(tot("savedNotCross"), 5)}  ${pad(span(lasts), 15)}${lpad(unbroken.length, 5)}  ${pad(span(unbroken), 15)}${union("heldLoss")}/${union("ss")}/${union("saved")}`,
                );
            }
}
P("");

P("8. EVERY RUN, LOOPS 1 TO 4");
P("--------------------------");
P("proc = processed frames; TRACK; share = TRACK ÷ proc, %; held = held steps; hRef = held steps the");
P("shipped start refused; hLoss = held losses (no pose from any start run), X = of them across the loop;");
P("ss = second starts run, ok = accepted, kept, X = of those run across the loop; saved = locks saved");
P("(held, shipped refused, second accepted), nX = of them not across the loop; /100 = second starts per");
P("100 processed frames; max1s = most second starts in one second; saved lasts = processed frames each");
P("saved lock lasts: smallest / median / largest, and their sum. dist = distinct frames of the clip:");
P("processed / TRACK / held losses / second starts / saved.");
{
    const head = `${pad("clip", 21)}${pad("sched", 6)}${pad("arm", 4)}${pad("seed", 5)}${lpad("proc", 6)}${lpad("TRACK", 6)}${lpad("share", 8)}${lpad("held", 6)}${lpad("hRef", 5)}${lpad("hLoss", 6)}${lpad("X", 4)}${lpad("ss", 6)}${lpad("ok", 5)}${lpad("kept", 5)}${lpad("X", 4)}${lpad("saved", 6)}${lpad("nX", 5)}${lpad("/100", 8)}${lpad("max1s", 6)}  ${pad("saved lasts (min/med/max, sum)", 32)}dist`;
    let last = "";
    for (const r of runs) {
        const group = `${r.tag} ${r.sched}`;
        if (group !== last) {
            P("");
            P(head);
            last = group;
        }
        const sf = r.savedFrames;
        P(
            `${pad(r.tag, 21)}${pad(r.sched, 6)}${pad(r.arm, 4)}${pad("s" + r.seed, 5)}${lpad(r.processed, 6)}${lpad(r.track, 6)}${lpad(f((100 * r.track) / r.processed, 3), 8)}${lpad(r.held, 6)}${lpad(r.heldShippedRefused, 5)}${lpad(r.heldLoss, 6)}${lpad(r.heldLossCross, 4)}${lpad(r.ss, 6)}${lpad(r.ssOk, 5)}${lpad(r.ssKept, 5)}${lpad(r.ssCross, 4)}${lpad(r.saved, 6)}${lpad(r.savedNotCross, 5)}${lpad(f((100 * r.ss) / r.processed, 3), 8)}${lpad(r.maxPerSecond, 6)}  ${pad(sf.length ? `${span(sf)}, ${sum(sf)}` : "-", 32)}${r.sets.processed.size}/${r.sets.track.size}/${r.sets.heldLoss.size}/${r.sets.ss.size}/${r.sets.saved.size}`,
        );
    }
}
P("");

P("9. EVERY SAVED LOCK: HOW LONG IT LASTS");
P("--------------------------------------");
P("For each run that saved a lock, in row order: loop:frame of the saved step, 'x' if it is across the");
P("loop, then the processed frames it lasts in TRACK (itself included) and the seconds of the timeline");
P("from it to the last of them. '+' marks a saved lock inside the TRACK run of the one before (choice 2);");
P("'>' one whose run reaches the end of loop 5.");
for (const r of runs) {
    if (r.saved === 0) continue;
    P("");
    P(`${name(r)}: ${r.saved} saved`);
    let line = " ";
    for (let i = 0; i < r.savedAt.length; i++) {
        const a = r.savedAt[i];
        const cell = ` ${a.inside ? "+" : ""}${a.loop}:${a.frame}${a.cross ? "x" : ""}=${r.savedFrames[i]}f/${r.savedSeconds[i].toFixed(3)}s${a.toEnd ? ">" : ""}`;
        if (line.length + cell.length > 118) {
            P(line);
            line = " ";
        }
        line += cell;
    }
    if (line.trim()) P(line);
}
P("");
fs.writeFileSync(OUT_TXT, out.join("\n"));

// ---------------------------------------------------------------------------------------------
process.stdout.write(
    [
        `runs counted: ${runs.length}; left out (@): ${beside.length}; missing for the rule: ${missing.length}`,
        `row findings: ${findings.size === 0 ? "none" : [...findings].map(([k, v]) => `${v.count} x ${k}`).join("; ")}`,
        `counts from the row's own fields: ${ownDiffer.length === 0 ? "the same in every run" : `different in ${ownDiffer.length} runs`}`,
        `the row checks tried on altered copies: ${trials.length - trialsFailed.length} of ${trials.length} as expected${trialsFailed.length ? " -- MISSED: " + trialsFailed.map((t) => t.label).join("; ") : ""}`,
        ...RULE_ARMS.flatMap((arm) =>
            RULE_SCHEDS.map(
                (sched) =>
                    `${pad(arm, 3)}${pad(sched, 4)} gain ${yes(gain[arm][sched].holds)} (up: ${gain[arm][sched].up.length}, down: ${gain[arm][sched].down.length}); cost ${yes(cost[arm][sched].holds)} (over: ${cost[arm][sched].over.length})`,
            ),
        ),
        `wrote ${OUT_TXT}`,
        `wrote ${OUT_JSON}`,
        "",
    ].join("\n"),
);
