/*
 *  2026-12-10-290-stage1-forms.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */

/**
 * #290, M13's Stage 1: the residual limit's form, as prototypes applied to the tracking step's own
 * result. **No verdict and no criterion here:** this file writes rows; the figures and the stop
 * conditions are `2026-12-10-290-stage1-analysis.mjs`'s. The probe file beside it says what each
 * computes (`2026-12-10-290-m13-stage1-probe.md`).
 *
 *     npm run build
 *     node docs/benchmarks/2026-12-10-290-stage1-forms.mjs --self-test
 *     node docs/benchmarks/2026-12-10-290-stage1-forms.mjs forms --runs <dir> --out <dir> --gross-margin <px> [--clips fast,table,wall,distance,edge,fast-locked] [--schedules every,device-15,device-25] [--seeds 1-8] [--frames bench|source --nftbench <artoolkit-nft-bench clone>] [--trial]
 *
 * `<runs>` holds `2026-11-14-272-stage1-probe.mjs runs --levers none`'s files, flat. `forms` writes
 * `<out>/states.jsonl` (one row per held lock state of the shipped arm: its step, the step with the
 * limit lifted, the reference beside it), `<out>/events.jsonl` (one row per form and discordant
 * paired event, with its carry) and `<out>/forms-summary.json`, only after every guard and every
 * fatal check has passed.
 *
 * **How a form acts.** `trackFrame` is run with `maxFitRms` lifted to `Infinity` (the built
 * package's `dist/`, through #273's levers module), so every check before the residual limit runs
 * as shipped. A form that keeps leaves the result as it is; a form that refuses turns a kept result
 * into the shipped `poor-fit` loss, with the same fit statistics. This equals changing the check
 * because `poor-fit` is the step's last check (`track_frame.ts`, line 422, then the `ok` result;
 * `conditioning`, the only later refusal, is the tracker's and is off by default, `tracker.ts`,
 * `DEFAULT_CONDITIONING`). **The equivalence is checked, fatally, on every state:** F at 0.6
 * reproduces the shipped step's verdict, loss, inliers, residual and `H` (`equivalenceRefusal`).
 *
 * **The forms** (`FORMS`, each `{ id, form, ... }`; `keeps(form, fit)`; `fit` = `{ rms, inliers, s }`):
 * - **F** `{ tau }`: today's form, keep when `rms ≤ τ`.
 * - **C1a** `{ tau }`: #92's labelled heuristic, keep when `rms · √(2n / (2n − 8)) ≤ τ`, `n` the
 *   inliers (a fit has at least 8: `minTrackedPatches`). Not a statistical correction.
 * - **C1b** `{ m, lo, hi }`: a non-decreasing limit on the RMS by inlier count, `L(n) = lo` for
 *   `n < m` and `hi` for `n ≥ m`, `lo ≤ hi`. `lo = 0` refuses every fit below `m` inliers; `hi =
 *   Infinity` sets no RMS limit above it (a bare minimum of `m` inliers when `lo = 0`).
 * - **S** `{ tau, gamma }`: the limit scaled by the target's apparent scale, keep when
 *   `rms ≤ τ · (S_SWEEP / s)^γ`. `s = √|det J|`, `J` the Jacobian of the fit's target-to-frame `H`
 *   at the target image's centre: frame px per target px (`apparentScale`). `S_SWEEP` = 0.45 is #90's
 *   views' scale, at which the synthetic measurement behind today's limit was made: at that scale S
 *   is F(τ). γ is S's own parameter; γ = 0 is F(τ).
 *
 * **What a state row carries:** the clip, schedule, seed, record and timeline index, the clip
 * frame, the lock's age, whether its input span crosses a loop wrap (`spanWrap`: the records two
 * before the step to the step), whether it repeats an earlier state (same frame, `previous` and
 * `current` bit for bit, within a clip and schedule), the shipped verdict and fit, the lifted fit
 * (`ok`, loss, inliers, RMS, `s`), and #277's reference on the frame: status, TL–TR width and the
 * quad's distance to the frame's right edge (processing px), and the lifted fit's mean and
 * three-corner distance to it.
 *
 * **What an event row carries:** a form's discordant paired event (not a repeat), its direction
 * (`form-kept`, `shipped-kept`), and the carry of the arm that kept, N = #273's `LASTING`, through
 * #278's `carry` and `stepsToLast`: the form-kept arm carried with the form, the shipped-kept arm
 * with the shipped step (its carry checked, fatally, against the run where the run holds it). Each
 * carried kept step with the reference's distance; the class (`wrong`, `win`, `tie`, `censored`)
 * is the analysis's.
 *
 * **`--frames source`** (the sensitivity reading): each clip's frames decoded instead from the file
 * its bench clip was encoded from, artoolkit-nft-bench's at the commit #277's `SESSION_CLIPS`
 * records, read with `git cat-file` and refused unless its SHA-256 and frame times are the
 * recorded ones; scaled as the runner scales (#262's `greyFrames` at the bench clip's processing
 * size). The states are the bench runs'; the shipped step is re-run on the source frame (it is not
 * the run's), and the equivalence is checked against that. Only the clips with such a source:
 * fast, distance, edge, fast-locked.
 *
 * Every guard runs before any row is written; a failed check exits 1 and writes nothing.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { carry, stepsToLast, eventRegistry, stateKey, repeatRefusal, stepping, loadClips, loadRuns, runStates, armOut, timeline, header, f64, sameH, readConstant, cornerDistances } from "./2026-11-22-278-stage1-tools.mjs";
import { SESSION_CLIPS } from "./2026-11-21-277-segmented-reference.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_REL = "docs/benchmarks/2026-12-10-290-stage1-forms.mjs";
const ANALYSIS_REL = "docs/benchmarks/2026-11-14-272-stage1-analysis.mjs";
const RUNNER_REL = "docs/benchmarks/2026-11-14-272-stage1-probe.mjs";
const LASTING = readConstant(ANALYSIS_REL, "LASTING");
const STEP_MS = readConstant(RUNNER_REL, "SCHEDULES");
const ACQUIRE_MS = readConstant(RUNNER_REL, "DEVICE_ACQUIRE_MS");
const RATIO = readConstant(RUNNER_REL, "RATIO");
export const ALL_CLIPS = ["fast", "table", "wall", "distance", "edge", "fast-locked"];
export const SOURCE_CLIPS = ["fast", "distance", "edge", "fast-locked"];

function fail(why) {
    console.error(`290-stage1-forms: ${why}`);
    process.exit(1);
}

// --- the forms ---------------------------------------------------------------------------------

/** #90's views' scale (`ground-truth/tracking/track_frame_sweep.ts`, `VIEWS`, `scale: 0.45`). */
export const S_SWEEP = 0.45;
/** Today's limit (`tracker.ts`, `DEFAULT_MAX_FIT_RMS`), read from the built package by the modes and checked equal. */
export const TODAY = 0.6;

