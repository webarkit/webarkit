/**
 * Part A's extraction: every step of #313's `--dev` run, again, by this study's own loop, with what
 * the tool does not keep: each accepted fit's inliers against their true and predicted places, the
 * inliers' hull, the expected error `u`, and for each misplaced inlier why it is where it is.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a1-extract.mjs [--only image:kind:scale]
 *
 * Reads `docs/benchmarks/ar2-study-coverage-copy.mjs` in the worktree (the tool with six exports
 * added) and `docs/benchmarks/2026-12-21-313-out/dev.txt`. Writes `out/fits.jsonl`,
 * `out/extract-summary.json` and `out/check.txt` beside this script. The held-out image is never
 * named here: the plan is `--dev`'s, which does not hold it.
 *
 * The fatal checks: the rows, built here with the tool's keys and order, hash to `dev.txt`'s
 * SHA-256; and per image and arm the counts are `dev.txt`'s.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import {
    angleToAxis,
    hullArea,
    inv3,
    project,
    structureTensor,
    uGeom,
    windowAt,
    zncc,
} from "./lib.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const { gridError, gridPoints } = await import(
    at("docs/benchmarks/2026-12-20-306-stage1-levels.mjs")
);
const { classOf } = await import(at("docs/benchmarks/2026-12-11-294-sweep-scales.mjs"));
const { predictionLabels } = await import(at("docs/benchmarks/2026-12-10-290-stage1-sweep.mjs"));

const PLAN = tool.PLANS.dev;
const THREADS = 6;
const P = 16;
/** `PatchOutcome` of track_frame.ts: Culled 0, Observed 1. */
const CULLED = 0;
const OBSERVED = 1;
const sha = (x) => createHash("sha256").update(x).digest("hex");

