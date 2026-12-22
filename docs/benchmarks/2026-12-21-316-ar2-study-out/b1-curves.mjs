/**
 * Part B1: a verdict on the geometry, read offline on Part A's fits. For each signal, the large
 * fits it would refuse against the right fits it would refuse. Curves, not a chosen threshold.
 *
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/b1-curves.mjs
 *
 * Signals: `u` (refused when high), the inliers' hull / the target's area (refused when low), the
 * number of inliers (refused when low), and M14's C, the inliers' hull / the attempted patches'
 * hull (refused when low). Writes `out/b1-curves.txt` and one CSV per signal with the whole curve.
 */

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IMAGES, classEW, isLarge, loadFits, tableShas, uOf } from "./a2-analyse.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const fits = await loadFits();
const shas = tableShas();
const order = [
    "D",
    "D64",
    ...["G0", "G"].flatMap((k) =>
        [25, 5, 1].flatMap((ff) => [0, 0.5, 1].map((c) => `${k}/${ff}/${c}`)),
    ),
];
const first = {};
for (const image of IMAGES) {
    const seen = new Map();
    for (const arm of order) {
        const s = shas[`${image}|${arm}`];
        if (!seen.has(s)) seen.set(s, arm);
        first[`${image}|${arm}`] = seen.get(s) === arm;
    }
}

/** Each signal as a value that is refused when ABOVE a threshold, and how to print a threshold. */
const SIGNALS = {
    u: { v: uOf, show: (t) => `u > ${t.toFixed(3)} px`, name: "u (refused when high)" },
    hull: {
        v: (r) => -r.hull,
        show: (t) => `hull < ${(-t).toFixed(4)}`,
        name: "the inliers' hull / the target's area (refused when low)",
    },
    inliers: {
        v: (r) => -r.inliers,
        show: (t) => `inliers < ${-t}`,
        name: "the number of inliers (refused when low)",
    },
    C: {
        v: (r) => -(r.hullAtt > 0 ? r.hull / r.hullAtt : 0),
        show: (t) => `C < ${(-t).toFixed(4)}`,
        name: "M14's C, the inliers' hull / the attempted patches' hull (refused when low)",
    },
};
const SETS = [
    ["D alone", (r) => r.arm === "D"],
    ["all 20 arms", () => true],
    ["distinct tables", (r) => first[`${r.image}|${r.arm}`]],
];
const GROUPS = [
    ["E partial", (r) => r.kind === "partial" && classEW(r) === "E"],
    ["E full", (r) => r.kind === "full" && classEW(r) === "E"],
    ["W partial", (r) => r.kind === "partial" && classEW(r) === "W"],
    ["W full", (r) => r.kind === "full" && classEW(r) === "W"],
];
const SHARES = [0, 0.0001, 0.0003, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3];

/** The most refusing threshold that refuses at most `share` of the right fits: values above it are refused. */
function thresholdAt(rightValues, share) {
    const v = [...rightValues].sort((a, b) => b - a);
    const allowed = Math.floor(share * v.length);
    return v.length ? v[Math.min(v.length - 1, allowed)] : -Infinity;
}
const refused = (rows, sig, t) => rows.filter((r) => sig.v(r) > t).length;

const L = [];
L.push(
    `Part B1, from out/fits.jsonl: ${fits.length} accepted fits. Every figure is exploratory: no threshold is proposed.`,
);
L.push(
    'A threshold "at share s" is the most refusing one that refuses at most floor(s x right fits) right fits. large = large in at least one reading; E and W are Part A\'s fixed classes. "small" = accepted fits that are neither right nor large in either reading.',
);

