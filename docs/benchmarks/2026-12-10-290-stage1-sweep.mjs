/*
 *  2026-12-10-290-stage1-sweep.mjs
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
 * #290, M13's Stage 1, question 4: the residual limit's forms on #90's sweep, the synthetic
 * measurement behind today's limit. **No verdict here:** this file writes the sweep's rows and each
 * form's tally; what the tallies decide is the probe file's (`2026-12-10-290-m13-stage1-probe.md`).
 *
 *     node --experimental-transform-types docs/benchmarks/2026-12-10-290-stage1-sweep.mjs --out <dir> [--trial]
 *     node docs/benchmarks/2026-12-10-290-stage1-sweep.mjs --self-test
 *
 * The sweep is `ground-truth/tracking/track_frame_sweep.ts`'s, imported as it is (its `.js`
 * specifiers resolved to the `.ts` beside them, #92's hook): 137 predictions (`shippedSweepErrors`)
 * on both views of five renders, 1,370 steps, on two targets: **shipped**, the 48 patches of the
 * committed `examples/targets/pinball.wnft` (decoded as the module decodes it), and **m2**, the
 * fixture's 64 patches (`target`, M2's). Each step is run with the module's `SHIPPED_OPTIONS` and
 * `maxFitRms` lifted to `Infinity`; a step is **right** when the fit is within 0.5 px centre-RMS of
 * the truth (the module's rule) and **wrong** otherwise. A wrong fit is **gross** by #92's rule
 * (`grossBy92`: a `scale x1.1` or `scale x1.12` prediction and a centre error in [7.05, 9.45) px,
 * `2026-10-28-92-stage1-weighing.mjs`, `isGross`), and **other** otherwise. Beside it, a centre
 * error of 5 px or more (`GROSS_PX`) is tallied as `grossPxKept`, read by nothing.
 *
 * **Fatal checks before anything is written:**
 * - the equivalence: on every step of both targets, F at 0.6 applied to the lifted step reproduces
 *   the step run with `SHIPPED_OPTIONS` as they are: verdict, loss, inliers, residual and `H`;
 * - the record at 0.6: shipped 788 right and 0 wrong (`shippedSweep`, also re-run and compared),
 *   m2 787 right and 24 wrong, 8 of them gross and 16 other by #92's rule (#92's step 0 and its
 *   fatal check on the eight);
 * - the labels: one per prediction, 137, in `shippedSweepErrors`' order (checked against it).
 *
 * Writes `<out>/sweep.jsonl` (a header, then one row per target and step) and
 * `<out>/sweep-summary.json` (each form's tally per target: right kept, wrong kept, gross kept,
 * right refused).
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FORMS, SHIPPED_FORM, TODAY, apparentScale, formResult, equivalenceRefusal } from "./2026-12-10-290-stage1-forms.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_REL = "docs/benchmarks/2026-12-10-290-stage1-sweep.mjs";
export const GROSS_PX = 5;
export const RIGHT_PX = 0.5;
/** #92's step 0 at 0.6, the record this sweep must reproduce. */
export const RECORD = { shipped: { right: 788, wrong: 0 }, m2: { right: 787, wrong: 24 } };

function fail(why) {
    console.error(`290-stage1-sweep: ${why}`);
    process.exit(1);
}

/** The 137 predictions' labels, in `shippedSweepErrors`' order. */
export function predictionLabels() {
    const out = ["identity"];
    for (const d of [1, 2, 3, 4, 5, 6, 8]) for (let k = 0; k < 16; k++) out.push(`shift ${d} px at ${(k * 22.5).toFixed(1)}°`);
    for (const a of [1, 2, 3, 4, 5, 6]) out.push(`roll +${a}°`, `roll -${a}°`);
    for (const f of [1.02, 1.04, 1.06, 1.08, 1.1, 1.12]) out.push(`scale x${f}`, `scale x1/${f}`);
    return out;
}
/** #92's rule for the gross wrong fits (`isGross`): the label and the record's error window. */
export const grossBy92 = (label, error) => (label === "scale x1.1" || label === "scale x1.12") && error >= 7.05 && error < 9.45;

