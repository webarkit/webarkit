/**
 * Part A's readings, from `out/fits.jsonl` alone (and `dev.txt` for the tables' hashes). Refuses to
 * run unless the extraction's fatal check passed. Writes `out/a2-partA.txt`.
 *
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a2-analyse.mjs
 */

import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pct, refitHomography, rmsBetween, sortNum } from "./lib.mjs";

/** The images' sizes (the tool's `IMAGES`), and #306's grid on each: the centres of an 8 x 8 grid, target px. */
export const SIZES = {
    pinball: [512, 640],
    alterra: [640, 480],
    lake: [640, 480],
    flowers: [640, 480],
    tower: [480, 640],
};
export const gridOf = (image) => {
    const [w, h] = SIZES[image];
    return Array.from({ length: 64 }, (_, k) => [
        (((k % 8) + 0.5) / 8) * w - 0.5,
        ((Math.floor(k / 8) + 0.5) / 8) * h - 0.5,
    ]);
};
/**
 * The addition of 2026-12-22: a large fit's homography fitted again, by weighted least squares
 * with the fit's own weights, on the inliers within 1 px of the truth only. Returns the new grid
 * error, or null when fewer than 4 inliers are left or the refit is singular; `kept` is how many.
 */
export function refitWithoutMisplaced(r) {
    const n = r.inl.length;
    const src = new Float64Array(2 * n);
    const dst = new Float64Array(2 * n);
    const w = new Float64Array(n);
    let kept = 0;
    r.inl.forEach((o, i) => {
        src[2 * i] = o.sx;
        src[2 * i + 1] = o.sy;
        dst[2 * i] = o.dx;
        dst[2 * i + 1] = o.dy;
        w[i] = o.dT <= 1 ? o.wt : 0;
        if (o.dT <= 1) kept++;
    });
    const grid = gridOf(r.image);
    const eAgain = rmsBetween(grid, r.H, r.Htrue);
    if (!(Math.abs(eAgain - r.e) <= 1e-9 * (1 + r.e)))
        throw new Error(
            `a saved fit's error does not come back from its saved homographies: ${eAgain} against ${r.e}`,
        );
    if (kept < 4) return { e: null, kept };
    const H2 = refitHomography(r.H, src, dst, w);
    return { e: H2 ? rmsBetween(grid, H2, r.Htrue) : null, kept };
}

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const summary = JSON.parse(readFileSync(join(OUT, "extract-summary.json"), "utf8"));
if (summary.differences !== 0 || summary.rowsSha256 !== summary.devRowsSha256)
    throw new Error("the extraction's fatal check did not pass: no reading");

export async function loadFits(path = join(OUT, "fits.jsonl")) {
    const fits = [];
    const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
    for await (const line of rl) if (line) fits.push(JSON.parse(line));
    return fits;
}
/** The tables' hashes from dev.txt: `image|arm` -> sha. Arms that share a hash on an image track the same table there. */
export function tableShas() {
    const out = {};
    let image = null;
    for (const line of readFileSync(
        join(WT, "docs/benchmarks/2026-12-21-313-out/dev.txt"),
        "utf8",
    ).split("\n")) {
        const h = /^(\w+): grid /.exec(line);
        if (h) image = h[1];
        const m = /^ {2}(\S+): (\d+) patches, .* ([0-9a-f]{64})$/.exec(line);
        if (m && image) out[`${image}|${m[1]}`] = m[3];
    }
    return out;
}

export const IMAGES = ["pinball", "alterra", "lake", "flowers", "tower"];
export const isLarge = (r) => r.cls === "large" || r.clsSens === "large";
export const share1 = (r) => r.within1 / r.inliers;
/** The fixed classes: E, at least 80% of the inliers within 1 frame px of the truth; W, every other large fit. */
export const classEW = (r) => (share1(r) >= 0.8 ? "E" : "W");
export const uOf = (r) => (r.u === null || r.u === undefined ? Infinity : r.u);
const med = (v) => pct(sortNum(v), 0.5);
const f = (x, d = 2) =>
    x === undefined || x === null || Number.isNaN(x) ? "-" : x === Infinity ? "inf" : x.toFixed(d);

