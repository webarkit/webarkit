// Finding 4: states whose first occurrence spans a wrap and that recur later without one, per clip and schedule.
const fs = require("fs");
for (const p of process.argv.slice(2)) {
    const rows = fs.readFileSync(p + "/states.jsonl", "utf8").split("\n").slice(1).filter(Boolean).map(JSON.parse);
    const first = new Map(), later = new Map(), held = {};
    for (const r of rows) {
        if (r.age < 1) continue;
        const k = `${r.clip}|${r.schedule}|${r.event}`;
        held[`${r.clip}|${r.schedule}`] = (held[`${r.clip}|${r.schedule}`] || 0) + 1;
        if (!r.repeats) first.set(k, r);
        else if (!r.spanWrap) later.set(k, true);
    }
    const by = {};
    let wrapFirst = 0;
    for (const [k, r] of first) {
        if (!r.spanWrap) continue;
        wrapFirst++;
        if (later.has(k)) { const c = k.split("|").slice(0, 2).join("|"); by[c] = (by[c] || 0) + 1; }
    }
    console.log(p, "rows", rows.length, "first occurrences", first.size, "first spanning a wrap", wrapFirst, "of which recur without one", JSON.stringify(by), "total", Object.values(by).reduce((a, b) => a + b, 0));
}