for (const [setName, pick] of SETS) {
    const S = fits.filter(pick);
    const right = S.filter((r) => r.cls === "right");
    const large = S.filter(isLarge);
    const small = S.filter((r) => r.cls !== "right" && !isLarge(r));
    L.push(
        "",
        `######## ${setName}: ${S.length} accepted, ${right.length} right, ${large.length} large (${GROUPS.map(([n, is]) => `${n} ${large.filter(is).length}`).join(", ")}), ${small.length} small ########`,
    );
    for (const [key, sig] of Object.entries(SIGNALS)) {
        L.push(
            "",
            `== ${setName} | ${sig.name}: pooled over the five images and both kinds of view ==`,
        );
        L.push(
            [
                "right refused, share",
                "threshold",
                "right refused",
                ...GROUPS.map(([n]) => `${n} refused`),
                "large refused",
                "large primary refused",
                "large sensitivity refused",
                "small refused",
            ].join(" | "),
        );
        for (const s of SHARES) {
            const t = thresholdAt(right.map(sig.v), s);
            L.push(
                [
                    `<= ${(100 * s).toFixed(2)}%`,
                    sig.show(t),
                    `${refused(right, sig, t)} of ${right.length}`,
                    ...GROUPS.map(
                        ([, is]) =>
                            `${refused(large.filter(is), sig, t)} of ${large.filter(is).length}`,
                    ),
                    `${refused(large, sig, t)} of ${large.length}`,
                    `${refused(
                        large.filter((r) => r.cls === "large"),
                        sig,
                        t,
                    )} of ${large.filter((r) => r.cls === "large").length}`,
                    `${refused(
                        large.filter((r) => r.clsSens === "large"),
                        sig,
                        t,
                    )} of ${large.filter((r) => r.clsSens === "large").length}`,
                    `${refused(small, sig, t)} of ${small.length}`,
                ].join(" | "),
            );
        }
        // The threshold computed on one kind of view only.
        for (const kind of ["partial", "full"]) {
            const rk = right.filter((r) => r.kind === kind);
            const lk = large.filter((r) => r.kind === kind);
            const line = [0, 0.001, 0.01].map((s) => {
                const t = thresholdAt(rk.map(sig.v), s);
                return `at <= ${(100 * s).toFixed(1)}%: ${sig.show(t)}, right ${refused(rk, sig, t)} of ${rk.length}, E ${refused(
                    lk.filter((r) => classEW(r) === "E"),
                    sig,
                    t,
                )} of ${lk.filter((r) => classEW(r) === "E").length}, W ${refused(
                    lk.filter((r) => classEW(r) === "W"),
                    sig,
                    t,
                )} of ${lk.filter((r) => classEW(r) === "W").length}`;
            });
            L.push(
                `  ${kind} views alone (threshold from their own right fits): ${line.join("; ")}`,
            );
        }
        // Per image: the image's own threshold beside the pooled one.
        L.push(
            `  -- per image, at 0 right fits refused: the image's own threshold, and the pooled one (${sig.show(thresholdAt(right.map(sig.v), 0))}) --`,
        );
        const tPool = thresholdAt(right.map(sig.v), 0);
        for (const image of IMAGES) {
            const ri = right.filter((r) => r.image === image);
            const li = large.filter((r) => r.image === image);
            const tOwn = thresholdAt(ri.map(sig.v), 0);
            const per = (t) =>
                GROUPS.map(
                    ([n, is]) => `${n} ${refused(li.filter(is), sig, t)}/${li.filter(is).length}`,
                ).join(", ");
            const minLarge = li.length ? Math.min(...li.map(sig.v)) : Infinity;
            const sep =
                li.length === 0
                    ? "no large fit"
                    : minLarge > tOwn
                      ? "SEPARATES (every large fit above every right one)"
                      : "does not separate";
            const t01 = thresholdAt(ri.map(sig.v), 0.001);
            const t1 = thresholdAt(ri.map(sig.v), 0.01);
            L.push(
                `  ${image}: ${ri.length} right, ${li.length} large; own ${sig.show(tOwn)}: large refused ${refused(li, sig, tOwn)} (${per(tOwn)}); pooled: ${refused(li, sig, tPool)} (${per(tPool)}); own at <= 0.1% (${sig.show(t01)}): ${refused(li, sig, t01)}, right ${refused(ri, sig, t01)}; own at <= 1% (${sig.show(t1)}): ${refused(li, sig, t1)}, right ${refused(ri, sig, t1)}; ${sep}`,
            );
        }
        // The whole curve, for a plot: every threshold at which the count of refused right fits changes.
        if (setName !== "distinct tables") {
            const rv = right.map(sig.v).sort((a, b) => b - a);
            const lv = GROUPS.map(([, is]) =>
                large
                    .filter(is)
                    .map(sig.v)
                    .sort((a, b) => b - a),
            );
            const rowsCsv = [
                "right_refused,right_total,threshold_value," +
                    GROUPS.map(([n]) => n.replace(" ", "_") + "_refused").join(",") +
                    "," +
                    GROUPS.map(([n]) => n.replace(" ", "_") + "_total").join(","),
            ];
            const steps = new Set([0]);
            for (let k = 1; k <= rv.length; k = Math.ceil(k * 1.15) + (k < 50 ? 0 : 0))
                steps.add(Math.min(rv.length - 1, k));
            for (const allowed of [...steps].sort((a, b) => a - b)) {
                const t = rv[allowed];
                const rr = rv.filter((x) => x > t).length;
                rowsCsv.push(
                    [
                        rr,
                        rv.length,
                        t,
                        ...lv.map((v) => v.filter((x) => x > t).length),
                        ...lv.map((v) => v.length),
                    ].join(","),
                );
            }
            writeFileSync(
                join(OUT, `b1-curve-${key}-${setName === "D alone" ? "D" : "all"}.csv`),
                rowsCsv.join("\n") + "\n",
            );
        }
    }
}