/** #92's C1a: `rms · √(2n / (2n − 8))`, n the inliers. Undefined (Infinity) at n ≤ 4. */
export const rho = (rms, n) => (2 * n - 8 > 0 ? rms * Math.sqrt((2 * n) / (2 * n - 8)) : Infinity);

/** Frame px per target px at target point (x, y) under the row-major homography `H`: √|det J|. */
export function apparentScale(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    const u = (H[0] * x + H[1] * y + H[2]) / w;
    const v = (H[3] * x + H[4] * y + H[5]) / w;
    const j00 = (H[0] - u * H[6]) / w;
    const j01 = (H[1] - u * H[7]) / w;
    const j10 = (H[3] - v * H[6]) / w;
    const j11 = (H[4] - v * H[7]) / w;
    return Math.sqrt(Math.abs(j00 * j11 - j01 * j10));
}

/** Whether a form keeps a fit `{ rms, inliers, s }` that every other check of the step kept. */
export function keeps(f, fit) {
    switch (f.form) {
        case "F":
            return fit.rms <= f.tau;
        case "C1a":
            return rho(fit.rms, fit.inliers) <= f.tau;
        case "C1b":
            return fit.rms <= (fit.inliers < f.m ? f.lo : f.hi);
        case "S":
            if (!(fit.s > 0 && Number.isFinite(fit.s))) throw new RangeError(`S: apparent scale ${fit.s}`);
            return fit.rms <= f.tau * Math.pow(S_SWEEP / fit.s, f.gamma);
        default:
            throw new RangeError(`unknown form ${f.form}`);
    }
}