/** A step's class against the truth: right, gross or other (#92's rule), or refused. */
export function classify(ok, centreError, label) {
    if (!ok) return "refused";
    if (centreError < RIGHT_PX) return "right";
    return grossBy92(label, centreError) ? "gross" : "other";
}

/** Each form's tally on a target's rows. */
export function tally(rows) {
    const out = {};
    for (const f of FORMS) {
        const t = { rightKept: 0, wrongKept: 0, grossKept: 0, otherKept: 0, grossPxKept: 0, rightRefused: 0, grossRefused: 0, otherRefused: 0, liftedRefused: 0, maxRightRms: -Infinity, minGrossRms: Infinity };
        for (const r of rows) {
            if (!r.lifted.ok) {
                t.liftedRefused++;
                continue;
            }
            const kept = formResult(f, { ok: true, stats: { rmsError: r.lifted.rms, inliers: r.lifted.inliers } }, r.lifted.s).ok;
            const cls = classify(true, r.lifted.centreError, r.label);
            if (cls === "right") t.maxRightRms = Math.max(t.maxRightRms, r.lifted.rms);
            if (cls === "gross") t.minGrossRms = Math.min(t.minGrossRms, r.lifted.rms);
            if (cls === "right") kept ? t.rightKept++ : t.rightRefused++;
            else if (kept) {
                t.wrongKept++;
                cls === "gross" ? t.grossKept++ : t.otherKept++;
                if (r.lifted.centreError >= GROSS_PX) t.grossPxKept++;
            } else cls === "gross" ? t.grossRefused++ : t.otherRefused++;
        }
        out[f.id] = t;
    }
    return out;
}

function selfTest() {
    const fails = [];
    const T = (n, ok) => ok || fails.push(n);
    const L = predictionLabels();
    T("137 labels", L.length === 137 && new Set(L).size === 137);
    T("#92's rule needs the label", L.filter((l) => grossBy92(l, 8)).length === 2);
    T("#92's rule needs the window", grossBy92("scale x1.1", 7.05) && !grossBy92("scale x1.1", 7.0499) && !grossBy92("scale x1.12", 9.45));
    T("classify: right below 0.5 px", classify(true, 0.4999, "identity") === "right" && classify(true, 0.5, "identity") === "other");
    T("classify: gross by #92's rule only", classify(true, 8, "scale x1.1") === "gross" && classify(true, 8, "roll +6°") === "other");
    T("classify: a refused step is refused", classify(false, 0, "identity") === "refused");
    const row = (rms, inliers, err, label = "identity", ok = true) => ({ label, lifted: { ok, rms, inliers, s: 0.45, centreError: err } });
    const t = tally([row(0.3, 40, 0.1), row(0.65, 40, 0.2), row(0.5, 30, 8, "scale x1.1"), row(0.7, 30, 1), row(1, 1, 1, "identity", false)]);
    const f6 = t["F:0.6"];
    T("tally at F 0.6", f6.rightKept === 1 && f6.rightRefused === 1 && f6.wrongKept === 1 && f6.grossKept === 1 && f6.grossPxKept === 1 && f6.otherRefused === 1 && f6.liftedRefused === 1);
    const f7 = t["F:0.7"];
    T("tally at F 0.7 keeps more", f7.rightKept === 2 && f7.wrongKept === 2 && f7.grossKept === 1 && f7.otherKept === 1);
    T("tally: the largest right RMS and the smallest gross RMS", f7.maxRightRms === 0.65 && f7.minGrossRms === 0.5);
    T("the record is #92's step 0", RECORD.shipped.right === 788 && RECORD.shipped.wrong === 0 && RECORD.m2.right === 787 && RECORD.m2.wrong === 24);
    if (fails.length) {
        console.error(`self-test: ${fails.length} failed\n${fails.join("\n")}`);
        process.exit(1);
    }
    console.log("self-test: passed");
}