/** One job: every arm on one image, scale and kind, in the tool's order. Returns the tool's rows as text and this study's fit records as text. */
async function job({ d, scale, kind }) {
    const mods = await tool.loadModules();
    const { sw, wf, tf, idx } = mods;
    const part = kind === "full" ? PLAN.full : PLAN.partial;
    const errors = sw.shippedSweepErrors();
    const LABELS = predictionLabels();
    const minZncc = sw.SHIPPED_OPTIONS.minPatchZncc;
    const step = idx.DEFAULT_SCALE_STEP;
    const built = idx.buildFramePyramid(d.image, { levels: 3, scaleStep: step });
    if (!built.ok) throw new Error(`buildFramePyramid: ${built.reason}`);
    const levels = built.pyramid.levels;
    const grid = gridPoints(d.image);
    const area = d.image.width * d.image.height;
    const targets = {};
    const tensors = {};
    for (const arm of PLAN.arms) {
        const t = d.tables[arm];
        targets[arm] = t ? tf.trackTarget(t, step) : null;
        if (!t) continue;
        // The patches' pixels are their level's, at (left, top): the convention the look-alike test rests on.
        for (let q = 0; q < t.count; q++) {
            const L = levels[t.level[q]];
            for (let j = 0; j < P; j++)
                for (let i = 0; i < P; i++) {
                    if (
                        L.data[(t.top[q] + j) * L.width + t.left[q] + i] !==
                        t.pixels[q * P * P + j * P + i]
                    )
                        throw new Error(
                            `${d.name} ${arm}: patch ${q} is not its level's pixels at (left, top)`,
                        );
                }
        }
        tensors[arm] = Array.from({ length: t.count }, (_, q) =>
            structureTensor(t.pixels.subarray(q * P * P, (q + 1) * P * P), P),
        );
    }
    const frames = tool.framesOf(mods, d, scale, kind, part);
    let rowsText = "";
    let fitsText = "";
    // Every 50th right fit of the job keeps its whole geometry too, so that `u` can be recomputed on right fits.
    let rightSeen = 0;
    const round4 = (v) => Math.round(v * 1e4) / 1e4;
    for (const arm of PLAN.arms)
        for (const x of frames) {
            const Hinv = inv3(x.H);
            for (const k of errors.keys()) {
                const start = tool.aboutOf(wf, d.image, errors[k], x.H);
                const r = tool.stepOf(mods, targets[arm], x.frame, start);
                const ok = r !== null && r.ok;
                const e = ok ? gridError(wf, d.image, r.H, x.H) : null;
                if (ok && !Number.isFinite(e)) throw new Error(`error ${e}`);
                const s = r?.stats;
                const partial = kind === "partial";
                // The tool's row, key for key (its sweepCell).
                const row = {
                    scale,
                    image: d.name,
                    arm,
                    seed: x.seed,
                    view: x.view,
                    fraction: x.fraction,
                    direction: x.direction,
                    visible: x.visible,
                    prediction: k,
                    label: LABELS[k],
                    ok,
                    loss: r === null ? "no-table" : ok ? null : r.loss,
                    e,
                    eTarget: ok ? e / scale : null,
                    cls: ok ? classOf(e, scale, false) : null,
                    clsSens: ok ? classOf(e, scale, true) : null,
                    eIn:
                        partial && ok && x.inView.length
                            ? tool.inViewError(wf, x.inView, r.H, x.H)
                            : null,
                    inView: partial ? x.inView.length : null,
                    rms: s?.rmsError ?? null,
                    inliers: s?.inliers ?? 0,
                    observed: s?.observed ?? 0,
                    unconverged: s?.unconverged ?? 0,
                    lost: s?.lost ?? 0,
                    rejected: s?.rejected ?? 0,
                    culled: s?.culled ?? 0,
                    failed: s?.failed ?? 0,
                };
                rowsText += JSON.stringify(row) + "\n";
                if (!ok) continue;

                const T = targets[arm];
                const table = d.tables[arm];
                const { src, dst } = r.correspondences;
                const w = r.weights;
                const obs = [];
                for (let q = 0; q < table.count; q++) if (r.outcomes[q] === OBSERVED) obs.push(q);
                if (obs.length !== w.length)
                    throw new Error(`${obs.length} observed outcomes, ${w.length} weights`);
                const inl = [];
                const attempted = [];
                // The patches whose centre the TRUE view puts inside the frame, and their hull.
                const inFrame = [];
                for (let q = 0; q < table.count; q++) {
                    if (r.outcomes[q] !== CULLED)
                        attempted.push([T.centres[2 * q], T.centres[2 * q + 1]]);
                    const [fx, fy] = project(x.H, T.centres[2 * q], T.centres[2 * q + 1]);
                    if (fx >= 0 && fx <= x.frame.width - 1 && fy >= 0 && fy <= x.frame.height - 1)
                        inFrame.push([T.centres[2 * q], T.centres[2 * q + 1]]);
                }
                let sumW = 0;
                let within1 = 0;
                const dTs = [];
                const detail = [];
                for (let c = 0; c < w.length; c++) {
                    const q = obs[c];
                    if (src[2 * c] !== T.centres[2 * q] || src[2 * c + 1] !== T.centres[2 * q + 1])
                        throw new Error("a correspondence that is not its patch's centre");
                    if (!(w[c] > 0)) continue;
                    sumW += w[c];
                    const sx = src[2 * c];
                    const sy = src[2 * c + 1];
                    const [tx, ty] = project(x.H, sx, sy);
                    const [px, py] = project(start, sx, sy);
                    const dT = Math.hypot(dst[2 * c] - tx, dst[2 * c + 1] - ty);
                    const dP = Math.hypot(dst[2 * c] - px, dst[2 * c + 1] - py);
                    const dPT = Math.hypot(px - tx, py - ty);
                    if (dT <= 1) within1++;
                    dTs.push(dT);
                    inl.push([sx, sy]);
                    detail.push({
                        c,
                        q,
                        sx,
                        sy,
                        dx: dst[2 * c],
                        dy: dst[2 * c + 1],
                        wt: w[c],
                        dT,
                        dP,
                        dPT,
                    });
                }
                if (inl.length !== s.inliers)
                    throw new Error(`${inl.length} positive weights, stats.inliers ${s.inliers}`);
                const hull = hullArea(inl) / area;
                const hullAtt = hullArea(attempted) / area;
                const ug = uGeom(r.H, src, w, grid);
                const sorted = [...dTs].sort((a, b) => a - b);
                const rec = {
                    image: d.name,
                    arm,
                    kind,
                    scale,
                    view: x.view,
                    fraction: x.fraction,
                    direction: x.direction,
                    prediction: k,
                    label: LABELS[k],
                    cls: row.cls,
                    clsSens: row.clsSens,
                    e,
                    eIn: row.eIn,
                    inView: row.inView,
                    rms: s.rmsError,
                    inliers: s.inliers,
                    observed: s.observed,
                    attempted: s.attempted,
                    culled: s.culled,
                    unconverged: s.unconverged,
                    lost: s.lost,
                    rejected: s.rejected,
                    patches: table.count,
                    sumW,
                    quality: r.quality,
                    within1,
                    maxDTrue: sorted[sorted.length - 1],
                    medDTrue: sorted[Math.min(sorted.length - 1, Math.floor(0.5 * sorted.length))],
                    hull,
                    hullAtt,
                    inFrame: inFrame.length,
                    hullInFrame: hullArea(inFrame) / area,
                    ug,
                    u: s.rmsError * ug,
                    // Each inlier's distance from its true and from its predicted place, frame px, to 1e-4.
                    dT: detail.map((o) => round4(o.dT)),
                    dP: detail.map((o) => round4(o.dP)),
                };
                if (row.cls === "right" && rightSeen++ % 50 === 0) {
                    rec.sample = true;
                    rec.H = Array.from(r.H);
                    rec.Htrue = Array.from(x.H);
                    rec.start = Array.from(start);
                    rec.inl = detail.map(({ c: _c, ...o }) => o);
                }
                if (row.cls !== "right") {
                    // Why each misplaced inlier is where it is: the first of the three that holds, else 4.
                    const causes = [0, 0, 0, 0, 0];
                    for (const o of detail) {
                        if (!(o.dT > 1)) {
                            o.cause = 0;
                            continue;
                        }
                        const [Xs, Ys] = project(Hinv, o.dx, o.dy);
                        const sl = T.patchScales[o.q];
                        const lv = table.level[o.q];
                        const win = windowAt(
                            levels[lv],
                            Xs * sl - (P - 1) / 2,
                            Ys * sl - (P - 1) / 2,
                            P,
                        );
                        const z = zncc(
                            win.pixels,
                            table.pixels.subarray(o.q * P * P, (o.q + 1) * P * P),
                        );
                        const ten = tensors[arm][o.q];
                        const ox = Xs - o.sx;
                        const oy = Ys - o.sy;
                        const ang = angleToAxis(ox, oy, ten.vx, ten.vy);
                        o.lv = lv;
                        o.z = z;
                        o.zOut = win.outside;
                        o.ratio = ten.l1 > 0 ? ten.l2 / ten.l1 : 1;
                        o.ang = ang;
                        o.offLevel = Math.hypot(ox, oy) * sl;
                        const stayed = o.dP < 0.5 * o.dPT;
                        const alike = z >= minZncc;
                        const edge = !ten.isotropic && o.ratio < 0.1 && ang <= 20;
                        o.stayed = stayed;
                        o.alike = alike;
                        o.edge = edge;
                        o.cause = stayed ? 1 : alike ? 2 : edge ? 3 : 4;
                        causes[o.cause]++;
                    }
                    rec.misplaced = causes[1] + causes[2] + causes[3] + causes[4];
                    rec.c1 = causes[1];
                    rec.c2 = causes[2];
                    rec.c3 = causes[3];
                    rec.c4 = causes[4];
                    if (row.cls === "large" || row.clsSens === "large") {
                        rec.H = Array.from(r.H);
                        rec.Htrue = Array.from(x.H);
                        rec.start = Array.from(start);
                        rec.inl = detail.map(({ c: _c, ...o }) => o);
                    }
                }
                fitsText += JSON.stringify(rec) + "\n";
            }
        }
    return { rowsText, fitsText };
}