const fmt = (x) => (x === Infinity ? "inf" : String(x));
/** The registered grid: each form's parameter values, today's value or its equivalent among them. */
export const FORMS = (() => {
    const out = [];
    for (const tau of [0.4, 0.42, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8]) out.push({ id: `F:${tau}`, form: "F", tau });
    for (const tau of [0.45, 0.5, 0.55, 0.5991, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9]) out.push({ id: `C1a:${tau}`, form: "C1a", tau });
    for (const m of [11, 14, 17, 20]) {
        out.push({ id: `C1b:m${m}:lo0:hiinf`, form: "C1b", m, lo: 0, hi: Infinity });
        for (const hi of [0.7, 0.8, Infinity]) out.push({ id: `C1b:m${m}:lo0.6:hi${fmt(hi)}`, form: "C1b", m, lo: 0.6, hi });
    }
    // Today's step as a point on C1b's and S's curves (lo = hi = 0.6; γ = 0 at τ = 0.6).
    out.push({ id: "C1b:m11:lo0.6:hi0.6", form: "C1b", m: 11, lo: 0.6, hi: 0.6 });
    for (const tau of [0.42, 0.5, 0.6]) for (const gamma of [0.5, 1, 1.5, 2]) out.push({ id: `S:${tau}:g${gamma}`, form: "S", tau, gamma });
    out.push({ id: "S:0.6:g0", form: "S", tau: 0.6, gamma: 0 });
    return out;
})();
/** The form today's step is: F at 0.6. */
export const SHIPPED_FORM = FORMS.find((f) => f.id === "F:0.6");
/** Every grid point that is today's step: each must reproduce it on every state (checked fatally in `forms`). */
export const SHIPPED_EQUIVALENTS = FORMS.filter((f) => ["F:0.6", "C1b:m11:lo0.6:hi0.6", "S:0.6:g0"].includes(f.id));

/**
 * Which way a form value can move from today's step, from its definition alone: "refuse-only" (it
 * keeps a subset of what 0.6 keeps: F at τ < 0.6; C1a at τ ≤ 0.6, since ρ ≥ rms), "keep-only" (a
 * superset: F at τ > 0.6; C1b with lo ≥ 0.6), "none" (today's step), or "both".
 */
export function responds(f) {
    if (f.form === "F") return f.tau < TODAY ? "refuse-only" : f.tau > TODAY ? "keep-only" : "none";
    if (f.form === "C1a") return f.tau <= TODAY ? "refuse-only" : "both";
    if (f.form === "C1b") return f.lo === TODAY && f.hi === TODAY ? "none" : f.lo >= TODAY && f.hi >= TODAY ? "keep-only" : f.lo <= TODAY && f.hi <= TODAY ? "refuse-only" : "both";
    if (f.form === "S") return f.gamma === 0 ? (f.tau < TODAY ? "refuse-only" : f.tau > TODAY ? "keep-only" : "none") : "both";
    throw new RangeError(`unknown form ${f.form}`);
}

/** A form applied to the lifted step's result: kept as it is, or turned into the shipped `poor-fit` loss. */
export function formResult(f, lifted, s) {
    if (!lifted.ok) return lifted;
    if (keeps(f, { rms: lifted.stats.rmsError, inliers: lifted.stats.inliers, s })) return lifted;
    return { ok: false, loss: "poor-fit", stats: lifted.stats };
}

/** F at 0.6 against the shipped step: verdict, loss, inliers, residual and H, or the refusal. */
export function equivalenceRefusal(shipped, viaForm) {
    if (shipped.ok !== viaForm.ok) return `verdict: shipped ${shipped.ok ? "kept" : shipped.loss}, F at 0.6 ${viaForm.ok ? "kept" : viaForm.loss}`;
    if (!shipped.ok && shipped.loss !== viaForm.loss) return `loss: shipped ${shipped.loss}, F at 0.6 ${viaForm.loss}`;
    if ((shipped.stats?.inliers ?? null) !== (viaForm.stats?.inliers ?? null)) return `inliers: ${shipped.stats?.inliers}, ${viaForm.stats?.inliers}`;
    if ((shipped.stats?.rmsError ?? null) !== (viaForm.stats?.rmsError ?? null)) return `residual: ${shipped.stats?.rmsError}, ${viaForm.stats?.rmsError}`;
    if (shipped.ok && !sameH(shipped.H, viaForm.H)) return "H differs";
    return null;
}

/** Whether a held step's input span, the records two before it to it, crosses a loop wrap (#287's rule). */
export const spanWrap = (idx, k, n) => Math.floor(idx[k - 2] / n) !== Math.floor(idx[k] / n);

/** #277's reference row on a clip frame: status, TL–TR width, distance of the quad to the frame's right edge (processing px). */
export function referenceGeometry(row, frameWidth) {
    if (!row || row.status !== "accepted") return { status: row ? row.status : "no reference", width: null, rightEdge: null };
    const [tl, tr] = row.corners;
    return { status: "accepted", width: Math.hypot(tr[0] - tl[0], tr[1] - tl[1]), rightEdge: frameWidth - 1 - Math.max(...row.corners.map((p) => p[0])) };
}

