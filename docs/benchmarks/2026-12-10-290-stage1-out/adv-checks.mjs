// Advisor's checks: finding 5's case count; wins with no judged output; the 6 source wins on fast device; finding 4's converse case.
import fs from "node:fs";
const A = await import("../2026-12-10-290-stage1-analysis.mjs");
const merged = ["fast", "table", "distance", "edge", "fast-locked"];
const cellOf = (r) => (r.schedule === "every" ? "every" : !merged.includes(r.clip) ? `${r.schedule}` : r.schedule === "device-15" ? "device" : null);
const read = (p) => fs.readFileSync(p, "utf8").split("\n").slice(1).filter(Boolean).map(JSON.parse);
for (const p of ["forms-bench", "forms-source"]) {
    const E = read(p + "/events.jsonl").filter((e) => !e.spanWrap && cellOf(e) !== null);
    // finding 5: form-arm wrong events (three-corner) whose farthest differs across 15 px between readings.
    let f5 = 0, wrong3 = 0;
    for (const e of E) {
        if (e.direction !== "form-kept" || A.classify(e, A.GROSS_MARGIN, "three") !== "wrong") continue;
        wrong3++;
        if ((A.farthest(e, "four") > 15) !== (A.farthest(e, "three") > 15)) f5++;
    }
    console.log(`${p}: finding 5: form-arm wrong events under three-corner ${wrong3}, on different sides of 15 px between readings ${f5}`);
    // wins with no judged output, for the passing values in deciding cells
    for (const f of ["C1b:m11:lo0:hiinf", "S:0.42:g1.5", "S:0.42:g2"]) {
        const W = E.filter((e) => e.form === f && ["fast", "fast-locked", "distance", "edge"].includes(e.clip) && e.direction === "form-kept" && A.classify(e, A.GROSS_MARGIN, "four") === "win");
        const none = W.filter((e) => [e.paired, ...e.steps.filter((s) => s.kept)].every((x) => x.distance == null));
        console.log(`${p} ${f}: deciding wins ${W.length}, with no judged output ${none.length}${none.length ? ": " + none.map((e) => `${e.clip}/${cellOf(e)} frame ${e.clipFrame} age ${e.age} kept ${e.keptSteps}`).join("; ") : ""}`);
    }
}
// finding 4's converse: non-wrap first occurrence, a later wrap occurrence (a re-run would add excluded wrap rows).
for (const p of ["forms-bench", "forms-source"]) {
    const S = read(p + "/states.jsonl");
    const first = new Map(); let conv = 0; const seen = new Set();
    for (const r of S) { const k = `${r.clip}|${r.schedule}|${r.event}`; if (!r.repeats) first.set(k, r); }
    for (const r of S) { const k = `${r.clip}|${r.schedule}|${r.event}`; if (r.repeats && r.spanWrap && !first.get(k).spanWrap && !seen.has(k)) { conv++; seen.add(k); } }
    console.log(`${p}: finding 4 converse (counted state recurring later inside a wrap span): ${conv} states`);
}
