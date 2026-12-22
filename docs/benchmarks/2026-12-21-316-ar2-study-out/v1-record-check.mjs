/**
 * A copy of the study's `v1-report-check.mjs`, adapted to read its English record,
 * `../2026-12-21-316-ar2-study.md`, in place of the Italian original: every numeric table, and the
 * figures its prose quotes, computed again here from the saved rows (`out/fits.jsonl`,
 * `out/b2-rows.jsonl`, `out/b3-rows.jsonl`, `out/clips-steps.jsonl`, `out/a5-patches.jsonl`, which
 * are not committed: the record says how each is made) and compared with what the record says, cell
 * by cell. A number in the record that the rows do not give is printed as a difference, and the
 * script exits 1.
 *
 *     node --max-old-space-size=8192 docs/benchmarks/2026-12-21-316-ar2-study-out/v1-record-check.mjs
 *
 * Adapted from the original: the file it reads and the file it writes, the headings it looks for,
 * the number notation (a decimal point, a thousands comma), the row labels and the sentences. The
 * arithmetic is unchanged.
 *
 * How a row is compared: the numbers written in its cells, after its label cells, in order, against
 * the numbers computed here, each to the number of decimals the record prints.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pct, sortNum } from "./lib.mjs";
import { IMAGES, classEW, isLarge, loadFits, refitWithoutMisplaced, share1, tableShas, uOf } from "./a2-analyse.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const md = readFileSync(join(HERE, "..", "2026-12-21-316-ar2-study.md"), "utf8");
const lines = md.split("\n");
const jsonl = (file) => readFileSync(join(OUT, file), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

// --- reading the report ---------------------------------------------------------------------
/** The tables under `### Table n.`: each a list of rows, each row a list of cells, bold removed, the separator row dropped. */
function tablesUnder(n) {
    const start = lines.findIndex((l) => l.startsWith(`### Table ${n}.`));
    if (start < 0) throw new Error(`no Table ${n}`);
    let end = lines.findIndex((l, i) => i > start && l.startsWith("### "));
    if (end < 0) end = lines.length;
    const tables = [];
    let cur = null;
    for (let i = start + 1; i < end; i++) {
        const l = lines[i];
        if (!l.startsWith("|")) {
            cur = null;
            continue;
        }
        const cells = l.split("|").slice(1, -1).map((c) => c.trim().replace(/\*\*/g, ""));
        if (!cur) {
            cur = [];
            tables.push(cur);
        }
        if (!cells.every((c) => /^:?-+:?$/.test(c))) cur.push(cells);
    }
    return tables;
}
/** The numbers in a text, in the record's notation, each with the decimals it is printed to. */
function numbersIn(text) {
    const out = [];
    for (const m of text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) {
        const [whole, frac = ""] = m[0].split(".");
        out.push({ value: Number(`${whole.replace(/,/g, "")}${frac ? `.${frac}` : ""}`), decimals: frac.length, text: m[0] });
    }
    return out;
}
let checked = 0;
const differences = [];
/** Compares one row of the report (its cells after `labelCells`) with the expected numbers. */
function row(what, cells, labelCells, expected) {
    const got = numbersIn(cells.slice(labelCells).join(" ; "));
    const want = expected.flat(Infinity);
    if (got.length !== want.length) {
        differences.push(`${what}: the report has ${got.length} numbers (${got.map((g) => g.text).join(" ")}), the rows give ${want.length} (${want.join(" ")})`);
        return;
    }
    got.forEach((g, i) => {
        checked++;
        const tol = 0.5 * 10 ** -g.decimals + 1e-9;
        if (!(Math.abs(g.value - want[i]) <= tol)) differences.push(`${what}, number ${i + 1}: the report says ${g.text}, the rows give ${want[i]}`);
    });
}
const prose = md.slice(0, md.indexOf("\n## Tables")).replace(/\s+/g, " ");
/** A sentence of the prose with its figures computed here: it must be in the report as written. */
function says(sentence) {
    checked++;
    if (!prose.includes(sentence.replace(/\s+/g, " "))) differences.push(`the prose does not say: ${sentence}`);
}
const it = (n) => (Number.isInteger(n) && n >= 1000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : String(n));
const dec = (x, d) => x.toFixed(d);
const med = (v) => pct(sortNum(v), 0.5);