// --- the source frames (the sensitivity reading) -----------------------------------------------

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
/** A clip's source: the blob at its recorded commit and path, written to `<dir>`, its SHA-256 checked. */
function extractSource(clone, name, dir) {
    const spec = SESSION_CLIPS[name];
    if (!spec) fail(`--frames source: ${name} has no source (only ${SOURCE_CLIPS.join(", ")})`);
    let bytes;
    try {
        bytes = execFileSync("git", ["-C", clone, "cat-file", "blob", `${spec.commit}:${spec.path}`], { maxBuffer: 1 << 30 });
    } catch (e) {
        fail(`--frames source: cannot read ${spec.commit}:${spec.path} in ${clone}`);
    }
    if (sha256(bytes) !== spec.sha256) fail(`--frames source: ${spec.path} at ${spec.commit} has SHA-256 ${sha256(bytes)}, not ${spec.sha256}`);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `source-${name}.mp4`);
    writeFileSync(path, bytes);
    return { path, spec };
}

// --- the mode ----------------------------------------------------------------------------------

function arg(name, fallback) {
    const i = process.argv.indexOf(name);
    if (i < 0) return fallback;
    const v = process.argv[i + 1];
    if (v === undefined || v.startsWith("--")) fail(`${name} needs a value`);
    return v;
}
const list = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);
function seedList(s) {
    const m = /^(\d+)-(\d+)$/.exec(s);
    if (m) return Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => +m[1] + i);
    return list(s).map((x) => {
        if (!/^\d+$/.test(x)) fail(`--seeds: ${x}`);
        return +x;
    });
}
const git = (...a) => execFileSync("git", a, { cwd: ROOT }).toString().trim();