async function sweepMode() {
    const t0 = Date.now();
    const i = process.argv.indexOf("--out");
    const out = i > 0 ? process.argv[i + 1] : null;
    if (!out || out.startsWith("--")) fail("--out <dir> is required");
    const trial = process.argv.includes("--trial");
    const git = (...a) => execFileSync("git", a, { cwd: ROOT }).toString().trim();
    const clean = git("status", "--porcelain") === "";
    if (!trial && !clean) fail("the tree is not clean: commit first, or label the run --trial");
    registerHooks({
        resolve(specifier, context, next) {
            try {
                return next(specifier, context);
            } catch (e) {
                const fromTs = typeof context.parentURL === "string" && context.parentURL.endsWith(".ts");
                if (e && e.code === "ERR_MODULE_NOT_FOUND" && fromTs && specifier.endsWith(".js")) return next(`${specifier.slice(0, -3)}.ts`, context);
                throw e;
            }
        },
    });
    const load = (rel) => import(pathToFileURL(join(ROOT, rel)).href);
    const sw = await load("packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts");
    const tf = await load("packages/nft-tracker/src/tracking/track_frame.ts");
    const idx = await load("packages/nft-tracker/src/index.ts");
    const wf = await load("packages/nft-tracker/ground-truth/fixtures/warped_frames.ts");
    if (sw.SHIPPED_OPTIONS.maxFitRms !== TODAY) fail(`SHIPPED_OPTIONS.maxFitRms is ${sw.SHIPPED_OPTIONS.maxFitRms}, not ${TODAY}`);
    const wnft = readFileSync(join(ROOT, "examples/targets/pinball.wnft"));
    const decoded = idx.decode(new Uint8Array(wnft));
    if (!decoded.ok) fail(`pinball.wnft: ${decoded.error}`);
    // S's anchor: the clips' target (pinball.wnft) and the sweep's fixture must share a pixel unit, or 0.45 is not comparable.
    const meta = decoded.target.meta;
    if (meta.widthPx !== sw.image.width || meta.heightPx !== sw.image.height) fail(`pinball.wnft is ${meta.widthPx}x${meta.heightPx}, the sweep fixture ${sw.image.width}x${sw.image.height}: S's 0.45 is not comparable`);
    const targets = { shipped: tf.trackTarget(decoded.target.patches, decoded.target.pyramid.scaleStep), m2: sw.target };
    const errors = sw.shippedSweepErrors();
    const labels = predictionLabels();
    if (errors.length !== labels.length) fail(`${errors.length} predictions, ${labels.length} labels`);
    // The labels against the errors: identity, then shifts, rolls and scales by their own matrices.
    const near = (a, b) => Math.abs(a - b) < 1e-12;
    errors.forEach((E, k) => {
        const lab = labels[k];
        let m;
        if (lab === "identity") return void (sw.centreRms(E, wf.IDENTITY) === 0 || fail(`label ${k}`));
        if ((m = /^shift (\d) px at ([\d.]+)°$/.exec(lab))) {
            const a = (+m[2] * Math.PI) / 180;
            if (!near(E[2], +m[1] * Math.cos(a)) || !near(E[5], +m[1] * Math.sin(a))) fail(`label ${k} (${lab}) is not its prediction`);
        } else if ((m = /^roll ([+-])(\d)°$/.exec(lab))) {
            const a = ((m[1] === "+" ? 1 : -1) * +m[2] * Math.PI) / 180;
            if (!near(E[0], Math.cos(a)) || !near(E[3], Math.sin(a))) fail(`label ${k} (${lab}) is not its prediction`);
        } else if ((m = /^scale x(1\/)?([\d.]+)$/.exec(lab))) {
            const f = m[1] ? 1 / +m[2] : +m[2];
            if (!near(E[0], f) || !near(E[4], f) || E[1] !== 0) fail(`label ${k} (${lab}) is not its prediction`);
        } else fail(`label ${k}: ${lab}`);
    });
    const lifted = { ...sw.SHIPPED_OPTIONS, maxFitRms: Infinity };
    const centre = [(sw.image.width - 1) / 2, (sw.image.height - 1) / 2];
    const rows = [];
    const at06 = {};
    for (const [name, target] of Object.entries(targets)) {
        at06[name] = { right: 0, wrong: 0 };
        for (let seed = 1; seed <= 5; seed++) {
            const frames = sw.VIEWS.map((H) => wf.renderWarp(sw.image, H, { ...sw.RENDER, seed }));
            sw.VIEWS.forEach((H, v) => {
                errors.forEach((E, k) => {
                    const start = sw.about(E, H);
                    const shipped = tf.trackFrame(frames[v], target, null, start, sw.SHIPPED_OPTIONS, null);
                    const L = tf.trackFrame(frames[v], target, null, start, lifted, null);
                    const s = L.ok ? apparentScale(L.H, centre[0], centre[1]) : null;
                    const why = equivalenceRefusal(shipped, formResult(SHIPPED_FORM, L, s));
                    if (why) fail(`${name} seed ${seed} view ${v} prediction ${k}: the equivalence fails: ${why}`);
                    if (shipped.ok) sw.centreRms(shipped.H, H) < RIGHT_PX ? at06[name].right++ : at06[name].wrong++;
                    const err = L.ok ? sw.centreRms(L.H, H) : null;
                    rows.push({ target: name, seed, view: v, prediction: k, label: labels[k], shipped: { ok: shipped.ok, loss: shipped.ok ? null : shipped.loss }, lifted: { ok: L.ok, loss: L.ok ? null : L.loss, inliers: L.stats?.inliers ?? null, rms: L.stats?.rmsError ?? null, s, centreError: err, class: classify(L.ok, err, labels[k]) } });
                });
            });
        }
        if (name === "m2") {
            const wrong06 = rows.filter((r) => r.target === "m2" && r.shipped.ok && r.lifted.class !== "right");
            const g = wrong06.filter((r) => r.lifted.class === "gross").length;
            if (g !== 8 || wrong06.length - g !== 16) fail(`m2 at 0.6: ${g} gross and ${wrong06.length - g} other by #92's rule, not 8 and 16`);
        }
        if (at06[name].right !== RECORD[name].right || at06[name].wrong !== RECORD[name].wrong) fail(`${name} at 0.6: ${at06[name].right} right, ${at06[name].wrong} wrong; the record has ${RECORD[name].right} and ${RECORD[name].wrong}`);
    }
    const module = sw.shippedSweep();
    if (module.right.length !== at06.shipped.right || module.wrong.length !== at06.shipped.wrong) fail(`shippedSweep gives ${module.right.length}/${module.wrong.length}, this script ${at06.shipped.right}/${at06.shipped.wrong}`);
    const summary = { at06, steps: rows.length, tally: { shipped: tally(rows.filter((r) => r.target === "shipped")), m2: tally(rows.filter((r) => r.target === "m2")) }, seconds: (Date.now() - t0) / 1000 };
    const sha = (rel) => createHash("sha256").update(readFileSync(join(ROOT, rel))).digest("hex");
    const head = {
        kind: "290-stage1-sweep",
        trial,
        label: trial ? "TRIAL, not for registration" : null,
        script: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL) || null },
        head: git("rev-parse", "HEAD"),
        clean,
        inputs: Object.fromEntries(["packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts", "packages/nft-tracker/src/tracking/track_frame.ts", "examples/targets/pinball.wnft", "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm"].map((r) => [r, sha(r)])),
        parameters: { GROSS_PX, RIGHT_PX, RECORD, forms: FORMS.map((f) => f.id), targetCentre: centre },
        node: process.version,
        startedAt: new Date().toISOString(),
    };
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "sweep.jsonl"), [head, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    writeFileSync(join(out, "sweep-summary.json"), JSON.stringify({ header: head, summary }, null, 2));
    console.log(JSON.stringify({ label: head.label, at06, steps: rows.length, seconds: summary.seconds }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    if (process.argv[2] === "--self-test") selfTest();
    else await sweepMode();
}