// --- the rows -------------------------------------------------------------------------------
const fits = await loadFits();
const shas = tableShas();
const ORDER = ["D", "D64", ...["G0", "G"].flatMap((k) => [25, 5, 1].flatMap((ff) => [0, 0.5, 1].map((c) => `${k}/${ff}/${c}`)))];
const first = {};
for (const image of IMAGES) {
    const seen = new Map();
    for (const arm of ORDER) {
        const s = shas[`${image}|${arm}`];
        if (!seen.has(s)) seen.set(s, arm);
        first[`${image}|${arm}`] = seen.get(s) === arm;
    }
}
const distinct = (r) => first[`${r.image}|${r.arm}`];
const large = fits.filter(isLarge);
const right = fits.filter((r) => r.cls === "right");
const D = (r) => r.arm === "D";
const any = () => true;
const E = (r) => classEW(r) === "E";
const W = (r) => classEW(r) === "W";
const ew = (rows) => [rows.filter(E).length, rows.filter(W).length];
const READINGS = [isLarge, (r) => r.cls === "large", (r) => r.clsSens === "large"];
const KIND = { partial: "partial", full: "full" };
const IMAGE = { pinball: "pinball", Alterra: "alterra", lake: "lake", flowers: "flowers", tower: "tower" };
const C = (r) => (r.hullAtt > 0 ? r.hull / r.hullAtt : 0);
const SIGNALS = { u: uOf, hull: (r) => -r.hull, inliers: (r) => -r.inliers, C: (r) => -C(r) };
/** B1's rule: the most refusing threshold that refuses at most floor(share x right fits) right fits; values above it are refused. */
const thresholdAt = (values, share) => {
    const v = [...values].sort((a, b) => b - a);
    return v[Math.min(v.length - 1, Math.floor(share * v.length))];
};
const refusedBy = (rows, sig, t) => rows.filter((r) => SIGNALS[sig](r) > t).length;
const GROUPS = [
    (r) => r.kind === "partial" && E(r),
    (r) => r.kind === "full" && E(r),
    (r) => r.kind === "partial" && W(r),
    (r) => r.kind === "full" && W(r),
];