async function formsMode() {
    const t0 = Date.now();
    const runsDir = arg("--runs", null);
    const out = arg("--out", null);
    if (!runsDir || !out) fail("forms needs --runs <dir> and --out <dir>");
    const marginRaw = arg("--gross-margin", undefined);
    const margin = Number(marginRaw);
    if (marginRaw === undefined || !Number.isFinite(margin) || margin <= 0) fail("--gross-margin is required: the registration sets it");
    const trial = process.argv.includes("--trial");
    const frames = arg("--frames", "bench");
    if (frames !== "bench" && frames !== "source") fail(`--frames: ${frames}`);
    const clipNames = list(arg("--clips", ALL_CLIPS.join(",")));
    for (const c of clipNames) if (!ALL_CLIPS.includes(c)) fail(`--clips: ${c}`);
    if (frames === "source") for (const c of clipNames) if (!SOURCE_CLIPS.includes(c)) fail(`--frames source: ${c} has no source`);
    const schedules = list(arg("--schedules", "every,device-15,device-25"));
    const seeds = seedList(arg("--seeds", "1-8"));
    const S = await stepping();
    const nft = await import(pathToFileURL(join(ROOT, "packages/nft-tracker/dist/index.js")).href);
    if (nft.DEFAULT_MAX_FIT_RMS !== TODAY) fail(`the built package's DEFAULT_MAX_FIT_RMS is ${nft.DEFAULT_MAX_FIT_RMS}, not ${TODAY}`);
    const clips = loadClips(S, clipNames);
    let sources = null;
    if (frames === "source") {
        const clone = arg("--nftbench", null);
        if (!clone) fail("--frames source needs --nftbench <artoolkit-nft-bench clone>");
        sources = {};
        // A directory of this run's own (Qodo on b1efcc7, finding 6): only it is deleted.
        const sourceDir = mkdtempSync(join(tmpdir(), "290-stage1-sources-"));
        for (const clip of clips) {
            const { path, spec } = extractSource(clone, clip.name, sourceDir);
            const { probeClip, greyFrames } = await import(pathToFileURL(join(ROOT, "docs/benchmarks/2026-11-13-262-stage1-probe.mjs")).href);
            const p = probeClip(path);
            if (p.pts.length !== clip.pts.length || p.pts.some((t, i) => t !== clip.pts[i])) fail(`--frames source: ${clip.name}'s source has other frame times than its bench clip`);
            const g = greyFrames(path, clip.width, clip.height);
            if (g.length !== clip.frames.length) fail(`--frames source: ${clip.name}: ${g.length} source frames, ${clip.frames.length} bench frames`);
            clip.frames = g;
            sources[clip.name] = { commit: spec.commit, path: spec.path, sha256: spec.sha256, width: p.width, height: p.height };
        }
        rmSync(sourceDir, { recursive: true, force: true });
    }
    const runs = loadRuns(runsDir, clips, schedules, seeds);
    const opts = S.stepOptions({ ratio: RATIO });
    if (opts.maxFitRms !== TODAY) fail(`stepOptions' maxFitRms is ${opts.maxFitRms}, not ${TODAY}`);
    const lifted = { ...opts, maxFitRms: Infinity };
    const tw = S.arm.target.meta.widthPx;
    const th = S.arm.target.meta.heightPx;
    const centre = [(tw - 1) / 2, (th - 1) / 2];
    const scaleOf = (H) => apparentScale(H, centre[0], centre[1]);

    const stateRows = [];
    const eventRows = [];
    const counts = { states: 0, held: 0, repeats: 0, spanWrap: 0, equivalence: 0, events: {}, carries: 0, censored: 0 };
    for (const f of FORMS) counts.events[f.id] = { counted: 0, discordant: 0 };
    const registries = new Map();
    const sigs = new Map();
    const liftedCache = new Map();
    for (const R of runs) {
        const { clip, schedule, seed, run, file } = R;
        const n = clip.pts.length;
        const idx = timeline(run.frames, clip.pts);
        const stepMs = STEP_MS[schedule];
        const fw = clip.width;
        const liftedAt = (i, p, c) => {
            const key = stateKey([clip.name, i, p, c]);
            let r = liftedCache.get(key);
            if (!r) {
                r = S.trackFrame(clip.frames[i], S.track, p, c, lifted, null);
                r = { ok: r.ok, loss: r.ok ? null : r.loss, H: r.ok ? r.H : null, stats: r.stats };
                liftedCache.set(key, r);
            }
            return r;
        };
        const shippedAt = (i, p, c) => S.trackFrame(clip.frames[i], S.track, p, c, opts, null);
        const regKey = `${clip.name}|${schedule}`;
        const byFrame = new Map(run.steps.map((x) => [x.frame, x]));
        for (const { s, k, age } of runStates(R)) {
            counts.states++;
            if (age < 1) continue;
            counts.held++;
            const i = idx[k] % n;
            const previous = f64(s.Hprev);
            const current = f64(s.Hstart);
            const L = liftedAt(i, previous, current);
            const sL = L.ok ? scaleOf(L.H) : null;
            // The shipped step: the run's own on bench frames; re-run on the source frame otherwise.
            const shipped = frames === "bench" ? { ok: s.ok, loss: s.ok ? null : s.loss, H: s.ok ? f64(s.H) : null, stats: s.stats } : shippedAt(i, previous, current);
            if (frames === "bench") {
                const check = shippedAt(i, previous, current);
                const why = equivalenceRefusal(shipped, check);
                if (why) fail(`${file}: the shipped step at record ${k} does not reproduce the run's: ${why}`);
            }
            for (const eq of SHIPPED_EQUIVALENTS) {
                const why = equivalenceRefusal(shipped, formResult(eq, L, sL));
                if (why) fail(`${file}: record ${k}: the equivalence fails (${eq.id} on the lifted step is not the shipped step): ${why}`);
            }
            if ((s.extraSteps ?? 0) !== 0) fail(`${file}: record ${k}: a held step with extraSteps ${s.extraSteps}`);
            counts.equivalence++;
            const wrap = spanWrap(idx, k, n);
            if (wrap) counts.spanWrap++;
            // Wrap occurrences are deduplicated apart (Qodo on b1efcc7, finding 4), so a state's counted
            // occurrence is its first without a wrap, never hidden behind a wrap occurrence seen first.
            const regFor = wrap ? `${regKey}|wrap` : regKey;
            if (!registries.has(regFor)) registries.set(regFor, eventRegistry());
            const ev = registries.get(regFor)(stateKey([i, s.Hprev, s.Hstart]), `${clip.name}/${schedule}/s${seed}/k${k}`);
            const sig = JSON.stringify([shipped.ok, shipped.ok ? Array.from(shipped.H) : shipped.loss, L.ok, L.ok ? Array.from(L.H) : L.loss]);
            const rw = repeatRefusal(sigs, { ...ev, event: `${regKey}|${ev.event}` }, sig);
            if (rw) fail(`${file}: record ${k}: ${rw}`);
            if (ev.repeats) counts.repeats++;
            const geom = referenceGeometry(clip.ref ? clip.ref.rows[i] : null, fw);
            const liftedOut = armOut(L, clip, i, S.targetPoints, margin);
            const three = liftedOut.reference.cornerDistances ? (liftedOut.reference.cornerDistances[0] + liftedOut.reference.cornerDistances[1] + liftedOut.reference.cornerDistances[2]) / 3 : null;
            stateRows.push({
                clip: clip.name, schedule, seed, record: k, timelineIndex: idx[k], clipFrame: i, mediaTimeSeconds: run.frames[k].mediaTimeSeconds, age, spanWrap: wrap, event: ev.event, repeats: ev.repeats,
                shipped: { ok: shipped.ok, loss: shipped.ok ? null : shipped.loss, inliers: shipped.stats?.inliers ?? null, rms: shipped.stats?.rmsError ?? null },
                lifted: { ok: L.ok, loss: L.ok ? null : L.loss, inliers: L.stats?.inliers ?? null, rms: L.stats?.rmsError ?? null, s: sL, distance: liftedOut.reference.distance, threeCorner: three, beyondMargin: liftedOut.reference.beyondMargin },
                reference: geom,
            });
            if (ev.repeats) continue;
            for (const f of FORMS) {
                const fr = formResult(f, L, sL);
                counts.events[f.id].counted++;
                if (fr.ok === shipped.ok) continue;
                counts.events[f.id].discordant++;
                const direction = fr.ok ? "form-kept" : "shipped-kept";
                const need = stepsToLast(LASTING, age);
                const stepAt = direction === "form-kept" ? (j, p, c) => { const r = liftedAt(j, p, c); return formResult(f, r, r.ok ? scaleOf(r.H) : null); } : shippedAt;
                const kept = direction === "form-kept" ? fr : shipped;
                const c = carry({ times: clip.times, n, from: idx[k], extraSteps: s.extraSteps ?? 0, stepMs, acquireMs: ACQUIRE_MS[clip.name], need, previous: current, current: kept.H, stepAt });
                counts.carries++;
                if (c.outcome === "censored") counts.censored++;
                if (direction === "shipped-kept" && frames === "bench") {
                    // The shipped arm's carry is the run going on: each carried step the run's next record and its own step there.
                    c.steps.forEach((x, j) => {
                        const kr = k + 1 + j;
                        const sr = byFrame.get(kr);
                        if (idx[kr] !== x.k || !sr || sr.first || sr.ok !== x.r.ok || (sr.ok && !sameH(sr.H, x.r.H))) fail(`${file}: the shipped arm's carry from record ${k} is not the run at its step ${j + 1} (record ${kr})`);
                    });
                }
                const keptOut = armOut(kept, clip, i, S.targetPoints, margin);
                const steps = c.steps.map((x) => {
                    const o = armOut(x.r, clip, x.i, S.targetPoints, margin);
                    return { clipFrame: x.i, kept: o.kept, loss: o.loss, distance: o.reference.distance, cornerDistances: o.reference.cornerDistances ?? null, beyondMargin: o.reference.beyondMargin, reason: o.reference.reason };
                });
                eventRows.push({
                    form: f.id, clip: clip.name, schedule, seed, record: k, clipFrame: i, age, spanWrap: wrap, event: ev.event, direction,
                    paired: { distance: keptOut.reference.distance, cornerDistances: keptOut.reference.cornerDistances ?? null, beyondMargin: keptOut.reference.beyondMargin, reason: keptOut.reference.reason, rms: kept.stats?.rmsError ?? null, inliers: kept.stats?.inliers ?? null },
                    need, outcome: c.outcome, lostAt: c.at ?? null, loss: c.loss ?? null, censoredBy: c.reason ?? null, keptSteps: c.kept, steps,
                });
            }
        }
    }
    const head = {
        ...header("forms", { clips, params: { grossMargin: margin, seeds, schedules, forms: FORMS.map((f) => f.id), frames, sources, S_SWEEP, TODAY, targetCentre: centre }, trial, inputs: { runs: runsDir, files: Object.fromEntries(runs.map((R) => [R.file.split(/[\\/]/).pop(), createHash("sha256").update(JSON.stringify(R.run)).digest("hex")])) } }),
        kind: "290-stage1-forms",
        script290: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL) || null },
    };
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "states.jsonl"), [head, ...stateRows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    writeFileSync(join(out, "events.jsonl"), [head, ...eventRows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    const summary = { ...counts, stateRows: stateRows.length, eventRows: eventRows.length, seconds: (Date.now() - t0) / 1000 };
    writeFileSync(join(out, "forms-summary.json"), JSON.stringify({ header: head, summary }, null, 2));
    console.log(JSON.stringify({ label: head.label, states: counts.states, held: counts.held, equivalence: counts.equivalence, eventRows: eventRows.length, seconds: summary.seconds }));
}

// --- self-test ---------------------------------------------------------------------------------

function selfTest() {
    const fails = [];
    const T = (name, ok) => {
        if (!ok) fails.push(name);
    };
    // The forms, each both ways.
    T("F keeps at its limit and refuses above it", keeps({ form: "F", tau: 0.6 }, { rms: 0.6 }) && !keeps({ form: "F", tau: 0.6 }, { rms: 0.6000001 }));
    T("C1a's ρ is #92's", Math.abs(rho(0.5, 8) - 0.5 * Math.sqrt(16 / 8)) < 1e-15 && rho(1, 4) === Infinity);
    T("C1a keeps below τ on ρ, refuses above", keeps({ form: "C1a", tau: 0.6 }, { rms: 0.55, inliers: 40 }) && !keeps({ form: "C1a", tau: 0.6 }, { rms: 0.55, inliers: 10 }));
    const b = { form: "C1b", m: 11, lo: 0, hi: Infinity };
    T("C1b (bare minimum) refuses below m, keeps any RMS at or above it", !keeps(b, { rms: 0.1, inliers: 10 }) && keeps(b, { rms: 5, inliers: 11 }));
    const b2 = { form: "C1b", m: 14, lo: 0.6, hi: 0.8 };
    T("C1b (step) applies lo below m and hi at or above", keeps(b2, { rms: 0.6, inliers: 13 }) && !keeps(b2, { rms: 0.61, inliers: 13 }) && keeps(b2, { rms: 0.79, inliers: 14 }) && !keeps(b2, { rms: 0.81, inliers: 14 }));
    T("C1b in the grid is non-decreasing", FORMS.filter((f) => f.form === "C1b").every((f) => f.lo <= f.hi));
    const sS = { form: "S", tau: 0.5, gamma: 1 };
    T("S at the sweep's scale is F(τ)", keeps(sS, { rms: 0.5, s: S_SWEEP }) && !keeps(sS, { rms: 0.5001, s: S_SWEEP }));
    T("S loosens below the sweep's scale and tightens above it", keeps(sS, { rms: 0.6, s: 0.3 }) && !keeps(sS, { rms: 0.4, s: 0.9 }));
    let threw = false;
    try {
        keeps(sS, { rms: 0.1, s: NaN });
    } catch {
        threw = true;
    }
    T("S refuses to decide on a non-finite scale", threw);
    // The grid: today's value or its equivalent in every form.
    T("F's grid holds 0.6", FORMS.some((f) => f.form === "F" && f.tau === 0.6));
    T("C1a's grid holds 0.6 and #92's interval top 0.5991", FORMS.some((f) => f.form === "C1a" && f.tau === 0.6) && FORMS.some((f) => f.form === "C1a" && f.tau === 0.5991));
    T("C1b's grid holds steps with lo = 0.6 (today's below m)", FORMS.some((f) => f.form === "C1b" && f.lo === 0.6));
    T("S's grid holds τ = 0.6 (γ = 0 is F)", FORMS.some((f) => f.form === "S" && f.tau === 0.6));
    T("form ids are unique", new Set(FORMS.map((f) => f.id)).size === FORMS.length);
    T("the shipped form is F at 0.6", SHIPPED_FORM && SHIPPED_FORM.form === "F" && SHIPPED_FORM.tau === TODAY);
    T("three grid points are today's step", SHIPPED_EQUIVALENTS.length === 3 && SHIPPED_EQUIVALENTS.every((f) => responds(f) === "none"));
    const probe = [0.3, 0.55, 0.6, 0.61, 0.9].flatMap((rms) => [8, 11, 20, 60].flatMap((inliers) => [0.2, 0.45, 0.9].map((s) => ({ rms, inliers, s }))));
    T("the equivalents keep exactly what F at 0.6 keeps", SHIPPED_EQUIVALENTS.every((f) => probe.every((x) => keeps(f, x) === keeps(SHIPPED_FORM, x))));
    T("responds agrees with keeps on every grid point", FORMS.every((f) => {
        const r = responds(f);
        const more = probe.some((x) => keeps(f, x) && !keeps(SHIPPED_FORM, x));
        const less = probe.some((x) => !keeps(f, x) && keeps(SHIPPED_FORM, x));
        return r === "none" ? !more && !less : r === "refuse-only" ? !more : r === "keep-only" ? !less : true;
    }));
    T("responds: F below 0.6 and C1a at 0.6 are refuse-only, F above keep-only, C1b bare minimum both", responds({ form: "F", tau: 0.42 }) === "refuse-only" && responds({ form: "C1a", tau: 0.6 }) === "refuse-only" && responds({ form: "F", tau: 0.7 }) === "keep-only" && responds({ form: "C1b", m: 11, lo: 0, hi: Infinity }) === "both");
    // The apparent scale.
    const H = new Float64Array([0.45, 0, 10, 0, 0.45, 20, 0, 0, 1]);
    T("an affine 0.45 scale reads 0.45 anywhere", Math.abs(apparentScale(H, 3, 7) - 0.45) < 1e-15);
    const P = new Float64Array([0.5, 0.1, 10, -0.05, 0.4, 20, 0.0004, -0.0003, 1]);
    const num = (() => {
        const h = 1e-4;
        const pr = (x, y) => {
            const w = P[6] * x + P[7] * y + P[8];
            return [(P[0] * x + P[1] * y + P[2]) / w, (P[3] * x + P[4] * y + P[5]) / w];
        };
        const [ax, ay] = pr(100 + h, 200);
        const [bx, by] = pr(100 - h, 200);
        const [cx, cy] = pr(100, 200 + h);
        const [dx, dy] = pr(100, 200 - h);
        return Math.sqrt(Math.abs(((ax - bx) / (2 * h)) * ((cy - dy) / (2 * h)) - ((cx - dx) / (2 * h)) * ((ay - by) / (2 * h))));
    })();
    T("a projective scale matches central differences", Math.abs(apparentScale(P, 100, 200) - num) < 1e-7);
    T("a wrong evaluation point is seen", Math.abs(apparentScale(P, 300, 50) - num) > 1e-4);
    // The form's result and the equivalence.
    const okR = { ok: true, H: H, stats: { inliers: 30, rmsError: 0.65 } };
    T("a refusing form makes the shipped poor-fit loss with the same statistics", (() => {
        const r = formResult(SHIPPED_FORM, okR, 0.4);
        return !r.ok && r.loss === "poor-fit" && r.stats === okR.stats;
    })());
    T("a keeping form leaves the result as it is", formResult({ form: "F", tau: 0.7 }, okR, 0.4) === okR);
    T("a lifted loss passes through any form", formResult({ form: "F", tau: 9 }, { ok: false, loss: "too-few-patches", stats: {} }, null).loss === "too-few-patches");
    T("the equivalence passes the same result", equivalenceRefusal({ ok: false, loss: "poor-fit", stats: okR.stats }, formResult(SHIPPED_FORM, okR, 0.4)) === null);
    T("the equivalence refuses another verdict", equivalenceRefusal({ ok: true, H, stats: okR.stats }, formResult(SHIPPED_FORM, okR, 0.4)) !== null);
    T("the equivalence refuses another residual", equivalenceRefusal({ ok: true, H, stats: { inliers: 30, rmsError: 0.5 } }, { ok: true, H, stats: { inliers: 30, rmsError: 0.51 } }) !== null);
    T("the equivalence refuses another H", equivalenceRefusal({ ok: true, H, stats: okR.stats }, { ok: true, H: new Float64Array([...H].map((v, i) => (i === 2 ? v + 1e-12 : v))), stats: okR.stats }) !== null);
    T("the equivalence refuses another loss", equivalenceRefusal({ ok: false, loss: "too-few-patches", stats: {} }, { ok: false, loss: "poor-fit", stats: {} }) !== null);
    // The wrap rule on the input span.
    T("a span inside a loop does not wrap", !spanWrap([5, 6, 7], 2, 10));
    T("a span whose first record is in the loop before wraps", spanWrap([9, 10, 11], 2, 10) && spanWrap([8, 9, 10], 2, 10));
    // The reference geometry.
    const g = referenceGeometry({ status: "accepted", corners: [[10, 20], [110, 20], [110, 90], [10, 90]] }, 480);
    T("the reference's width is TL–TR and its right-edge distance is to the frame's last column", g.width === 100 && g.rightEdge === 369);
    T("a rejected reference frame has no geometry", referenceGeometry({ status: "touches-border" }, 480).width === null);
    T("cornerDistances is #278's", cornerDistances([[0, 0], [1, 0], [1, 1], [0, 1]], [[3, 4], [1, 0], [1, 1], [0, 1]])[0] === 5);
    if (fails.length) {
        console.error(`self-test: ${fails.length} failed\n${fails.join("\n")}`);
        process.exit(1);
    }
    console.log("self-test: passed");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const [mode] = process.argv.slice(2);
    if (mode === "--self-test") selfTest();
    else if (mode === "forms") await formsMode();
    else fail("mode: forms | --self-test");
}
