// An independent recount of #303's criterion from signals.jsonl: no function of the tool, and the
// classes recomputed from the error. `node recount.cjs <signals.jsonl>`.
const fs = require("node:fs");
const crypto = require("node:crypto");
const text = fs.readFileSync(process.argv[2], "utf8");
const rows = text.split("\n").filter(Boolean).slice(1).map((l) => JSON.parse(l));
console.log(`signals.jsonl SHA-256 ${crypto.createHash("sha256").update(text).digest("hex")}, ${rows.length} rows`);
const targets = [...new Set(rows.map((r) => r.target))];
const images = [...new Set(targets.map((t) => t.split("-")[0]))];
const scales = [...new Set(rows.map((r) => r.scale))];
const tally = () => ({ steps: 0, noFit: 0, right: 0, large: 0, sens: 0, ruleRight: 0, ruleLarge: 0, ruleSens: 0, todayRight: 0, todayLarge: 0, todaySens: 0, minRight: Infinity, maxLarge: -Infinity, maxSens: -Infinity });
const T = {};
for (const r of rows) {
    const L = r.lifted;
    const v = L.ok && r.signals.nAllRead > 0 && L.s > 0 ? r.signals.Aall * Math.exp(0.73 * Math.log(0.45 / L.s)) : -Infinity;
    const keep = v >= 0.797;
    for (const g of [r.target, r.target.split("-")[0], "pooled"]) for (const s of [r.scale, "all", r.scale >= 0.15 ? "0.15 up" : "0.10 only"]) {
        const t = (T[`${s} ${g}`] ??= tally());
        t.steps++;
        if (!L.ok) {
            t.noFit++;
            continue;
        }
        if (L.e < 0.5) {
            t.right++;
            t.minRight = Math.min(t.minRight, v);
            if (!keep) t.ruleRight++;
            if (!r.shipped.ok) t.todayRight++;
            continue;
        }
        if (L.e / r.scale >= 5 / 0.45) {
            t.large++;
            t.maxLarge = Math.max(t.maxLarge, v);
            if (keep) t.ruleLarge++;
            if (r.shipped.ok) t.todayLarge++;
        }
        if (L.e >= 5) {
            t.sens++;
            t.maxSens = Math.max(t.maxSens, v);
            if (keep) t.ruleSens++;
            if (r.shipped.ok) t.todaySens++;
        }
    }
}
const x = (n) => (Number.isFinite(n) ? n.toFixed(4) : "none");
console.log("\nscale group: steps, no fit | right, refused by the rule / today | large primary, kept by the rule / today | large sensitivity, kept by the rule / today | smallest right, largest large, largest large in the sensitivity reading, scaled");
for (const s of [...scales, "all"]) for (const g of [...targets, ...images, "pooled"]) {
    const t = T[`${s} ${g}`];
    if (t) console.log(`${s} ${g}: ${t.steps}, ${t.noFit} | ${t.right}, ${t.ruleRight} / ${t.todayRight} | ${t.large}, ${t.ruleLarge} / ${t.todayLarge} | ${t.sens}, ${t.ruleSens} / ${t.todaySens} | ${x(t.minRight)}, ${x(t.maxLarge)}, ${x(t.maxSens)}`);
}
console.log("\nconditions: 1 right refused; 2 large kept, sensitivity; 3 large kept, primary, 0.15 up; 4 at 0.10, the rule against today");
let failed = 0;
for (const g of [...targets, "pooled"]) {
    const a = T[`all ${g}`];
    const c = [a.ruleRight, a.ruleSens, T[`0.15 up ${g}`].ruleLarge, [T[`0.10 only ${g}`].ruleLarge, T[`0.10 only ${g}`].todayLarge]];
    const ok = [c[0] === 0, c[1] === 0, c[2] === 0, c[3][0] <= c[3][1]];
    failed += ok.filter((y) => !y).length;
    console.log(`${g}: ${c[0]} ${ok[0] ? "holds" : "FAILS"}; ${c[1]} ${ok[1] ? "holds" : "FAILS"}; ${c[2]} ${ok[2] ? "holds" : "FAILS"}; ${c[3].join(" against ")} ${ok[3] ? "holds" : "FAILS"}`);
}
const low = images.flatMap((g) => scales.filter((s) => T[`${s} ${g}`].right < 10 || T[`${s} ${g}`].large < 10).map((s) => `${g} at ${s} (${T[`${s} ${g}`].right} right, ${T[`${s} ${g}`].large} large)`));
console.log(`floor missed: ${low.join("; ") || "nowhere"}`);
console.log(`verdict: ${failed ? "FAIL" : low.length ? "NOT READABLE" : "PASS"}`);