// Table 1.
{
    const chatArms = ["D", "D64", "G0/5/0", "G0/5/1"];
    const pick = (r) => chatArms.includes(r.arm) && r.image !== "alterra";
    const cols = [large.filter((r) => pick(r) && r.kind === "partial"), large.filter((r) => pick(r) && r.kind === "full"), right.filter((r) => pick(r) && r.kind === "partial"), right.filter((r) => pick(r) && r.kind === "full")];
    const chat = { inliers: [9, 8, 21, 31], hull: [0.06, 0.36, 0.35, 0.57], share: [0.9, 0.62, 1, 1], rms: [0.33, 0.51, 0.2, 0.24], u: [3.09, 0.74, 0.28, 0.16] };
    const mine = { inliers: cols.map((c) => med(c.map((r) => r.inliers))), hull: cols.map((c) => med(c.map((r) => r.hull))), share: cols.map((c) => med(c.map(share1))), rms: cols.map((c) => med(c.map((r) => r.rms))), u: cols.map((c) => med(c.map(uOf))) };
    const [t] = tablesUnder(1);
    row("Table 1, fits, probe", t[1], 1, [130, 39, 1433, 413]);
    row("Table 1, fits, study", t[2], 1, cols.map((c) => c.length));
    ["inliers", "hull", "share", "rms", "u"].forEach((k, i) => row(`Table 1, ${k}`, t[3 + i], 1, chat[k].map((c, j) => [c, mine[k][j]])));
    says(`The same ${cols[0].length} and ${cols[1].length} large fits, the same ${cols[0].filter((r) => share1(r) >= 0.8).length} of ${cols[0].length} with at least 80% of the inliers within 1 px`);
    says(`\`u\` on the large fits of the partial views is ${dec(mine.u[0], 2)} px, not 3.09`);
}
// Table 2.
{
    const [t] = tablesUnder(2);
    const cells = (image, kind) => [D, any].flatMap((set) => READINGS.map((is) => ew(fits.filter((r) => set(r) && is(r) && (image === null || r.image === image) && (kind === null || r.kind === kind)))));
    let i = 1;
    for (const image of Object.keys(IMAGE)) for (const kind of ["partial", "full"]) {
        if (t[i][0] !== image || t[i][1] !== kind) differences.push(`Table 2, row ${i}: ${t[i][0]} ${t[i][1]}, expected ${image} ${kind}`);
        row(`Table 2, ${image} ${kind}`, t[i++], 2, cells(IMAGE[image], KIND[kind]));
    }
    row("Table 2, all partial", t[i++], 2, cells(null, "partial"));
    row("Table 2, all full", t[i++], 2, cells(null, "full"));
    row("Table 2, all both", t[i++], 2, cells(null, null));
    const dist = ew(large.filter(distinct));
    checked++;
    if (!md.replace(/\s+/g, " ").includes(`Counting identical tables once: ${it(dist[0])} / ${it(dist[1])}`)) differences.push(`Table 2's note: distinct tables give ${dist.join(" / ")}`);
}
// Table 3.
{
    const [t] = tablesUnder(3);
    const spec = [["full", 0.1], ["full", 0.2], ["full", 0.305], ["full", 0.45], ["full", 0.6], ["full", 1], ["partial", 0.45], ["partial", 0.8]];
    spec.forEach(([kind, scale], i) => {
        const cell = (set) => {
            const s = fits.filter((r) => set(r) && r.kind === kind && r.scale === scale);
            return [s.length, s.filter((r) => r.cls === "right").length, ew(s.filter(isLarge))];
        };
        row(`Table 3, ${kind} ${scale}`, t[i + 1], 1, [scale, cell(D), cell(any)]);
    });
}
// Table 4.
{
    const [a, b] = tablesUnder(4);
    ["G0/25", "G0/5", "G0/1", "G/25", "G/5", "G/1"].forEach((fam, i) => {
        const at = (c, cls) => large.filter((r) => r.arm === `${fam}/${c}` && r.kind === "partial" && cls(r)).length;
        row(`Table 4, ${fam}`, a[i + 1], 1, [at(0, E), at(0.5, E), at(1, E), at(0, W), at(0.5, W), at(1, W)]);
    });
    const groups = [(x) => /^G0?\/\d+\/0$/.test(x), (x) => /\/0\.5$/.test(x), (x) => /^G0?\/\d+\/1$/.test(x), (x) => x === "D", (x) => x === "D64"].map((is) => fits.filter((r) => r.kind === "partial" && is(r.arm) && distinct(r)));
    const bin = (g, lo, hi) => g.filter((r) => r.hull >= lo && r.hull < hi);
    const of = (g) => [g.filter(isLarge).length, g.length];
    row("Table 4, accepted fits", b[1], 1, groups.map((g) => g.length));
    row("Table 4, E / W", b[2], 1, groups.map((g) => ew(g.filter(isLarge))));
    row("Table 4, under 0.08", b[3], 1, groups.map((g) => bin(g, 0, 0.08).length));
    // The label cells of these rows hold numbers of their own (the bin's edges), so only the data cells are read.
    row("Table 4, under 0.04", b[4], 1, groups.map((g) => of(bin(g, 0, 0.04))));
    row("Table 4, 0,04-0,06", b[5], 1, groups.map((g) => of(bin(g, 0.04, 0.06))));
    row("Table 4, 0,06-0,08", b[6], 1, groups.map((g) => of(bin(g, 0.06, 0.08))));
    row("Table 4, from 0.30", b[7], 1, groups.map((g) => of(bin(g, 0.3, 2))));
    row("Table 4, hull with 8 inliers", b[8], 1, groups.map((g) => med(g.filter((r) => r.inliers === 8).map((r) => r.hull))));
    row("Table 4, large with 8 inliers", b[9], 1, groups.map((g) => of(g.filter((r) => r.inliers === 8))));
    row("Table 4, large with 14 or more", b[10], 1, groups.map((g) => g.filter((r) => r.inliers >= 14 && isLarge(r)).length));
    const fam = (c) => ["G0/25", "G0/5", "G0/1", "G/25", "G/5", "G/1"].map((f) => large.filter((r) => r.arm === `${f}/${c}` && r.kind === "partial" && E(r)).length);
    const wAll = ["G0/25", "G0/5", "G0/1", "G/25", "G/5", "G/1"].flatMap((f) => [0, 0.5, 1].map((c) => large.filter((r) => r.arm === `${f}/${c}` && r.kind === "partial" && W(r)).length));
    says(`The arm at \`sp48\` has from ${Math.min(...fam(1))} to ${Math.max(...fam(1))} E fits on the partial views; at c = 0 from ${Math.min(...fam(0))} to ${Math.max(...fam(0))}, at \`sp48\`/2 from ${Math.min(...fam(0.5))} to ${Math.max(...fam(0.5))}. The W stay between ${Math.min(...wAll)} and ${Math.max(...wAll)}.`);
    const h8 = groups.map((g) => med(g.filter((r) => r.inliers === 8).map((r) => r.hull)));
    says(`with 8 inliers, ${dec(h8[0], 3)} and ${dec(h8[1], 3)} against ${dec(h8[2], 3)}`);
    says(`No large fit has more than ${Math.max(...large.map((r) => r.inliers))} inliers,`);
    const partialBig = fits.filter((r) => r.kind === "partial" && r.hull >= 0.3 && isLarge(r)).length;
    if (partialBig !== 0) differences.push(`${partialBig} large fits on partial views have a hull of 0.30 or more`);
}
// Table 5.
const sub = (r) => (W(r) ? "W" : r.within1 === r.inliers ? "E0" : "E1");
{
    const [t] = tablesUnder(5);
    const largeAt = (e, scale) => e / scale >= 5 / 0.45 || e >= 5;
    const line = (sel, withRefit) => {
        const out = [sel.length, med(sel.map((r) => r.inliers)), med(sel.map((r) => r.hull)), med(sel.map((r) => r.e)), med(sel.map(uOf)), med(sel.map((r) => r.e / uOf(r)))];
        if (!withRefit) return out;
        const n = { right: 0, small: 0, large: 0, none: 0 };
        for (const r of sel) {
            const x = refitWithoutMisplaced(r);
            if (x.e === null) n.none++;
            else n[x.e < 0.5 ? "right" : largeAt(x.e, r.scale) ? "large" : "small"]++;
        }
        return [...out, n.right, n.small, n.large, n.none];
    };
    const sel = (set, cls, kind) => large.filter((r) => set(r) && sub(r) === cls && (kind === null || r.kind === kind));
    row("Table 5, E0 partial", t[1], 1, line(sel(any, "E0", "partial"), false));
    row("Table 5, E1 partial", t[2], 1, line(sel(any, "E1", "partial"), true));
    row("Table 5, E1 full", t[3], 1, line(sel(any, "E1", "full"), true));
    row("Table 5, W partial", t[4], 1, line(sel(any, "W", "partial"), true));
    row("Table 5, W full", t[5], 1, line(sel(any, "W", "full"), true));
    row("Table 5, D E1", t[6], 1, line(sel(D, "E1", null), true));
    row("Table 5, D W", t[7], 1, line(sel(D, "W", null), true));
    const e1 = sel(any, "E1", null);
    const after = { right: 0, small: 0, large: 0 };
    const es = [];
    for (const r of e1) {
        const x = refitWithoutMisplaced(r);
        es.push(x.e);
        after[x.e < 0.5 ? "right" : largeAt(x.e, r.scale) ? "large" : "small"]++;
    }
    says(`${e1.length} of the ${it(large.filter(E).length)} E fits have it`);
    says(`${after.right} become right, ${after.small} stay wrong but not large (${dec(med(es), 1)} px at the median), ${after.large} stay large`);
    const ratio = (rows) => med(rows.map((r) => r.e / uOf(r)));
    const lows = [ratio(sel(any, "E0", null)), ratio(e1), ratio(large.filter(W))];
    says(`\`e ÷ u\` is ${dec(ratio(right), 2)} on the right fits and between ${dec(Math.min(...lows), 1)} and ${dec(Math.max(...lows), 1)} on the large fits`);
    const ug = (rows) => med(rows.map((r) => r.ug));
    says(`multiplies one inlier's error by about ${Math.round(ug(large.filter(E)))}, against ${dec(ug(right.filter((r) => r.kind === "partial")), 1)} on the right fits of the partial views`);
}
// Table 6.
{
    const [a, b] = tablesUnder(6);
    const line = (sel) => {
        const c = [0, 0, 0, 0, 0];
        let near = 0;
        let far = 0;
        for (const r of sel) for (const o of r.inl) {
            if (o.cause > 0) c[o.cause]++;
            if (o.cause === 2) o.offLevel < 8 ? near++ : far++;
        }
        return { fits: sel.length, inliers: sel.reduce((s, r) => s + r.inliers, 0), mis: c[1] + c[2] + c[3] + c[4], c, near, far, any: sel.filter((r) => r.c2 > 0).length };
    };
    const full = (x) => [x.fits, x.inliers, x.mis, x.c[1], x.c[2], x.near, x.far, x.c[3], x.c[4], x.any];
    const dW = line(large.filter((r) => D(r) && W(r)));
    const dE = line(large.filter((r) => D(r) && E(r)));
    const aW = line(large.filter(W));
    const aE = line(large.filter(E));
    row("Table 6, D W", a[1], 1, full(dW));
    row("Table 6, D E", a[2], 1, full(dE));
    row("Table 6, all W", a[3], 1, full(aW));
    row("Table 6, all E", a[4], 1, full(aE));
    const spec = [["pinball", "partial"], ["pinball", "full"], ["alterra", "partial"], ["alterra", "full"], ["flowers", "partial"], ["tower", "partial"], ["tower", "full"]];
    spec.forEach(([image, kind], i) => {
        const x = line(large.filter((r) => W(r) && r.image === image && r.kind === kind));
        row(`Table 6, ${image} ${kind}`, b[i + 1], 1, [x.fits, x.mis, x.c[1], x.c[2], x.c[3], x.c[4]]);
    });
    for (const [image, kind] of [["lake", "partial"], ["lake", "full"], ["flowers", "full"]]) if (large.some((r) => W(r) && r.image === image && r.kind === kind)) differences.push(`Table 6 leaves out ${image} ${kind}, which has W fits`);
    says(`The W fits: ${it(aW.mis)} misplaced inliers in ${aW.fits} fits`);
    says(`(${aW.c[1]}), ${Math.round((100 * aW.c[2]) / aW.mis)}% are look-alikes (${aW.c[2]}), none is along an edge, half have none of the three causes (${aW.c[4]})`);
    if (aW.c[3] !== 0 || aE.c[3] !== 0) differences.push("an inlier is along an edge");
    const alt = line(large.filter((r) => W(r) && r.image === "alterra")).c[2];
    const frame = [];
    for (const r of large) if (W(r)) for (const o of r.inl) if (o.cause === 2) frame.push(o.dT);
    says(`${alt} of ${aW.c[2]}, at ${dec(med(frame), 1)} frame px from the true place`);
    const patches = jsonl("a5-patches.jsonl").filter((p) => p.arm === "D");
    const far = IMAGES.map((i) => patches.filter((p) => p.image === i && p.far >= 0.6).length);
    says(`from ${Math.min(...far)} to ${Math.max(...far)} patches per table of D have one, at a ZNCC of at least 0.6, between 8 and 32 px`);
    const withLook = large.filter((r) => D(r) && r.c2 > 0).length;
    says(`(it touches at most ${withLook} of the ${large.filter(D).length})`);
    says(`the look-alikes are ${Math.round((100 * aW.c[2]) / aW.mis)}% of the misplaced inliers of the W fits`);
}
// Table 7.
{
    const [a, b, c, d] = tablesUnder(7);
    const sets = { D: fits.filter(D), tutti: fits };
    const curve = (setName, sig, share) => {
        const S = sets[setName];
        const rr = S.filter((r) => r.cls === "right");
        const lg = S.filter(isLarge);
        const t = thresholdAt(rr.map(SIGNALS[sig]), share);
        return { t, rightRefused: refusedBy(rr, sig, t), rightTotal: rr.length, groups: GROUPS.map((is) => [refusedBy(lg.filter(is), sig, t), lg.filter(is).length]), large: [refusedBy(lg, sig, t), lg.length] };
    };
    const first1 = (x, shareShown, shownT) => [shareShown, shownT, x.rightRefused, x.rightTotal, x.groups, x.large];
    const later = (x, shareShown, shownT) => [shareShown, shownT, x.rightRefused, x.groups.map((g) => g[0]), x.large[0]];
    const u = (s, sh) => curve(s, "u", sh);
    row("Table 7, u D 0", a[1], 1, first1(u("D", 0), 0, u("D", 0).t));
    row("Table 7, u D 0.1%", a[2], 1, later(u("D", 0.001), 0.1, u("D", 0.001).t));
    row("Table 7, u D 1%", a[3], 1, later(u("D", 0.01), 1, u("D", 0.01).t));
    row("Table 7, u D 3%", a[4], 1, later(u("D", 0.03), 3, u("D", 0.03).t));
    row("Table 7, u all 0", a[5], 1, first1(u("tutti", 0), 0, u("tutti", 0).t));
    row("Table 7, u all 0.1%", a[6], 1, later(u("tutti", 0.001), 0.1, u("tutti", 0.001).t));
    row("Table 7, u all 1%", a[7], 1, later(u("tutti", 0.01), 1, u("tutti", 0.01).t));
    const h = (s, sh) => curve(s, "hull", sh);
    row("Table 7, hull D 0", a[8], 1, later(h("D", 0), 0, -h("D", 0).t));
    row("Table 7, hull D 1%", a[9], 1, later(h("D", 0.01), 1, -h("D", 0.01).t));
    row("Table 7, hull all 1%", a[10], 1, later(h("tutti", 0.01), 1, -h("tutti", 0.01).t));
    const inl = (n) => {
        const S = sets.D;
        const rr = S.filter((r) => r.cls === "right");
        const lg = S.filter(isLarge);
        const refused = (rows) => rows.filter((r) => r.inliers < n).length;
        return [(100 * refused(rr)) / rr.length, n, refused(rr), GROUPS.map((is) => refused(lg.filter(is))), refused(lg)];
    };
    row("Table 7, inliers D < 9", a[11], 1, inl(9));
    row("Table 7, inliers D < 11", a[12], 1, inl(11));
    const cc = (s, sh) => curve(s, "C", sh);
    row("Table 7, C D 1%", a[13], 1, later(cc("D", 0.01), 1, -cc("D", 0.01).t));
    row("Table 7, C all 1%", a[14], 1, later(cc("tutti", 0.01), 1, -cc("tutti", 0.01).t));
    Object.entries(IMAGE).forEach(([label, image], i) => {
        const cell = (setName) => {
            const S = sets[setName];
            const rr = S.filter((r) => r.cls === "right");
            const lg = S.filter((r) => isLarge(r) && r.image === image);
            const own = thresholdAt(rr.filter((r) => r.image === image).map(uOf), 0);
            const pooled = thresholdAt(rr.map(uOf), 0);
            return [own, refusedBy(lg, "u", own), refusedBy(lg, "u", pooled), lg.length];
        };
        if (b[i + 1][0] !== label) differences.push(`Table 7 per image, row ${i + 1}: ${b[i + 1][0]}`);
        row(`Table 7, per image ${label}`, b[i + 1], 1, [cell("D"), cell("tutti")]);
    });
    const P = fits.filter((r) => r.kind === "partial");
    [["right", P.filter((r) => r.cls === "right")], ["E", P.filter((r) => isLarge(r) && E(r))], ["W", P.filter((r) => isLarge(r) && W(r))]].forEach(([name, rows], i) => row(`Table 7, C beside the hull, ${name}`, c[i + 1], 1, [rows.length, med(rows.map((r) => r.hull)), med(rows.map((r) => r.hullAtt)), med(rows.map(C))]));
    ["3/4", "1/2", "1/3"].forEach((fraction, i) => {
        const rows = P.filter((r) => r.fraction === fraction);
        const rr = rows.filter((r) => r.cls === "right");
        const ee = rows.filter((r) => isLarge(r) && E(r));
        const pair = (sig) => [refusedBy(ee, sig, thresholdAt(rr.map(SIGNALS[sig]), 0)), refusedBy(ee, sig, thresholdAt(rr.map(SIGNALS[sig]), 0.01))];
        row(`Table 7, fraction ${fraction}`, d[i + 1], 1, [ee.length, pair("hull"), pair("C"), pair("u")]);
    });
    const uD0 = u("D", 0);
    const uD1 = u("D", 0.01);
    says(`it stops ${uD0.large[0]} of D's ${uD0.large[1]} large fits, and ${uD1.large[0]} when refusing 1% of the right ones`);
    says(`it stops ${uD0.large[0]} of D's ${uD0.large[1]} large fits; refusing 1% of them, ${uD1.large[0]}. On all the arms: ${u("tutti", 0).large[0]} and ${it(u("tutti", 0.01).large[0])} of ${it(u("tutti", 0).large[1])}. It does not touch the full W.`);
    if (uD0.groups[3][0] !== 0 || uD1.groups[3][0] !== 0) differences.push("u touches D's W fits on full views");
    says(`at 1%, ${h("D", 0.01).large[0]} and ${cc("D", 0.01).large[0]} of ${uD0.large[1]}`);
    const allRight = right.length;
    const under14 = right.filter((r) => r.inliers < 14).length;
    if (large.some((r) => r.inliers >= 14)) differences.push("a large fit has 14 inliers or more");
    says(`a minimum of 14 stops all the large fits and refuses ${Math.round((100 * under14) / allRight)}% of the right fits`);
    const own = IMAGES.map((image) => thresholdAt(sets.D.filter((r) => r.cls === "right" && r.image === image).map(uOf), 0));
    says(`from ${dec(Math.min(...own), 2)} to ${dec(Math.max(...own), 2)} px on D`);
    const third = P.filter((r) => r.fraction === "1/3");
    const rr3 = third.filter((r) => r.cls === "right");
    const e3 = third.filter((r) => isLarge(r) && E(r));
    says(`at 1%, it stops ${refusedBy(e3, "C", thresholdAt(rr3.map(SIGNALS.C), 0.01))} of ${e3.length} of them, and \`u\` ${refusedBy(e3, "u", thresholdAt(rr3.map(uOf), 0.01))}`);
}
// The classes and the counts in the prose.
{
    const d = large.filter(D);
    const k = (rows, kind) => ew(rows.filter((r) => r.kind === kind));
    says(`They are ${d.filter(E).length} of D's ${d.length} large fits and ${it(large.filter(E).length)} of the ${it(large.length)} of all the arms`);
    says(`**D:** ${d.filter(E).length} E and ${d.filter(W).length} W. On the partial views ${k(d, "partial").join(" and ")}, on the full ones ${k(d, "full").join(" and ")}.`);
    says(`**All 20 arms:** ${it(large.filter(E).length)} E and ${large.filter(W).length} W. On the partial ones ${k(large, "partial").join(" and ")}, on the full ones ${k(large, "full").join(" and ")}.`);
    says(`The accepted fits are ${it(fits.length)}`);
    const dPartW = d.filter((r) => W(r) && r.kind === "partial");
    if (!dPartW.every((r) => r.image === "alterra")) differences.push("D's W fits on partial views are not all Alterra's");
    says(`D's ${dPartW.length} partial W are Alterra's, and ${d.filter((r) => W(r) && r.kind === "full" && r.image === "pinball" && r.scale === 0.1).length} of the ${d.filter((r) => W(r) && r.kind === "full").length} full W are pinball's at 0.10.`);
    const eD = d.filter((r) => E(r) && r.kind === "partial" && r.eIn !== null);
    const partRight = right.filter((r) => r.kind === "partial" && r.eIn !== null);
    says(`on D it is off by ${dec(med(eD.map((r) => r.eIn)), 1)} px, against ${dec(med(eD.map((r) => r.e)), 1)} on the whole target. The right fits are off by ${dec(med(partRight.map((r) => r.eIn)), 2)} px.`);
    says(`su D, ${eD.filter((r) => r.eIn < 2).length} fit E su ${eD.length}`.replace(/^su D, /, "") === "" ? "" : `the clips do not show the regime that \`u\` refuses`);
    const summary = JSON.parse(readFileSync(join(OUT, "extract-summary.json"), "utf8"));
    if (summary.steps !== 822000 || summary.differences !== 0 || summary.rowsSha256 !== summary.devRowsSha256) differences.push("the extraction's summary does not say 822,000 steps and no difference");
    const checkText = readFileSync(join(OUT, "check.txt"), "utf8");
    if ((checkText.match(/\| equal$/gm) ?? []).length !== 100) differences.push("check.txt does not hold 100 equal lines");
}
// Table 8 and the prose on #92.
{
    const rows = jsonl("b3-rows.jsonl");
    const u3 = (r) => (r.u === null ? Infinity : r.u);
    const [t] = tablesUnder(8);
    const spec = [["pinball", 0.1], ["pinball", 0.2], ["pinball", 0.305], ["pinball", 0.45], ["alterra", 0.305], ["alterra", 0.45], ["lake", 0.45]];
    const tOf = (image) => Math.max(...rows.filter((r) => r.image === image && r.cls === "right").map(u3));
    spec.forEach(([image, scale], i) => {
        const S = rows.filter((r) => r.image === image && r.scale === scale);
        const rr = S.filter((r) => r.cls === "right");
        const ls = S.filter((r) => r.clsSens === "large");
        const lp = S.filter((r) => r.cls === "large");
        const tt = tOf(image);
        row(`Table 8, ${image} ${scale}`, t[i + 1], 1, [tt, scale, rr.length, ls.length, lp.length, rr.filter((r) => r.rms > 0.6).length, ls.filter((r) => r.rms <= 0.6).length, lp.filter((r) => r.rms <= 0.6).length, rr.filter((r) => u3(r) > tt).length, ls.filter((r) => u3(r) <= tt).length, lp.filter((r) => u3(r) <= tt).length]);
    });
    const rr = rows.filter((r) => r.cls === "right");
    says(`the limit already refuses ${rr.filter((r) => r.rms > 0.6).length} of ${it(rr.length)}`);
    const pin = rows.filter((r) => r.image === "pinball");
    const tp = tOf("pinball");
    says(`it keeps ${pin.filter((r) => r.clsSens === "large" && u3(r) <= tp).length} large fit of the sensitivity reading and ${pin.filter((r) => r.cls === "large" && u3(r) <= tp).length} of the primary one, against today's ${pin.filter((r) => r.cls === "large" && r.rms <= 0.6).length}`);
    const alt = rows.filter((r) => r.image === "alterra");
    const ta = tOf("alterra");
    if (alt.some((r) => (r.cls === "large" || r.clsSens === "large") && u3(r) <= ta)) differences.push("u alone does not separate on Alterra");
    const tAll = Math.max(...rr.map(u3));
    checked++;
    const note = `With a single value for all the targets (${dec(tAll, 3)}): ${rows.filter((r) => r.clsSens === "large" && u3(r) <= tAll).length} large fit of the sensitivity reading kept and ${rows.filter((r) => r.cls === "large" && u3(r) <= tAll).length} of the primary one, against today's ${rows.filter((r) => r.clsSens === "large" && r.rms <= 0.6).length} and ${rows.filter((r) => r.cls === "large" && r.rms <= 0.6).length}`;
    if (!md.replace(/\s+/g, " ").includes(note)) differences.push(`Table 8's note should read: ${note}`);
}
// Table 9 and the prose on B2.
{
    const rows = jsonl("b2-rows.jsonl");
    const lg = (r) => r.cls === "large" || r.clsSens === "large";
    const cls = (r) => (r.cls === "right" ? "right" : lg(r) ? (r.within1 / r.inliers >= 0.8 ? "E" : "W") : "small");
    const largeAt = (e, scale) => e / scale >= 5 / 0.45 || e >= 5;
    const [a, b] = tablesUnder(9);
    ["E", "W", "right", "small"].forEach((c, i) => {
        const s = rows.filter((r) => cls(r) === c && r.eR !== null && r.eR !== undefined);
        const eH = sortNum(s.map((r) => r.e));
        const eR = sortNum(s.map((r) => r.eR));
        row(`Table 9, ${c}`, a[i + 1], 1, [rows.filter((r) => cls(r) === c).length, pct(eH, 0.5), pct(eH, 0.9), pct(eR, 0.5), pct(eR, 0.9), s.filter((r) => r.eR < r.e).length, s.filter((r) => r.eR < 0.5).length, s.filter((r) => largeAt(r.eR, r.scale)).length]);
    });
    ["eR", "eR90", "eR110"].forEach((key, i) => {
        const e = rows.filter((r) => cls(r) === "E" && r[key] !== null && r[key] !== undefined);
        const g = rows.filter((r) => cls(r) === "right" && r[key] !== null && r[key] !== undefined);
        const es = sortNum(e.map((r) => r[key]));
        const gs = sortNum(g.map((r) => r[key]));
        row(`Table 9, ${key}`, b[i + 1], 1, [pct(es, 0.5), e.filter((r) => r[key] < 0.5).length, e.filter((r) => largeAt(r[key], r.scale)).length, pct(gs, 0.5), pct(gs, 0.9), g.filter((r) => r[key] < 0.5).length, g.filter((r) => largeAt(r[key], r.scale)).length]);
    });
    const E2 = rows.filter((r) => cls(r) === "E");
    const R2 = rows.filter((r) => cls(r) === "right");
    says(`${rows.filter(lg).length} large fits, so the comparison can be read`);
    says(`brings the E fits' error from ${dec(med(E2.map((r) => r.e)), 1)} to ${dec(med(E2.map((r) => r.eR)), 1)} px. It makes ${E2.filter((r) => r.eR < 0.5).length} of ${E2.length} right, and takes ${R2.filter((r) => !(r.eR < 0.5)).length} fits from the ${it(R2.length)} right ones`);
    says(`${R2.filter((r) => largeAt(r.eR90, r.scale)).length} or ${R2.filter((r) => largeAt(r.eR110, r.scale)).length} right fits become large`);
    const shares = [R2.filter((r) => largeAt(r.eR90, r.scale)).length, R2.filter((r) => largeAt(r.eR110, r.scale)).length].map((n) => Math.round((100 * n) / R2.length));
    says(`it makes from ${Math.min(...shares)}% to ${Math.max(...shares)}% of the right fits large; with the true \`f\` it makes only ${E2.filter((r) => r.eR < 0.5).length} of the ${E2.length} E right`);
}
// Table 10 and the prose on the clips.
{
    const steps = jsonl("clips-steps.jsonl");
    const summary = JSON.parse(readFileSync(join(OUT, "clips-summary.json"), "utf8"));
    const [t] = tablesUnder(10);
    const clips = ["pinball-edge.mp4", "pinball-distance.mp4", "pinball-fast.mp4"];
    const S = clips.map((c) => steps.filter((s) => s.clip === c && s.loop >= 1 && s.loop <= 4));
    const v = (k) => S.map((s) => sortNum(s.map(k)));
    const uC = (s) => (s.u === null ? Infinity : s.u);
    row("Table 10, frame per loop", t[1], 1, clips.map((c) => summary.clips.find((x) => x.clip === c).framesPerLoop));
    row("Table 10, accepted steps", t[2], 1, S.map((s) => s.length));
    row("Table 10, inlier", t[3], 1, v((s) => s.inliers).map((x) => [x[0], pct(x, 0.05), pct(x, 0.5)]));
    row("Table 10, hull", t[4], 1, v((s) => s.hull).map((x) => [x[0], pct(x, 0.05), pct(x, 0.5)]));
    row("Table 10, u", t[5], 1, v(uC).map((x) => [pct(x, 0.5), pct(x, 0.99), x[x.length - 1]]));
    row("Table 10, scale", t[6], 1, v((s) => s.scale).map((x) => [x[0], x[x.length - 1]]));
    row("Table 10, attempted patches", t[7], 1, v((s) => s.attempted).map((x) => x[0]));
    // The label cells of the last two rows hold a number of their own, checked apart.
    const all = fits.filter((r) => r.cls === "right");
    const t1 = thresholdAt(all.map(uOf), 0.01);
    if (!t[8][0].includes(dec(t1, 3))) differences.push(`Table 10's u row names ${t[8][0]}, B1's 1% value over all arms is ${dec(t1, 3)}`);
    row("Table 10, u above B1's value", t[8], 1, S.map((s) => s.filter((x) => uC(x) > t1).length));
    row("Table 10, fewer than 14 inliers", t[9], 1, S.map((s) => s.filter((x) => x.inliers < 14).length));
    const minI = v((s) => s.inliers).map((x) => x[0]);
    const maxU = v(uC).map((x) => x[x.length - 1]);
    says(`Minimum inliers ${minI[0]}, ${minI[1]} and ${minI[2]}; maximum \`u\` ${dec(maxU[0], 2)}, ${dec(maxU[1], 2)} and ${dec(maxU[2], 2)} px.`);
    says(`no divergence on ${it(summary.clips.reduce((s, c) => s + c.stepsRun, 0))} steps`);
    const att = S.flatMap((s) => s.map((x) => x.attempted));
    if (Math.min(...att) !== 47 || Math.max(...att) !== 48) differences.push(`the clips' attempted patches run from ${Math.min(...att)} to ${Math.max(...att)}`);
    const tD0 = thresholdAt(fits.filter((r) => D(r) && r.cls === "right").map(uOf), 0.01);
    if (S.some((s) => s.some((x) => uC(x) > Math.min(t1, tD0)))) differences.push("a clip step is above one of B1's values");
}

const text = [`${checked} figures of 2026-12-21-316-ar2-study.md computed again from the saved rows.`, differences.length ? `${differences.length} DIFFERENCE(S):` : "No difference.", ...differences].join("\n") + "\n";
writeFileSync(join(OUT, "v1-record-check.txt"), text);
console.log(text);
if (differences.length) process.exit(1);