if (!isMainThread && workerData?.study === "a1") {
    parentPort.postMessage(await job(workerData.job));
} else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const t0 = Date.now();
    const only = process.argv.includes("--only")
        ? process.argv[process.argv.indexOf("--only") + 1]
        : null;
    const git = (...a) => execFileSync("git", a, { cwd: WT }).toString().trim();
    const head = git("rev-parse", "HEAD");
    const devText = readFileSync(join(WT, "docs/benchmarks/2026-12-21-313-out/dev.txt"), "utf8");
    const wantRows = /rows without their header line SHA-256 ([0-9a-f]{64})/.exec(devText)[1];
    // dev.txt's counts: per arm and image, and D's beside them.
    const want = {};
    const wantD = {};
    for (const line of devText.split("\n")) {
        const m =
            /^(\S+) (\w+): .*large fits (\d+) of \d+ allowed, primary \(D (\d+)\); (\d+) of \d+, sensitivity \(D (\d+)\); (\d+) accepted, full and partial; .*partial right (\d+) \(D (\d+)\), (\d+) \(D (\d+)\), (\d+) \(D (\d+)\)\s*$/.exec(
                line,
            );
        if (!m) continue;
        const [, arm, image, large, dLarge, sens, dSens, accepted, a34, d34, a12, d12, a13, d13] =
            m;
        want[`${image}|${arm}`] = {
            accepted: +accepted,
            large: +large,
            largeSens: +sens,
            "3/4": +a34,
            "1/2": +a12,
            "1/3": +a13,
        };
        const dd = { large: +dLarge, largeSens: +dSens, "3/4": +d34, "1/2": +d12, "1/3": +d13 };
        const key = `${image}|D`;
        if (wantD[key] && JSON.stringify(wantD[key]) !== JSON.stringify(dd))
            throw new Error(`dev.txt gives two sets of D's counts on ${image}`);
        wantD[key] = dd;
    }
    if (Object.keys(want).length !== 19 * 5 || Object.keys(wantD).length !== 5)
        throw new Error(
            `dev.txt: ${Object.keys(want).length} arm lines, ${Object.keys(wantD).length} D sets`,
        );
    const wantTable = {};
    {
        let image = null;
        for (const line of devText.split("\n")) {
            const h = /^(\w+): grid /.exec(line);
            if (h) image = h[1];
            const m = /^ {2}(\S+): (\d+) patches, .* ([0-9a-f]{64})$/.exec(line);
            if (m && image) wantTable[`${image}|${m[1]}`] = { patches: +m[2], sha: m[3] };
        }
    }

    const mods = await tool.loadModules();
    const descs = PLAN.images.map((name) => tool.describe(mods, name, PLAN.arms));
    for (const d of descs)
        for (const arm of PLAN.arms) {
            const f = d.facts[arm];
            const w = wantTable[`${d.name}|${arm}`];
            if (!f || !w || f.patches !== w.patches || f.sha !== w.sha)
                throw new Error(
                    `${d.name} ${arm}: the table is not dev.txt's (${f?.patches} patches, ${f?.sha})`,
                );
        }
    console.error(
        `tables: ${descs.length} images x ${PLAN.arms.length} arms, every tableSha equal to dev.txt's; ${(Date.now() - t0) / 1000} s`,
    );

    const jobs = PLAN.images
        .flatMap((image) => [
            ...PLAN.full.scales.map((scale) => ({ image, scale, kind: "full" })),
            ...PLAN.partial.scales.map((scale) => ({ image, scale, kind: "partial" })),
        ])
        .map((j) => ({ ...j, out: null }));
    const chosen = only ? jobs.filter((j) => `${j.image}:${j.kind}:${j.scale}` === only) : jobs;
    if (!chosen.length) throw new Error(`no job ${only}`);
    const byName = Object.fromEntries(descs.map((d) => [d.name, d]));
    const queue = [...chosen].reverse();
    const one = (j) =>
        new Promise((done, bad) => {
            const t = Date.now();
            const d = byName[j.image];
            const w = new Worker(fileURLToPath(import.meta.url), {
                workerData: {
                    study: "a1",
                    job: {
                        d: { name: d.name, image: d.image, tables: d.tables },
                        scale: j.scale,
                        kind: j.kind,
                    },
                },
            });
            w.once("message", (m) => {
                j.out = m;
                console.error(
                    `${j.kind} scale ${j.scale} ${j.image}: ${m.rowsText.split("\n").length - 1} steps, ${m.fitsText.split("\n").length - 1} fits, ${(Date.now() - t) / 1000} s`,
                );
            });
            w.once("error", bad);
            w.once("exit", (code) =>
                code === 0 && j.out !== null
                    ? done()
                    : bad(
                          new Error(
                              `${j.kind} scale ${j.scale} ${j.image}: the worker ended with ${code}`,
                          ),
                      ),
            );
        });
    const lane = async () => {
        while (queue.length) await one(queue.shift());
    };
    await Promise.all(Array.from({ length: THREADS }, lane));

    mkdirSync(OUT, { recursive: true });
    const rowsHash = createHash("sha256");
    let steps = 0;
    for (const j of chosen) {
        rowsHash.update(j.out.rowsText);
        steps += j.out.rowsText.split("\n").length - 1;
    }
    const rowsSha = rowsHash.digest("hex");
    // The counts, from the tool's rows as built here.
    const got = {};
    for (const j of chosen)
        for (const line of j.out.rowsText.split("\n")) {
            if (!line) continue;
            const r = JSON.parse(line);
            const c = (got[`${r.image}|${r.arm}`] ??= {
                accepted: 0,
                large: 0,
                largeSens: 0,
                "3/4": 0,
                "1/2": 0,
                "1/3": 0,
            });
            if (r.ok) c.accepted++;
            if (r.cls === "large") c.large++;
            if (r.clsSens === "large") c.largeSens++;
            if (r.fraction !== null && r.cls === "right") c[r.fraction]++;
        }
    const lines = [];
    let bad = 0;
    if (only)
        lines.push(
            `PARTIAL RUN (--only ${only}): ${steps} steps, rows SHA-256 ${rowsSha}; no check against dev.txt.`,
        );
    else {
        const hashOk = rowsSha === wantRows && steps === 822000;
        if (!hashOk) bad++;
        lines.push(
            `${steps} steps; the rows, built by this study's loop with the tool's keys and order, hash to ${rowsSha}; dev.txt gives ${wantRows}: ${hashOk ? "EQUAL" : "DIFFERENT"}`,
        );
        lines.push(
            "",
            "image arm | accepted large largeSens right@3/4 right@1/2 right@1/3 | dev.txt's | verdict",
        );
        for (const image of PLAN.images)
            for (const arm of PLAN.arms) {
                const g = got[`${image}|${arm}`];
                const keys =
                    arm === "D"
                        ? ["large", "largeSens", "3/4", "1/2", "1/3"]
                        : ["accepted", "large", "largeSens", "3/4", "1/2", "1/3"];
                const w = arm === "D" ? wantD[`${image}|D`] : want[`${image}|${arm}`];
                const same = keys.every((k) => g[k] === w[k]);
                if (!same) bad++;
                lines.push(
                    `${image} ${arm} | ${g.accepted} ${g.large} ${g.largeSens} ${g["3/4"]} ${g["1/2"]} ${g["1/3"]} | ${arm === "D" ? "(not printed)" : w.accepted} ${w.large} ${w.largeSens} ${w["3/4"]} ${w["1/2"]} ${w["1/3"]} | ${same ? "equal" : "DIFFERENT"}`,
                );
            }
        lines.push(
            "",
            bad === 0
                ? "FATAL CHECK PASSED: the rows' hash and every count equal dev.txt's."
                : `FATAL CHECK FAILED: ${bad} difference(s).`,
        );
    }
    const fd = openSync(join(OUT, only ? "fits-partial.jsonl" : "fits.jsonl"), "w");
    const fitsHash = createHash("sha256");
    let fits = 0;
    try {
        for (const j of chosen) {
            writeSync(fd, j.out.fitsText);
            fitsHash.update(j.out.fitsText);
            fits += j.out.fitsText.split("\n").length - 1;
        }
    } finally {
        closeSync(fd);
    }
    const summary = {
        worktree: WT,
        head,
        toolCopySha256: sha(readFileSync(join(WT, "docs/benchmarks/ar2-study-coverage-copy.mjs"))),
        toolSha256: sha(
            readFileSync(join(WT, "docs/benchmarks/2026-12-21-313-stage1-coverage.mjs")),
        ),
        scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))),
        libSha256: sha(readFileSync(join(HERE, "lib.mjs"))),
        node: process.version,
        only,
        steps,
        rowsSha256: rowsSha,
        devRowsSha256: wantRows,
        fits,
        fitsSha256: fitsHash.digest("hex"),
        differences: only ? null : bad,
        seconds: (Date.now() - t0) / 1000,
        finishedAt: new Date().toISOString(),
    };
    writeFileSync(
        join(OUT, only ? "extract-summary-partial.json" : "extract-summary.json"),
        JSON.stringify(summary, null, 2) + "\n",
    );
    writeFileSync(join(OUT, only ? "check-partial.txt" : "check.txt"), lines.join("\n") + "\n");
    console.log(lines.join("\n"));
    console.error(JSON.stringify(summary));
    if (bad) process.exit(1);
}
