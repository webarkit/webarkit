/*
 * #300: an independent recount of the readings from the run's signals.jsonl, written after the
 * results, with none of the tool's functions: the near misses (reading 4) and the small fits kept
 * (reading 5) per target as well as pooled, the information-only readings (a) and (b) per target,
 * and the joint count of small corrections among the large fits.
 *
 *     node recount.cjs <signals.jsonl> > recount.txt
 */
const fs = require("fs");
const crypto = require("crypto");
const text = fs.readFileSync(process.argv[2], "utf8");
const L = text.trim().split("\n").slice(1).map((l) => JSON.parse(l)).filter((r) => r.lifted.ok);
// [value, direction]: a fit is kept when direction * value >= direction * t.
const C = {
    Q: [(r) => r.signals.Q, 1],
    C: [(r) => r.signals.C, 1],
    M_s: [(r) => r.signals.Ms, -1],
    M_t: [(r) => r.signals.Mt, -1],
    A_in: [(r) => (r.signals.nInRead ? r.signals.Ain : NaN), 1],
    A_all: [(r) => (r.signals.nAllRead ? r.signals.Aall : NaN), 1],
    F: [(r) => r.lifted.rms, -1],
};
const scales = [...new Set(L.map((r) => r.scale))];
const gammas = Array.from({ length: 61 }, (_, k) => k / 20);
const negative = Array.from({ length: 60 }, (_, k) => (k - 60) / 20);
const taus = Array.from({ length: 121 }, (_, k) => (300 + 5 * k) / 1000);
console.log(`signals.jsonl SHA-256 ${crypto.createHash("sha256").update(text).digest("hex")}; near misses are refused right + kept large, then the grid value, t, and the small fits kept`);
for (const sens of [false, true]) {
    const cl = (r) => (r.lifted.e < 0.5 ? "right" : (sens ? r.lifted.e >= 5 : r.lifted.e / r.scale >= 5 / 0.45) ? "large" : "small");
    for (const group of ["pooled", "shipped", "m2"]) {
        const G = L.filter((r) => group === "pooled" || r.target === group);
        const [R, W, S] = ["right", "large", "small"].map((k) => G.filter((r) => cl(r) === k));
        console.log(`\n== ${sens ? "sensitivity" : "primary"}, ${group}: right ${R.length}, large ${W.length}, small ${S.length} ==`);
        const tauFree = Math.max(...R.map((r) => r.lifted.rms));
        for (const [name, [v, d]] of Object.entries(C)) {
            const best = (tau, g) => {
                const w = (r) => (d * v(r)) / Math.pow(0.45 / r.lifted.s, g);
                const all = [...R.map((r) => [r.lifted.rms <= tau ? w(r) : NaN, 1]), ...W.filter((r) => r.lifted.rms <= tau).map((r) => [w(r), 0])].filter((x) => !Number.isNaN(x[0])).sort((a, b) => b[0] - a[0]);
                let refused = R.length;
                let kept = 0;
                let out = { m: refused, u: Infinity, refused, kept };
                all.forEach((x, i) => {
                    x[1] ? refused-- : kept++;
                    if (i + 1 < all.length && all[i + 1][0] === x[0]) return;
                    if (refused + kept < out.m) out = { m: refused + kept, u: x[0], refused, kept };
                });
                return { ...out, small: S.filter((r) => r.lifted.rms <= tau && w(r) >= out.u).length };
            };
            const grid = (xs, fn) => {
                const all = xs.map((x) => ({ x, ...fn(x) }));
                return { ...all.reduce((a, b) => (b.m < a.m ? b : a)), zero: all.filter((a) => a.m === 0).map((a) => a.x) };
            };
            const show = (b, p) => `${b.m} = ${b.refused} + ${b.kept}${p ? ` ${p} ${b.x}` : ""} t ${Number.isFinite(b.u) ? +(d * b.u).toPrecision(6) : "refuse all"} small ${b.small}`;
            const own = scales.filter((s) => {
                const a = R.filter((r) => r.scale === s).map((r) => d * v(r));
                const b = W.filter((r) => r.scale === s).map((r) => d * v(r)).filter((x) => !Number.isNaN(x));
                return Math.min(...a) > Math.max(...b);
            });
            const parts = [`fixed ${show(best(Infinity, 0))}`, `scaled ${show(grid(gammas, (g) => best(Infinity, g)), "gamma")}`];
            if (name !== "F") parts.push(`beside ${show(grid(taus, (t) => best(t, 0)), "tau")}`, `(a) at tau ${+tauFree.toPrecision(6)} ${show(best(tauFree, 0))}`);
            if (d === 1) {
                const b = grid(negative, (g) => best(Infinity, g));
                parts.push(`(b) ${show(b, "gamma")}, a set for gamma ${b.zero.length ? `${b.zero[0]} to ${b.zero[b.zero.length - 1]} (${b.zero.length} values)` : "none"}`);
            }
            console.log(`${name}: ${parts.join(" | ")} | a fixed set of its own at ${own.join(", ") || "no scale"}`);
        }
        const joint = (s, t) => W.filter((r) => r.signals.Ms < s && r.signals.Mt < t).length;
        console.log(`large fits with M_s < 0.01 and M_t < 1: ${joint(0.01, 1)}; M_s < 0.02 and M_t < 2: ${joint(0.02, 2)}`);
    }
}
