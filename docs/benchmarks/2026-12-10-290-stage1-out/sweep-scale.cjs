// Finding 8: the distribution of s over the sweep's lifted fits per target, and S tau 0.42's tallies per gamma, from sweep.jsonl.
const fs = require("fs");
const rows = fs.readFileSync("sweep/sweep.jsonl", "utf8").split("\n").slice(1).filter(Boolean).map(JSON.parse).filter((r) => r.lifted.ok);
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
for (const t of ["shipped", "m2"]) {
    const R = rows.filter((r) => r.target === t);
    for (const cls of ["all", "right", "gross", "other"]) {
        const s = R.filter((r) => cls === "all" || r.lifted.class === cls).map((r) => r.lifted.s).sort((a, b) => a - b);
        if (!s.length) continue;
        console.log(`${t} ${cls}: n ${s.length}, s min ${s[0].toFixed(4)} p1 ${q(s, 0.01).toFixed(4)} p50 ${q(s, 0.5).toFixed(4)} p99 ${q(s, 0.99).toFixed(4)} max ${s[s.length - 1].toFixed(4)}`);
    }
    for (const g of [0.5, 1, 1.5, 2]) {
        const keep = (r) => r.lifted.rms <= 0.42 * Math.pow(0.45 / r.lifted.s, g);
        const n = (c, k) => R.filter((r) => r.lifted.class === c && keep(r) === k).length;
        console.log(`${t} S:0.42:g${g}: rightRefused ${n("right", false)} grossKept ${n("gross", true)} otherKept ${n("other", true)}; tightest gross margin ${Math.min(...R.filter((r) => r.lifted.class === "gross").map((r) => r.lifted.rms - 0.42 * Math.pow(0.45 / r.lifted.s, g))).toFixed(4)}, tightest right margin ${Math.min(...R.filter((r) => r.lifted.class === "right").map((r) => 0.42 * Math.pow(0.45 / r.lifted.s, g) - r.lifted.rms)).toFixed(4)}`);
    }
}
