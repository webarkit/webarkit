/*
 * #300, after Qodo's review: each target's errors per scale, and the small fits kept, at the near
 * misses of reading 4. Written after the results, from the run's signals.jsonl, with none of the
 * tool's functions. It changes no committed file. Any failed check throws, and nothing is printed.
 *
 *     node recount-per-scale.cjs <signals.jsonl> > recount-per-scale.txt
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const SHA = "6d0b5ac87ad6c57dd78470d3db5b5e53500b8ae7ba6c1664bc724e4bb39cf981";
const must = (ok, why) => {
    if (!ok) throw new Error(`recount-per-scale: ${why}`);
};
const bytes = fs.readFileSync(process.argv[2]);
must(crypto.createHash("sha256").update(bytes).digest("hex") === SHA, "signals.jsonl is not the counted run's");
const L = bytes.toString("utf8").trim().split("\n").slice(1).map((l) => JSON.parse(l)).filter((r) => r.lifted.ok);
must(L.every((r) => Number.isFinite(r.lifted.eTarget) && r.lifted.eTarget === r.lifted.e / r.scale), "a lifted fit's eTarget is not e / scale");

// [value, direction]: a fit is kept when direction * value >= direction * t. NaN is never kept.
const C = {
    Q: [(r) => r.signals.Q, 1],
    C: [(r) => r.signals.C, 1],
    M_s: [(r) => r.signals.Ms, -1],
    M_t: [(r) => r.signals.Mt, -1],
    A_in: [(r) => (r.signals.nInRead ? r.signals.Ain : NaN), 1],
    A_all: [(r) => (r.signals.nAllRead ? r.signals.Aall : NaN), 1],
    F: [(r) => r.lifted.rms, -1],
};
const FORMS = { fixed: [0], scaled: Array.from({ length: 61 }, (_, k) => k / 20), beside: Array.from({ length: 121 }, (_, k) => (300 + 5 * k) / 1000) };
const TARGETS = ["shipped", "m2"];
const SCALES = [...new Set(L.map((r) => r.scale))];
must(SCALES.length === 11, "not eleven scales");

const g6 = (x) => String(+x.toPrecision(6));
const five = (v) => {
    const s = [...v].sort((a, b) => a - b);
    const p = (q) => g6(s[Math.min(s.length - 1, Math.floor(q * s.length))]);
    return `min ${g6(s[0])} p10 ${p(0.1)} p50 ${p(0.5)} p90 ${p(0.9)} max ${g6(s[s.length - 1])}`;
};

/** The near miss of one candidate and form on some fits: the first grid value, the strictest t. */
function nearMiss(fits, cls, [value, d], form) {
    const right = fits.filter((r) => cls(r) === "right");
    const large = fits.filter((r) => cls(r) === "large");
    let best = null;
    for (const x of FORMS[form]) {
        const w = (r) => (form === "beside" && r.lifted.rms > x ? NaN : (d * value(r)) / (form === "scaled" ? Math.pow(0.45 / r.lifted.s, x) : 1));
        const all = [...right.map((r) => [w(r), 1]), ...large.map((r) => [w(r), 0])].filter((p) => !Number.isNaN(p[0])).sort((a, b) => b[0] - a[0]);
        let refused = right.length;
        let kept = 0;
        const take = (u) => {
            if (best === null || refused + kept < best.m) best = { m: refused + kept, refused, kept, x, u, keeps: (r) => w(r) >= u, t: d * u };
        };
        take(Infinity);
        all.forEach((p, i) => {
            if (p[1]) refused--;
            else kept++;
            if (i + 1 === all.length || all[i + 1][0] !== p[0]) take(p[0]);
        });
    }
    return best;
}
const errors = (fits, cls, b) =>
    SCALES.map((s) => {
        const at = fits.filter((r) => r.scale === s);
        return [at.filter((r) => cls(r) === "right" && !b.keeps(r)).length, at.filter((r) => cls(r) === "large" && b.keeps(r)).length];
    });
const perScale = (e) => e.map(([a, b], i) => `${SCALES[i]} ${a}+${b}`).join(", ");
const smallLine = (fits, cls, b) => {
    const k = fits.filter((r) => cls(r) === "small" && b.keeps(r));
    return k.length ? `${k.length}; e frame px ${five(k.map((r) => r.lifted.e))}; target px ${five(k.map((r) => r.lifted.eTarget))}` : "0";
};