function table(title, head, rows) {
    const all = [head, ...rows].map((l) => l.map((x) => String(x)));
    const width = all[0].map((_, i) => Math.max(...all.map((l) => (l[i] ?? "").length)));
    return [
        "",
        `== ${title} ==`,
        ...all.map((l) =>
            l.map((x, i) => (i === 0 ? x.padEnd(width[i]) : x.padStart(width[i]))).join("  "),
        ),
    ];
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/a2-analyse.mjs")) {
    const fits = await loadFits();
    const shas = tableShas();
    const L = [];
    L.push(
        `Part A, read from out/fits.jsonl: ${fits.length} accepted fits of ${summary.steps} steps. Extraction: rows SHA-256 ${summary.rowsSha256} = dev.txt's, ${summary.differences} differences in the counts; worktree head ${summary.head}; node ${summary.node}.`,
    );
    L.push(
        "Classes fixed beforehand (00-definizioni-fissate.md). large = large in at least one reading unless a column says primary or sensitivity. E: >= 80% of the inliers within 1 frame px of the truth; W: every other large fit.",
    );
    L.push(
        '"distinct tables": an image\'s arms that share a tableSha track the same table on the same frames and give the same fits; they are counted once, under the first arm of DEV_ARMS that has that table.',
    );

    // Arms kept when identical tables are counted once.
    const ARMS = [...new Set(fits.map((r) => r.arm))];
    const order = [
        "D",
        "D64",
        ...["G0", "G"].flatMap((k) =>
            [25, 5, 1].flatMap((ff) => [0, 0.5, 1].map((c) => `${k}/${ff}/${c}`)),
        ),
    ];
    if (ARMS.length !== 20 || order.some((a) => !ARMS.includes(a)))
        throw new Error(`arms: ${ARMS.join()}`);
    const first = {};
    for (const image of IMAGES) {
        const seen = new Map();
        for (const arm of order) {
            const s = shas[`${image}|${arm}`];
            if (!s) throw new Error(`no tableSha for ${image} ${arm}`);
            if (!seen.has(s)) seen.set(s, arm);
            first[`${image}|${arm}`] = seen.get(s) === arm;
        }
    }
    const distinct = (r) => first[`${r.image}|${r.arm}`];
    L.push(
        `distinct tables per image: ${IMAGES.map((i) => `${i} ${order.filter((a) => first[`${i}|${a}`]).length}`).join(", ")} of 20.`,
    );

    const SETS = [
        ["D alone", (r) => r.arm === "D"],
        ["all 20 arms", () => true],
        ["distinct tables", distinct],
    ];
    const large = fits.filter(isLarge);
    const right = fits.filter((r) => r.cls === "right");

    // 1. The chat probe's table, by this study's code.
    const column = (rows) => [
        rows.length,
        f(med(rows.map((r) => r.inliers)), 0),
        f(med(rows.map((r) => r.hull))),
        f(med(rows.map(share1))),
        f(med(rows.map((r) => r.rms))),
        f(med(rows.map(uOf))),
    ];
    const four = (pick) => {
        const cols = [
            large.filter((r) => pick(r) && r.kind === "partial"),
            large.filter((r) => pick(r) && r.kind === "full"),
            right.filter((r) => pick(r) && r.kind === "partial"),
            right.filter((r) => pick(r) && r.kind === "full"),
        ].map(column);
        return [
            "fits",
            "inliers, median",
            "inliers' hull / target's area, median",
            "share of inliers within 1 px of the truth, median",
            "the fit's RMS, median, px",
            "u, median, px",
        ].map((name, i) => [name, ...cols.map((c) => c[i])]);
    };
    const head4 = ["", "large, partial", "large, full", "right, partial", "right, full"];
    const chatArms = ["D", "D64", "G0/5/0", "G0/5/1"];
    const chatPick = (r) => chatArms.includes(r.arm) && r.image !== "alterra";
    L.push(
        ...table(
            "1a. The chat probe's subset (arms D, D64, G0/5/0, G0/5/1; pinball, lake, flowers, tower), every right fit, not a sample",
            head4,
            four(chatPick),
        ),
    );
    const chatE = large.filter((r) => chatPick(r) && r.kind === "partial");
    L.push(
        `  of those ${chatE.length} large fits on partial views, ${chatE.filter((r) => share1(r) >= 0.8).length} have at least 80% of the inliers within 1 px of the truth (the chat: 122 of 130).`,
    );
    L.push(
        `  the chat's counts were 130 large partial and 39 large full (169), and a 5% sample of 1,433 and 413 right fits.`,
    );
    for (const [name, pick] of SETS)
        L.push(...table(`1b. The same table, ${name}, the five images`, head4, four(pick)));

    // 2. E and W.
    const READINGS = [
        ["either", isLarge],
        ["primary", (r) => r.cls === "large"],
        ["sensitivity", (r) => r.clsSens === "large"],
    ];
    const ew = (rows) =>
        `${rows.filter((r) => classEW(r) === "E").length} / ${rows.filter((r) => classEW(r) === "W").length}`;
    for (const [name, pick] of SETS) {
        const rows = [];
        for (const image of [...IMAGES, "all"])
            for (const kind of ["partial", "full", "both"]) {
                const sel = fits.filter(
                    (r) =>
                        pick(r) &&
                        (image === "all" || r.image === image) &&
                        (kind === "both" || r.kind === kind),
                );
                rows.push([
                    image,
                    kind,
                    sel.length,
                    sel.filter((r) => r.cls === "right").length,
                    ...READINGS.map(([, is]) => ew(sel.filter(is))),
                ]);
            }
        L.push(
            ...table(
                `2a. E / W among the large fits, per image and kind of view, ${name}`,
                ["image", "kind", "accepted", "right", ...READINGS.map(([n]) => `E / W, ${n}`)],
                rows,
            ),
        );
    }
    for (const [name, pick] of SETS) {
        const rows = [];
        for (const kind of ["full", "partial"])
            for (const scale of [
                ...new Set(fits.filter((r) => r.kind === kind).map((r) => r.scale)),
            ].sort((a, b) => a - b)) {
                const sel = fits.filter((r) => pick(r) && r.kind === kind && r.scale === scale);
                rows.push([
                    kind,
                    scale,
                    sel.length,
                    sel.filter((r) => r.cls === "right").length,
                    ...READINGS.map(([, is]) => ew(sel.filter(is))),
                ]);
            }
        L.push(
            ...table(
                `2b. E / W among the large fits, per kind of view and scale, ${name}`,
                ["kind", "scale", "accepted", "right", ...READINGS.map(([n]) => `E / W, ${n}`)],
                rows,
            ),
        );
    }
    {
        const rows = [];
        for (const kind of ["partial"])
            for (const fraction of ["3/4", "1/2", "1/3"])
                for (const scale of [0.45, 0.8]) {
                    for (const [name, pick] of SETS) {
                        const sel = fits.filter(
                            (r) =>
                                pick(r) &&
                                r.kind === kind &&
                                r.fraction === fraction &&
                                r.scale === scale,
                        );
                        rows.push([
                            name,
                            fraction,
                            scale,
                            sel.length,
                            sel.filter((r) => r.cls === "right").length,
                            ...READINGS.map(([, is]) => ew(sel.filter(is))),
                        ]);
                    }
                }
        L.push(
            ...table(
                "2c. Partial views: E / W per visible fraction and scale",
                [
                    "set",
                    "fraction",
                    "scale",
                    "accepted",
                    "right",
                    ...READINGS.map(([n]) => `E / W, ${n}`),
                ],
                rows,
            ),
        );
    }
    {
        const rows = order.map((arm) => {
            const sel = fits.filter((r) => r.arm === arm);
            const per = (kind) => ew(sel.filter((r) => isLarge(r) && r.kind === kind));
            return [
                arm,
                sel.length,
                sel.filter((r) => r.cls === "large").length,
                sel.filter((r) => r.clsSens === "large").length,
                per("partial"),
                per("full"),
                IMAGES.map((i) => ew(sel.filter((r) => isLarge(r) && r.image === i))).join("   "),
            ];
        });
        L.push(
            ...table(
                "2d. Per arm, the five images together: accepted, large in each reading, and E / W (either reading) on partial and full views, then per image (pinball, alterra, lake, flowers, tower)",
                [
                    "arm",
                    "accepted",
                    "large, primary",
                    "large, sensitivity",
                    "E / W, partial",
                    "E / W, full",
                    "E / W per image",
                ],
                rows,
            ),
        );
    }
    {
        const family = (label) =>
            label === "identity"
                ? "identity"
                : label.startsWith("shift")
                  ? `shift ${label.split(" ")[1]} px`
                  : label.startsWith("roll")
                    ? "roll"
                    : label.startsWith("scale x1/")
                      ? "scale down (prediction too small)"
                      : "scale up (prediction too large)";
        const fams = [
            "identity",
            ...[1, 2, 3, 4, 5, 6, 8].map((d) => `shift ${d} px`),
            "roll",
            "scale up (prediction too large)",
            "scale down (prediction too small)",
        ];
        const rows = fams.map((fam) => {
            const sel = fits.filter((r) => family(r.label) === fam);
            const lg = sel.filter(isLarge);
            const part = (kind, cls) =>
                lg.filter((r) => r.kind === kind && classEW(r) === cls).length;
            return [
                fam,
                sel.length,
                sel.filter((r) => r.cls === "right").length,
                part("partial", "E"),
                part("partial", "W"),
                part("full", "E"),
                part("full", "W"),
            ];
        });
        L.push(
            ...table(
                "2e. Which predictions the large fits start from, all 20 arms (either reading)",
                [
                    "prediction",
                    "accepted",
                    "right",
                    "E, partial",
                    "W, partial",
                    "E, full",
                    "W, full",
                ],
                rows,
            ),
        );
    }

    // 3. Does the spacing act through E?
    {
        const rows = [];
        for (const fam of ["G0", "G"])
            for (const ff of [25, 5, 1])
                for (const c of [0, 0.5, 1])
                    for (const kind of ["partial", "full"]) {
                        const sel = fits.filter(
                            (r) => r.arm === `${fam}/${ff}/${c}` && r.kind === kind,
                        );
                        const lg = sel.filter(isLarge);
                        const few = sel.filter((r) => r.inliers <= 12);
                        rows.push([
                            `${fam}/${ff}`,
                            c,
                            kind,
                            sel.length,
                            sel.filter((r) => r.cls === "right").length,
                            lg.filter((r) => classEW(r) === "E").length,
                            lg.filter((r) => classEW(r) === "W").length,
                            f(med(sel.map((r) => r.inliers)), 0),
                            f(med(sel.map((r) => r.hull)), 3),
                            few.length,
                            f(med(few.map((r) => r.hull)), 3),
                            f(med(sel.map((r) => r.patches)), 0),
                        ]);
                    }
        L.push(
            ...table(
                "3a. The spacing c (as a share of sp48), per family and floor, the five images: accepted fits, their inliers and hull, and the fits with 12 inliers or fewer",
                [
                    "arm",
                    "c",
                    "kind",
                    "accepted",
                    "right",
                    "E",
                    "W",
                    "inliers, median",
                    "hull, median",
                    "fits with <= 12 inliers",
                    "their hull, median",
                    "patches in the table, median",
                ],
                rows,
            ),
        );
    }
    {
        // Paired, at the same image, kind, scale, view, fraction and direction: the cell's median hull and inliers at each c.
        const rows = [];
        for (const fam of ["G0", "G"])
            for (const ff of [25, 5, 1])
                for (const kind of ["partial", "full"]) {
                    const cells = new Map();
                    for (const r of fits) {
                        const m = /^(G0|G)\/(\d+)\/([\d.]+)$/.exec(r.arm);
                        if (!m || m[1] !== fam || Number(m[2]) !== ff || r.kind !== kind) continue;
                        const key = [r.image, r.scale, r.view, r.fraction, r.direction].join("|");
                        if (!cells.has(key)) cells.set(key, { 0: [], 0.5: [], 1: [] });
                        cells.get(key)[m[3]].push(r);
                    }
                    let n = 0;
                    const less = { hull05: 0, hull0: 0, inl05: 0, inl0: 0 };
                    const sum = { 0: [0, 0, 0, 0], 0.5: [0, 0, 0, 0], 1: [0, 0, 0, 0] };
                    for (const cell of cells.values()) {
                        if (!(cell[0].length && cell[0.5].length && cell[1].length)) continue;
                        n++;
                        const h = (c) => med(cell[c].map((r) => r.hull));
                        const k = (c) => med(cell[c].map((r) => r.inliers));
                        if (h(0) < h(1)) less.hull0++;
                        if (h(0.5) < h(1)) less.hull05++;
                        if (k(0) < k(1)) less.inl0++;
                        if (k(0.5) < k(1)) less.inl05++;
                        for (const c of [0, 0.5, 1]) {
                            sum[c][0] += h(c);
                            sum[c][1] += k(c);
                            sum[c][2] += cell[c].filter(
                                (r) => isLarge(r) && classEW(r) === "E",
                            ).length;
                            sum[c][3] += cell[c].filter(
                                (r) => isLarge(r) && classEW(r) === "W",
                            ).length;
                        }
                    }
                    rows.push([
                        `${fam}/${ff}`,
                        kind,
                        n,
                        ...[0, 0.5, 1].map((c) => f(sum[c][0] / n, 3)),
                        ...[0, 0.5, 1].map((c) => f(sum[c][1] / n, 1)),
                        `${less.hull0} / ${less.hull05}`,
                        `${less.inl0} / ${less.inl05}`,
                        [0, 0.5, 1].map((c) => `${sum[c][2]}/${sum[c][3]}`).join("  "),
                    ]);
                }
        L.push(
            ...table(
                "3b. Paired at the same image, scale, view, fraction and direction (cells with accepted fits at all three spacings): the mean over the cells of each cell's median hull and median inliers at c = 0, sp48/2, sp48; the cells whose median is lower than at sp48; E/W there",
                [
                    "arm",
                    "kind",
                    "cells",
                    "hull c=0",
                    "c=0.5",
                    "c=1",
                    "inliers c=0",
                    "c=0.5",
                    "c=1",
                    "cells with a lower hull than at c=1: c=0 / c=0.5",
                    "cells with fewer inliers: c=0 / c=0.5",
                    "E/W at c=0, 0.5, 1",
                ],
                rows,
            ),
        );
    }
    {
        const rows = [];
        for (const arm of ["D", "D64"])
            for (const kind of ["partial", "full"]) {
                const sel = fits.filter((r) => r.arm === arm && r.kind === kind);
                const lg = sel.filter(isLarge);
                const few = sel.filter((r) => r.inliers <= 12);
                rows.push([
                    arm,
                    kind,
                    sel.length,
                    sel.filter((r) => r.cls === "right").length,
                    lg.filter((r) => classEW(r) === "E").length,
                    lg.filter((r) => classEW(r) === "W").length,
                    f(med(sel.map((r) => r.inliers)), 0),
                    f(med(sel.map((r) => r.hull)), 3),
                    few.length,
                    f(med(few.map((r) => r.hull)), 3),
                ]);
            }
        L.push(
            ...table(
                "3c. D (spacing sp48, 48 patches) beside D64 (spacing sp64, 64 patches)",
                [
                    "arm",
                    "kind",
                    "accepted",
                    "right",
                    "E",
                    "W",
                    "inliers, median",
                    "hull, median",
                    "fits with <= 12 inliers",
                    "their hull, median",
                ],
                rows,
            ),
        );
    }
    {
        // The E fits themselves: how few inliers, in how small a part of the target, by spacing.
        const rows = [];
        const groups = [
            ["c = 0", (a) => /\/0$/.test(a)],
            ["c = sp48/2", (a) => /\/0\.5$/.test(a)],
            ["c = sp48", (a) => /\/1$/.test(a)],
            ["D", (a) => a === "D"],
            ["D64", (a) => a === "D64"],
        ];
        for (const [name, is] of groups)
            for (const kind of ["partial", "full"])
                for (const cls of ["E", "W"]) {
                    const sel = large.filter(
                        (r) => is(r.arm) && r.kind === kind && classEW(r) === cls,
                    );
                    const v = (k) => sortNum(sel.map(k));
                    rows.push([
                        name,
                        kind,
                        cls,
                        sel.length,
                        f(
                            pct(
                                v((r) => r.inliers),
                                0.5,
                            ),
                            0,
                        ),
                        f(
                            pct(
                                v((r) => r.inliers),
                                0.9,
                            ),
                            0,
                        ),
                        f(
                            pct(
                                v((r) => r.hull),
                                0.5,
                            ),
                            3,
                        ),
                        f(
                            pct(
                                v((r) => r.hull),
                                0.9,
                            ),
                            3,
                        ),
                        f(
                            pct(
                                v((r) => r.hullAtt),
                                0.5,
                            ),
                            3,
                        ),
                        f(
                            pct(
                                v((r) => r.hullInFrame),
                                0.5,
                            ),
                            3,
                        ),
                        f(pct(v(uOf), 0.5)),
                        f(
                            pct(
                                v((r) => r.e),
                                0.5,
                            ),
                        ),
                    ]);
                }
        L.push(
            ...table(
                "3d. The large fits by spacing (all floors, G0 and G together), D and D64: inliers, hull, the attempted patches' hull, the hull of the patches truly in the frame, u and e",
                [
                    "arms",
                    "kind",
                    "class",
                    "fits",
                    "inliers p50",
                    "p90",
                    "hull p50",
                    "p90",
                    "attempted hull p50",
                    "in-frame hull p50",
                    "u p50",
                    "e p50",
                ],
                rows,
            ),
        );
    }

    // 4. E fits on the part in view.
    {
        const rows = [];
        for (const [name, pick] of SETS)
            for (const cls of ["E", "W"]) {
                const sel = large.filter(
                    (r) => pick(r) && r.kind === "partial" && classEW(r) === cls && r.eIn !== null,
                );
                const e = sortNum(sel.map((r) => r.e));
                const eIn = sortNum(sel.map((r) => r.eIn));
                const under = (t) => sel.filter((r) => r.eIn < t).length;
                rows.push([
                    name,
                    cls,
                    sel.length,
                    f(pct(e, 0.1)),
                    f(pct(e, 0.5)),
                    f(pct(e, 0.9)),
                    f(e[e.length - 1]),
                    f(pct(eIn, 0.1)),
                    f(pct(eIn, 0.5)),
                    f(pct(eIn, 0.9)),
                    f(eIn[eIn.length - 1]),
                    under(0.5),
                    under(1),
                    under(2),
                ]);
            }
        L.push(
            ...table(
                "4. Partial views, the large fits: the whole-target error e beside the in-view error eIn, frame px",
                [
                    "set",
                    "class",
                    "fits",
                    "e p10",
                    "p50",
                    "p90",
                    "max",
                    "eIn p10",
                    "p50",
                    "p90",
                    "max",
                    "eIn < 0.5",
                    "eIn < 1",
                    "eIn < 2",
                ],
                rows,
            ),
        );
        const partRight = right.filter((r) => r.kind === "partial" && r.eIn !== null);
        const eIn = sortNum(partRight.map((r) => r.eIn));
        L.push(
            `  for comparison, the ${partRight.length} right fits on partial views (all arms): eIn p50 ${f(pct(eIn, 0.5))}, p90 ${f(pct(eIn, 0.9))}, max ${f(eIn[eIn.length - 1])}.`,
        );
    }

    // 5. The W fits: why the misplaced inliers are where they are.
    {
        const rows = [];
        for (const [name, pick] of SETS)
            for (const kind of ["partial", "full", "both"])
                for (const cls of ["W", "E"]) {
                    const sel = large.filter(
                        (r) =>
                            pick(r) && (kind === "both" || r.kind === kind) && classEW(r) === cls,
                    );
                    const c = [0, 0, 0, 0, 0];
                    let near = 0;
                    let far = 0;
                    for (const r of sel)
                        for (const o of r.inl) {
                            if (o.cause > 0) c[o.cause]++;
                            if (o.cause === 2) o.offLevel < 8 ? near++ : far++;
                        }
                    const mis = c[1] + c[2] + c[3] + c[4];
                    const any = sel.filter((r) => r.c2 > 0).length;
                    const half = sel.filter(
                        (r) => r.misplaced > 0 && 2 * r.c2 >= r.misplaced,
                    ).length;
                    const stay = sel.filter(
                        (r) => r.misplaced > 0 && 2 * r.c1 >= r.misplaced,
                    ).length;
                    rows.push([
                        name,
                        kind,
                        cls,
                        sel.length,
                        sel.reduce((s, r) => s + r.inliers, 0),
                        mis,
                        c[1],
                        c[2],
                        `${near} / ${far}`,
                        c[3],
                        c[4],
                        any,
                        half,
                        stay,
                    ]);
                }
        L.push(
            ...table(
                "5a. The misplaced inliers (more than 1 px off) of the large fits, by the first cause that holds",
                [
                    "set",
                    "kind",
                    "class",
                    "fits",
                    "inliers",
                    "misplaced",
                    "1 did not move",
                    "2 look-alike",
                    "look-alike within 8 level px / farther",
                    "3 along an edge",
                    "4 none",
                    "fits with a look-alike",
                    "fits where look-alikes are half or more of the misplaced",
                    "fits where 'did not move' is half or more",
                ],
                rows,
            ),
        );
    }
    {
        const rows = [];
        for (const image of IMAGES)
            for (const kind of ["partial", "full"]) {
                const sel = large.filter(
                    (r) => r.image === image && r.kind === kind && classEW(r) === "W",
                );
                const c = [0, 0, 0, 0, 0];
                for (const r of sel) for (const o of r.inl) if (o.cause > 0) c[o.cause]++;
                rows.push([
                    image,
                    kind,
                    sel.length,
                    c[1] + c[2] + c[3] + c[4],
                    c[1],
                    c[2],
                    c[3],
                    c[4],
                ]);
            }
        L.push(
            ...table(
                "5b. The same for the W fits, per image and kind, all 20 arms",
                [
                    "image",
                    "kind",
                    "W fits",
                    "misplaced",
                    "1 did not move",
                    "2 look-alike",
                    "3 along an edge",
                    "4 none",
                ],
                rows,
            ),
        );
    }
    {
        // Each condition alone, not only the first that holds: how often the three overlap.
        const sel = large.filter((r) => classEW(r) === "W");
        const n = { stayed: 0, alike: 0, edge: 0, stayedAlike: 0, alikeEdge: 0, none: 0, all: 0 };
        const z = [];
        const zStay = [];
        for (const r of sel)
            for (const o of r.inl) {
                if (!(o.cause > 0)) continue;
                n.all++;
                if (o.stayed) n.stayed++;
                if (o.alike) n.alike++;
                if (o.edge) n.edge++;
                if (o.stayed && o.alike) n.stayedAlike++;
                if (o.alike && o.edge) n.alikeEdge++;
                if (!o.stayed && !o.alike && !o.edge) n.none++;
                (o.stayed ? zStay : z).push(o.z);
            }
        L.push(
            "",
            `5c. The W fits' ${n.all} misplaced inliers, all 20 arms, each condition on its own: did not move ${n.stayed}; look-alike ${n.alike} (${n.stayedAlike} of them also did not move); along an edge ${n.edge} (${n.alikeEdge} of them also look-alikes); none of the three ${n.none}.`,
        );
        const zs = sortNum(z);
        const zt = sortNum(zStay);
        L.push(
            `    the ZNCC of the patch with the target's own image at the settled place: among those that moved, p10 ${f(pct(zs, 0.1))}, p50 ${f(pct(zs, 0.5))}, p90 ${f(pct(zs, 0.9))}; among those that did not move, p10 ${f(pct(zt, 0.1))}, p50 ${f(pct(zt, 0.5))}, p90 ${f(pct(zt, 0.9))} (the step's minPatchZncc is 0.6).`,
        );
    }
    {
        const rows = [];
        for (const [name, pick] of SETS)
            for (const kind of ["partial", "full"])
                for (const cls of ["E", "W"]) {
                    const sel = large.filter(
                        (r) => pick(r) && r.kind === kind && classEW(r) === cls,
                    );
                    const v = (k) => sortNum(sel.map(k));
                    rows.push([
                        name,
                        kind,
                        cls,
                        sel.length,
                        f(
                            pct(
                                v((r) => r.inliers),
                                0.5,
                            ),
                            0,
                        ),
                        f(
                            pct(
                                v((r) => r.hull),
                                0.5,
                            ),
                            3,
                        ),
                        f(pct(v(share1), 0.5)),
                        f(
                            pct(
                                v((r) => r.rms),
                                0.5,
                            ),
                            3,
                        ),
                        f(pct(v(uOf), 0.5)),
                        f(
                            pct(
                                v((r) => r.e),
                                0.5,
                            ),
                        ),
                        f(
                            pct(
                                v((r) => r.e),
                                0.9,
                            ),
                        ),
                    ]);
                }
        L.push(
            ...table(
                "6. The large fits by class: medians",
                [
                    "set",
                    "kind",
                    "class",
                    "fits",
                    "inliers",
                    "hull",
                    "share within 1 px",
                    "RMS",
                    "u",
                    "e p50",
                    "e p90",
                ],
                rows,
            ),
        );
    }
    // --- The additions of 2026-12-22 (00-definizioni-fissate.md, its dated addendum): descriptive, written after three large fits of one job had been seen. ---
    const largeAt = (e, scale) => e / scale >= 5 / 0.45 || e >= 5;
    const sub = (r) => (classEW(r) === "W" ? "W" : r.within1 === r.inliers ? "E0" : "E1");
    const refits = new Map(
        large.filter((r) => sub(r) !== "E0").map((r) => [r, refitWithoutMisplaced(r)]),
    );
    {
        const rows = [];
        for (const [name, pick] of SETS)
            for (const kind of ["partial", "full", "both"])
                for (const cls of ["E0", "E1", "W"]) {
                    const sel = large.filter(
                        (r) => pick(r) && (kind === "both" || r.kind === kind) && sub(r) === cls,
                    );
                    const ratio = sortNum(sel.map((r) => r.e / uOf(r)));
                    const out = { right: 0, small: 0, large: 0, none: 0 };
                    const after = [];
                    if (cls !== "E0")
                        for (const r of sel) {
                            const x = refits.get(r);
                            if (x.e === null) out.none++;
                            else {
                                after.push(x.e);
                                out[
                                    x.e < 0.5 ? "right" : largeAt(x.e, r.scale) ? "large" : "small"
                                ]++;
                            }
                        }
                    const v = (k) => sortNum(sel.map(k));
                    const dash = (x) => (cls === "E0" ? "-" : x);
                    rows.push([
                        name,
                        kind,
                        cls,
                        sel.length,
                        f(
                            pct(
                                v((r) => r.inliers),
                                0.5,
                            ),
                            0,
                        ),
                        f(
                            pct(
                                v((r) => r.hull),
                                0.5,
                            ),
                            3,
                        ),
                        f(
                            pct(
                                v((r) => r.e),
                                0.5,
                            ),
                        ),
                        f(pct(v(uOf), 0.5)),
                        f(pct(ratio, 0.1)),
                        f(pct(ratio, 0.5)),
                        f(pct(ratio, 0.9)),
                        dash(out.right),
                        dash(out.small),
                        dash(out.large),
                        dash(out.none),
                        dash(f(pct(sortNum(after), 0.5))),
                    ]);
                }
        L.push(
            ...table(
                "7a. Added 2026-12-22. E with no misplaced inlier (E0), E with at least one (E1), W: e / u, and the same homography refitted on the inliers within 1 px only (weighted least squares, the fit's weights)",
                [
                    "set",
                    "kind",
                    "class",
                    "fits",
                    "inliers p50",
                    "hull p50",
                    "e p50",
                    "u p50",
                    "e/u p10",
                    "e/u p50",
                    "e/u p90",
                    "refit right",
                    "refit small",
                    "refit still large",
                    "no refit (< 4 left or singular)",
                    "refit e p50",
                ],
                rows,
            ),
        );
        const ru = sortNum(right.map((r) => r.e / uOf(r)));
        L.push(
            `  for comparison, e / u over the ${right.length} right fits (all arms): p10 ${f(pct(ru, 0.1))}, p50 ${f(pct(ru, 0.5))}, p90 ${f(pct(ru, 0.9))}, p99 ${f(pct(ru, 0.99))}, max ${f(ru[ru.length - 1])}.`,
        );
        const smallFits = fits.filter((r) => r.cls !== "right" && !isLarge(r));
        const su = sortNum(smallFits.map((r) => r.e / uOf(r)));
        L.push(
            `  and over the ${smallFits.length} small wrong fits (all arms): p10 ${f(pct(su, 0.1))}, p50 ${f(pct(su, 0.5))}, p90 ${f(pct(su, 0.9))}.`,
        );
    }
    {
        // By image and scale, D alone: the classes in each reading.
        const rows = [];
        const D = large.filter((r) => r.arm === "D");
        for (const image of IMAGES)
            for (const kind of ["full", "partial"])
                for (const scale of [
                    ...new Set(fits.filter((r) => r.kind === kind).map((r) => r.scale)),
                ].sort((a, b) => a - b)) {
                    const sel = D.filter(
                        (r) => r.image === image && r.kind === kind && r.scale === scale,
                    );
                    if (!sel.length) continue;
                    const c = (is, cls) => sel.filter((r) => is(r) && sub(r) === cls).length;
                    rows.push([
                        image,
                        kind,
                        scale,
                        ...READINGS.map(
                            ([, is]) => `${c(is, "E0")} / ${c(is, "E1")} / ${c(is, "W")}`,
                        ),
                    ]);
                }
        L.push(
            ...table(
                "7b. Arm D's large fits per image, kind and scale (rows with none left out): E0 / E1 / W in each reading",
                ["image", "kind", "scale", ...READINGS.map(([n]) => n)],
                rows,
            ),
        );
    }
    {
        const rows = large
            .filter((r) => r.arm === "D")
            .map((r) => {
                const x = refits.get(r);
                return [
                    r.image,
                    r.kind,
                    r.scale,
                    r.view,
                    r.fraction ?? "-",
                    r.direction ?? "-",
                    r.label,
                    r.cls === "large" ? "P" : "-",
                    r.clsSens === "large" ? "S" : "-",
                    sub(r),
                    f(r.e),
                    r.eIn === null ? "-" : f(r.eIn),
                    f(r.rms, 3),
                    `${r.within1}/${r.inliers}`,
                    f(r.hull, 3),
                    f(uOf(r)),
                    `${r.c1}/${r.c2}/${r.c3}/${r.c4}`,
                    x ? (x.e === null ? `none (${x.kept} left)` : f(x.e)) : "-",
                ];
            });
        L.push(
            ...table(
                "7c. Arm D's large fits, every one (P: large in the primary reading, S: in the sensitivity one; causes of the misplaced inliers 1/2/3/4; the last column, e after the refit without them)",
                [
                    "image",
                    "kind",
                    "scale",
                    "view",
                    "fraction",
                    "direction",
                    "prediction",
                    "P",
                    "S",
                    "class",
                    "e",
                    "eIn",
                    "RMS",
                    "within 1 px",
                    "hull",
                    "u",
                    "causes",
                    "refit e",
                ],
                rows,
            ),
        );
    }
    {
        // The look-alikes' offsets, in px of the patch's own level and in target level-0 px.
        const STEP = Math.cbrt(2);
        const bins = [0, 2, 4, 8, 16, 32, Infinity];
        const rows = [];
        for (const [name, causes] of [
            ["2 look-alike", [2]],
            ["1 did not move", [1]],
            ["3 along an edge", [3]],
            ["4 none", [4]],
        ])
            for (const cls of ["W", "E1"]) {
                const off = [];
                const off0 = [];
                const frame = [];
                for (const r of large) {
                    if (sub(r) !== cls) continue;
                    for (const o of r.inl)
                        if (causes.includes(o.cause)) {
                            off.push(o.offLevel);
                            off0.push(o.offLevel * STEP ** o.lv);
                            frame.push(o.dT);
                        }
                }
                const s = sortNum(off);
                const s0 = sortNum(off0);
                const sf = sortNum(frame);
                rows.push([
                    name,
                    cls,
                    off.length,
                    f(pct(s, 0.1), 1),
                    f(pct(s, 0.5), 1),
                    f(pct(s, 0.9), 1),
                    f(s[s.length - 1], 1),
                    ...bins
                        .slice(0, -1)
                        .map((lo, i) => off.filter((x) => x >= lo && x < bins[i + 1]).length),
                    f(pct(s0, 0.5), 1),
                    f(pct(s0, 0.9), 1),
                    f(pct(sf, 0.5), 1),
                    f(pct(sf, 0.9), 1),
                ]);
            }
        L.push(
            ...table(
                "7d. The misplaced inliers' offsets from the truth, all 20 arms: in px of the patch's own level (percentiles, then counts per bin), in target level-0 px, and in frame px",
                [
                    "cause",
                    "class",
                    "inliers",
                    "level px p10",
                    "p50",
                    "p90",
                    "max",
                    "< 2",
                    "2-4",
                    "4-8",
                    "8-16",
                    "16-32",
                    ">= 32",
                    "level-0 px p50",
                    "p90",
                    "frame px p50",
                    "p90",
                ],
                rows,
            ),
        );
    }
    {
        // How far an inlier is from the truth and from the prediction, right fits against large ones (every fit carries dT and dP).
        const rows = [];
        for (const [name, sel] of [
            ["right, partial", right.filter((r) => r.kind === "partial")],
            ["right, full", right.filter((r) => r.kind === "full")],
            ["E0", large.filter((r) => sub(r) === "E0")],
            ["E1", large.filter((r) => sub(r) === "E1")],
            ["W", large.filter((r) => sub(r) === "W")],
        ]) {
            const dT = [];
            const dP = [];
            for (const r of sel) {
                for (const x of r.dT) dT.push(x);
                for (const x of r.dP) dP.push(x);
            }
            const a = sortNum(dT);
            const b = sortNum(dP);
            rows.push([
                name,
                sel.length,
                dT.length,
                f(pct(a, 0.5), 3),
                f(pct(a, 0.9), 3),
                f(pct(a, 0.99), 3),
                (dT.filter((x) => x > 1).length / dT.length).toFixed(4),
                f(pct(b, 0.5), 2),
                f(pct(b, 0.9), 2),
            ]);
        }
        L.push(
            ...table(
                "7e. Every inlier's distance from its true place and from its predicted place, frame px, all 20 arms",
                [
                    "fits",
                    "count",
                    "inliers",
                    "from the truth p50",
                    "p90",
                    "p99",
                    "share more than 1 px off",
                    "from the prediction p50",
                    "p90",
                ],
                rows,
            ),
        );
    }
    {
        // 8a. Why "along an edge" never holds: the misplaced inliers' patches, by their tensor's eigenvalue ratio and level.
        const ratios = [];
        const levels = {};
        for (const r of large)
            for (const o of r.inl)
                if (o.cause > 0) {
                    ratios.push(o.ratio);
                    levels[o.lv] = (levels[o.lv] ?? 0) + 1;
                }
        const s = sortNum(ratios);
        L.push(
            "",
            `8a. The ${ratios.length} misplaced inliers of the large fits (all 20 arms): their patch's smaller / larger tensor eigenvalue: min ${f(s[0], 3)}, p10 ${f(pct(s, 0.1), 3)}, p50 ${f(pct(s, 0.5), 3)}, p90 ${f(pct(s, 0.9), 3)}; under 0.1: ${ratios.filter((x) => x < 0.1).length}; under 0.2: ${ratios.filter((x) => x < 0.2).length}. Their patch's pyramid level: ${Object.entries(
                levels,
            )
                .map(([l, n]) => `level ${l}: ${n}`)
                .join(", ")}.`,
        );
    }
    {
        // 8b. Does the spacing act through the hull? Partial views, G0 and G together: accepted fits per hull bin and spacing, and the E fits among them.
        const bins = [0, 0.04, 0.06, 0.08, 0.1, 0.125, 0.15, 0.2, 0.3, 1.01];
        const spacings = [
            ["c = 0", (a) => /^G0?\/\d+\/0$/.test(a)],
            ["c = sp48/2", (a) => /\/0\.5$/.test(a)],
            ["c = sp48", (a) => /^G0?\/\d+\/1$/.test(a)],
            ["D", (a) => a === "D"],
            ["D64", (a) => a === "D64"],
        ];
        // Identical tables of an image are counted once: the nine arms of a spacing share tables on some images.
        const pool = fits.filter(distinct);
        const rows = [];
        for (let b = 0; b < bins.length - 1; b++) {
            const row = [`${bins[b]} <= hull < ${bins[b + 1] > 1 ? 1 : bins[b + 1]}`];
            for (const [, is] of spacings) {
                const sel = pool.filter(
                    (r) =>
                        r.kind === "partial" &&
                        is(r.arm) &&
                        r.hull >= bins[b] &&
                        r.hull < bins[b + 1],
                );
                const e = sel.filter((r) => isLarge(r) && classEW(r) === "E").length;
                const w = sel.filter((r) => isLarge(r) && classEW(r) === "W").length;
                row.push(
                    `${sel.length}: ${e} E, ${w} W (${sel.length ? ((100 * (e + w)) / sel.length).toFixed(1) : "-"}%)`,
                );
            }
            rows.push(row);
        }
        const total = ["all"];
        for (const [, is] of spacings) {
            const sel = pool.filter((r) => r.kind === "partial" && is(r.arm));
            total.push(
                `${sel.length}: ${sel.filter((r) => isLarge(r) && classEW(r) === "E").length} E, ${sel.filter((r) => isLarge(r) && classEW(r) === "W").length} W`,
            );
        }
        rows.push(total);
        L.push(
            ...table(
                "8b. Partial views: accepted fits per bin of the inliers' hull / target's area, and the large ones among them (share of the bin), by spacing (the nine G0 and G arms of each spacing together, an image's identical tables counted once), D and D64",
                ["hull", ...spacings.map(([n]) => n)],
                rows,
            ),
        );
        const rows2 = [];
        for (const lo of [8, 9, 10, 11, 12, 14, 17, 21]) {
            const hi = { 8: 8, 9: 9, 10: 10, 11: 11, 12: 13, 14: 16, 17: 20, 21: 99 }[lo];
            const row = [lo === hi ? `${lo}` : hi === 99 ? `${lo} or more` : `${lo}-${hi}`];
            for (const [, is] of spacings) {
                const sel = pool.filter(
                    (r) => r.kind === "partial" && is(r.arm) && r.inliers >= lo && r.inliers <= hi,
                );
                const lg = sel.filter(isLarge).length;
                row.push(
                    `${sel.length}: ${lg} large (${sel.length ? ((100 * lg) / sel.length).toFixed(1) : "-"}%), hull p50 ${f(med(sel.map((r) => r.hull)), 3)}`,
                );
            }
            rows2.push(row);
        }
        L.push(
            ...table(
                "8c. Partial views: accepted fits per number of inliers, the large ones among them and the median hull, by spacing (identical tables counted once)",
                ["inliers", ...spacings.map(([n]) => n)],
                rows2,
            ),
        );
    }
    {
        const sel = large.filter(
            (r) =>
                ["D", "D64", "G0/5/0", "G0/5/1"].includes(r.arm) &&
                r.image !== "alterra" &&
                r.kind === "full",
        );
        const s = sortNum(sel.map(share1));
        L.push(
            "",
            `8d. The chat probe's subset, large fits on full views: the median share of inliers within 1 px is ${pct(s, 0.5)} (${sel.length} fits; the two middle values ${s[Math.floor(sel.length / 2) - 1]} and ${s[Math.floor(sel.length / 2)]}).`,
        );
    }
    {
        // 8e. Figures the report quotes in words: the amplification u_geom per class, and the small hulls by spacing.
        const ugOf = (r) => (r.ug === null || r.ug === undefined ? Infinity : r.ug);
        const groups = [
            ["right, partial", right.filter((r) => r.kind === "partial")],
            ["right, full", right.filter((r) => r.kind === "full")],
            ["E, all 20 arms", large.filter((r) => classEW(r) === "E")],
            ["W, all 20 arms", large.filter((r) => classEW(r) === "W")],
            ["E, D alone", large.filter((r) => r.arm === "D" && classEW(r) === "E")],
        ];
        L.push(
            "",
            `8e. u_geom, the factor by which the fit's geometry multiplies one inlier's error over the grid, median: ${groups.map(([n, v]) => `${n} ${f(med(v.map(ugOf)))} (${v.length} fits)`).join("; ")}.`,
        );
        const pool = fits.filter(distinct);
        const spacings = [
            ["c = 0", (a) => /^G0?\/\d+\/0$/.test(a)],
            ["c = sp48/2", (a) => /\/0\.5$/.test(a)],
            ["c = sp48", (a) => /^G0?\/\d+\/1$/.test(a)],
            ["D", (a) => a === "D"],
            ["D64", (a) => a === "D64"],
        ];
        const text = spacings.map(([n, is]) => {
            const all = pool.filter((r) => r.kind === "partial" && is(r.arm));
            const small = all.filter((r) => r.hull < 0.08);
            const big = all.filter((r) => r.hull >= 0.3);
            const many = all.filter((r) => r.inliers >= 14);
            return `${n}: ${small.length} of ${all.length} accepted fits with a hull under 0.08 (${((100 * small.length) / all.length).toFixed(1)}%), ${small.filter(isLarge).length} of them large (${((100 * small.filter(isLarge).length) / small.length).toFixed(1)}%); hull of 0.30 or more: ${big.filter(isLarge).length} large of ${big.length}; 14 inliers or more: ${many.filter(isLarge).length} large of ${many.length}`;
        });
        L.push(`    Partial views, identical tables counted once. ${text.join(". ")}.`);
        const allPartial = fits.filter((r) => r.kind === "partial");
        const allFull = fits.filter((r) => r.kind === "full");
        L.push(
            `    All 20 arms: partial views with a hull of 0.30 or more: ${allPartial.filter((r) => r.hull >= 0.3 && isLarge(r)).length} large of ${allPartial.filter((r) => r.hull >= 0.3).length}; with 14 inliers or more: ${allPartial.filter((r) => r.inliers >= 14 && isLarge(r)).length} large of ${allPartial.filter((r) => r.inliers >= 14).length}; full views with 14 inliers or more: ${allFull.filter((r) => r.inliers >= 14 && isLarge(r)).length} large of ${allFull.filter((r) => r.inliers >= 14).length}; the most inliers of any large fit: ${Math.max(...large.map((r) => r.inliers))}.`,
        );
        const lookW = large.filter((r) => classEW(r) === "W" && r.c2 > 0);
        const lookE = large.filter((r) => classEW(r) === "E" && r.c2 > 0);
        L.push(
            `    Large fits with at least one look-alike inlier: D ${lookW.filter((r) => r.arm === "D").length} W and ${lookE.filter((r) => r.arm === "D").length} E of ${large.filter((r) => r.arm === "D").length}; all 20 arms ${lookW.length} W and ${lookE.length} E of ${large.length}. W fits of pinball on full views at 0.1: ${large.filter((r) => classEW(r) === "W" && r.image === "pinball" && r.kind === "full" && r.scale === 0.1).length} of ${large.filter((r) => classEW(r) === "W" && r.image === "pinball" && r.kind === "full").length}.`,
        );
    }
    writeFileSync(join(OUT, "a2-partA.txt"), L.join("\n") + "\n");
    console.log(L.join("\n"));
}