// C beside the hull on partial views: does C miss the E fits because both hulls shrink together?
{
    L.push("", "######## M14's C beside the hull, on partial views (all 20 arms) ########");
    const med = (v) => {
        const s = [...v].sort((a, b) => a - b);
        return s.length ? s[Math.min(s.length - 1, Math.floor(0.5 * s.length))] : NaN;
    };
    const P = fits.filter((r) => r.kind === "partial");
    const groups = [
        ["right", P.filter((r) => r.cls === "right")],
        ["E", P.filter((r) => isLarge(r) && classEW(r) === "E")],
        ["W", P.filter((r) => isLarge(r) && classEW(r) === "W")],
    ];
    L.push(
        "class | fits | hull median | attempted patches' hull median | hull of the patches truly in the frame, median | C median | C p10 | C p90",
    );
    for (const [name, rows] of groups) {
        const C = rows.map((r) => (r.hullAtt > 0 ? r.hull / r.hullAtt : 0)).sort((a, b) => a - b);
        L.push(
            [
                name,
                rows.length,
                med(rows.map((r) => r.hull)).toFixed(3),
                med(rows.map((r) => r.hullAtt)).toFixed(3),
                med(rows.map((r) => r.hullInFrame)).toFixed(3),
                med(C).toFixed(3),
                C[Math.floor(0.1 * C.length)]?.toFixed(3),
                C[Math.floor(0.9 * C.length)]?.toFixed(3),
            ].join(" | "),
        );
    }
    for (const fraction of ["3/4", "1/2", "1/3"]) {
        const rows = P.filter((r) => r.fraction === fraction);
        const rr = rows.filter((r) => r.cls === "right");
        const ee = rows.filter((r) => isLarge(r) && classEW(r) === "E");
        const line = Object.entries({ hull: SIGNALS.hull, C: SIGNALS.C, u: SIGNALS.u }).map(
            ([k, sig]) => {
                const t = thresholdAt(rr.map(sig.v), 0);
                const t1 = thresholdAt(rr.map(sig.v), 0.01);
                return `${k}: at 0 right refused (${sig.show(t)}) E refused ${refused(ee, sig, t)} of ${ee.length}; at <= 1% (${sig.show(t1)}) ${refused(ee, sig, t1)}`;
            },
        );
        L.push(
            `visible fraction ${fraction}: ${rr.length} right, ${ee.length} E; ${line.join("; ")}`,
        );
    }
}

// #92's reopening condition (2026-12-19), read on the full views at scales up to 0.45, beside today's 0.6 px.
{
    L.push(
        "",
        "######## #92's condition, the full views at 0.1, 0.2, 0.305 and 0.45: u beside today's limit (these are fits today's limit accepted) ########",
    );
    for (const [setName, pick] of SETS.slice(0, 2)) {
        const F = fits.filter((r) => pick(r) && r.kind === "full" && r.scale <= 0.45);
        L.push(`-- ${setName} --`);
        L.push(
            "image | scale | right | large sens. | large primary | largest right u | smallest sens.-large u | smallest primary-large u | at the scale's own 0-right threshold: sens.-large kept, primary-large kept",
        );
        for (const image of [...IMAGES, "pooled"]) {
            const I = F.filter((r) => image === "pooled" || r.image === image);
            for (const scale of [0.1, 0.2, 0.305, 0.45, "all"]) {
                const S = I.filter((r) => scale === "all" || r.scale === scale);
                const rr = S.filter((r) => r.cls === "right");
                const ls = S.filter((r) => r.clsSens === "large");
                const lp = S.filter((r) => r.cls === "large");
                const maxR = rr.length ? Math.max(...rr.map(uOf)) : -Infinity;
                const kept = (rows) => rows.filter((r) => !(uOf(r) > maxR)).length;
                const min = (rows) => (rows.length ? Math.min(...rows.map(uOf)).toFixed(3) : "-");
                L.push(
                    [
                        image,
                        scale,
                        rr.length,
                        ls.length,
                        lp.length,
                        rr.length ? maxR.toFixed(3) : "-",
                        min(ls),
                        min(lp),
                        `${kept(ls)} of ${ls.length}, ${kept(lp)} of ${lp.length}`,
                    ].join(" | "),
                );
            }
        }
    }
}
writeFileSync(join(OUT, "b1-curves.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