/** The tool's pooled lines of one candidate: reading 4's per-scale errors, reading 5's small fits. */
function toolLines(file, name) {
    const text = fs.readFileSync(path.join(__dirname, file), "utf8").replace(/\r/g, "").split("\n");
    const from = text.findIndex((l) => l.startsWith(`== ${name}:`) || l.startsWith(`== ${name} (`));
    must(from >= 0, `${file} has no section ${name}`);
    const next = text.findIndex((l, i) => i > from && l.startsWith("== "));
    const section = text.slice(from, next < 0 ? text.length : next);
    return (form, four) => {
        const hit = section.filter((l) => l.startsWith(form) && / = \d+ \+ \d+ /.test(l) === four && (four ? l.includes("; per scale ") : /: \d+(;|$)/.test(l)));
        must(hit.length === 1, `${file}, ${name}, ${form}: ${hit.length} lines for reading ${four ? 4 : 5}`);
        return hit[0];
    };
}
/** recount.txt's totals: reading, group, candidate, form -> "m = a + b". */
const totals = {};
{
    let at = "";
    for (const l of fs.readFileSync(path.join(__dirname, "recount.txt"), "utf8").replace(/\r/g, "").split("\n")) {
        const h = l.match(/^== (primary|sensitivity), (\w+):/);
        if (h) at = `${h[1]} ${h[2]}`;
        const c = l.match(/^(\w+): fixed /);
        if (c) for (const part of l.slice(c[1].length + 2).split(" | ")) {
            const p = part.match(/^(fixed|scaled|beside) (\d+ = \d+ \+ \d+) .*small (\d+)$/);
            if (p) totals[`${at} ${c[1]} ${p[1]}`] = `${p[2]} small ${p[3]}`;
        }
    }
}

const out = [];
let pooledChecks = 0;
let targetChecks = 0;
for (const reading of ["primary", "sensitivity"]) {
    const cls = (r) => (r.lifted.e < 0.5 ? "right" : (reading === "sensitivity" ? r.lifted.e >= 5 : r.lifted.e / r.scale >= 5 / 0.45) ? "large" : "small");
    const file = reading === "primary" ? "readings.txt" : "readings-sensitivity.txt";
    out.push("", `== ${reading} ==`);
    for (const [name, c] of Object.entries(C)) {
        const tool = toolLines(file, name);
        for (const form of name === "F" ? ["fixed", "scaled"] : ["fixed", "scaled", "beside"]) {
            const id = `${reading} ${name} ${form}`;
            const grid = (b) => (form === "scaled" ? ` at gamma ${b.x.toFixed(2)}` : form === "beside" ? ` at tau ${b.x.toFixed(3)}` : "");
            const point = (b) => `${b.m} = ${b.refused} + ${b.kept}${grid(b)}, t ${Number.isFinite(b.t) ? g6(b.t) : "refuse all"}`;
            const pooled = nearMiss(L, cls, c, form);
            out.push("", `${name}, ${form}`, `  at the pooled near miss, ${point(pooled)}`);
            const each = TARGETS.map((t) => L.filter((r) => r.target === t));
            const errs = each.map((fits) => errors(fits, cls, pooled));
            const sum = perScale(errs[0].map((e, i) => [e[0] + errs[1][i][0], e[1] + errs[1][i][1]]));
            const four = tool(form, true);
            must(four.slice(four.indexOf("; per scale ") + 12) === sum, `${id}: the targets add up to ${sum}, the tool has ${four}`);
            const kept = each.map((fits) => fits.filter((r) => cls(r) === "small" && pooled.keeps(r)).length);
            must(Number(tool(form, false).match(/: (\d+)(;|$)/)[1]) === kept[0] + kept[1], `${id}: the small fits kept do not add up to the tool's`);
            pooledChecks++;
            TARGETS.forEach((t, i) => out.push(`    ${t}: per scale ${perScale(errs[i])}`, `      small fits kept ${smallLine(each[i], cls, pooled)}`));
            TARGETS.forEach((t, i) => {
                const own = nearMiss(each[i], cls, c, form);
                const n = each[i].filter((r) => cls(r) === "small" && own.keeps(r)).length;
                const want = totals[`${reading} ${t} ${name} ${form}`];
                must(`${own.m} = ${own.refused} + ${own.kept} small ${n}` === want, `${id}, ${t}: its own near miss is not recount.txt's ${want}`);
                targetChecks++;
                out.push(`  at ${t}'s own near miss, ${point(own)}`, `    ${t}: per scale ${perScale(errors(each[i], cls, own))}`, `      small fits kept ${smallLine(each[i], cls, own)}`);
            });
        }
    }
}
must(pooledChecks === 40 && targetChecks === 80, `${pooledChecks} pooled and ${targetChecks} per-target comparisons, not 40 and 80`);
console.log(
    [
        `signals.jsonl SHA-256 ${SHA}; ${L.length} lifted fits, every eTarget finite and equal to e / scale`,
        "Errors are refused right + kept large. Of equal counts, the first grid value and the strictest t. Percentiles: sorted[min(n-1, floor(p n))].",
        `Checked: the two targets add up to the tool's pooled line at every scale, and their small fits kept to its count, in ${pooledChecks} of 40 combinations; each target's own near miss is recount.txt's in ${targetChecks} of 80.`,
        ...out,
    ].join("\n"),
);
