// After Qodo's review of #295 (a reading after the results, by the maintainer's ruling): #92's gross label at every
// scale, its window scaled by s_v / 0.45. A fit carries the label when its prediction is `scale x1.1` or `scale x1.12`
// and its error e lies in [7.05, 9.45) * s_v / 0.45 frame px, i.e. [15.67, 21.00) target px at every scale.
// Reads the counted run's jsonl; run from the repository root:
//   node docs/benchmarks/2026-12-11-294-out/label92-scaled.cjs <run>/sweep-scales.jsonl > docs/benchmarks/2026-12-11-294-out/label92-scaled.txt
// Fatal at 0.45: pooled, 13 such fits (5 shipped, 8 M2) and F [0.3906, 0.4236), #290's both-targets row.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

(async () => {
    const { keeps, FORMS } = await import(pathToFileURL(path.join(__dirname, "..", "2026-12-10-290-stage1-forms.mjs")).href);
    const named = ["C1b:m11:lo0:hiinf", "S:0.42:g1.5", "S:0.42:g2"].map((id) => FORMS.find((f) => f.id === id));
    const lines = fs.readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean);
    const rows = lines.slice(1).map((l) => JSON.parse(l)).filter((r) => r.lifted.ok);
    const labelled = (r) => {
        if (r.label !== "scale x1.1" && r.label !== "scale x1.12") return false;
        const k = r.scale / 0.45;
        return r.lifted.e >= 7.05 * k && r.lifted.e < 9.45 * k;
    };
    const f4 = (x) => x.toFixed(4);
    const out = ["#92's gross label at every scale: prediction scale x1.1 or x1.12, e in [7.05, 9.45) * s_v / 0.45 frame px ([15.67, 21.00) target px).", "scale group: labelled n (large, small); kept by 0.6; kept by C1b m11 bare, S 0.42 g1.5, S 0.42 g2; F [largest right RMS, smallest labelled RMS)"];
    let fatal = "no fit at 0.45: the check cannot run";
    for (const s of [...new Set(rows.map((r) => r.scale))].sort((a, b) => a - b)) {
        for (const g of ["shipped", "m2", "pooled"]) {
            const R = rows.filter((r) => r.scale === s && (g === "pooled" || r.target === g));
            const L = R.filter(labelled);
            const right = R.filter((r) => r.lifted.cls === "right");
            const kept = (f) => L.filter((r) => keeps(f, { rms: r.lifted.rms, inliers: r.lifted.inliers, s: r.lifted.s })).length;
            let F;
            if (!L.length) F = "no such fits";
            else if (!right.length) F = "no right fits";
            else {
                const lo = Math.max(...right.map((r) => r.lifted.rms));
                const hi = Math.min(...L.map((r) => r.lifted.rms));
                F = lo < hi ? `[${f4(lo)}, ${f4(hi)})` : `none (largest right ${f4(lo)}, smallest labelled ${f4(hi)})`;
            }
            out.push(`${s.toFixed(3)} ${g}: labelled ${L.length} (large ${L.filter((r) => r.lifted.cls === "large").length}, small ${L.filter((r) => r.lifted.cls === "small").length}); kept by 0.6 ${L.filter((r) => r.shipped.ok).length}; kept by ${named.map((f) => `${f.id} ${kept(f)}`).join(", ")}; F ${F}`);
            if (s === 0.45 && g === "pooled") {
                fatal = null;
                const sh = L.filter((r) => r.target === "shipped").length;
                if (L.length !== 13 || sh !== 5 || F !== "[0.3906, 0.4236)") fatal = `at 0.45 pooled: ${L.length} labelled (${sh} shipped), F ${F}; expected 13 (5 shipped, 8 M2) and [0.3906, 0.4236)`;
            }
        }
    }
    if (fatal) {
        console.error(`label92-scaled: FATAL ${fatal}`);
        process.exit(1);
    }
    out.push("fatal check at 0.45: pooled 13 (5 shipped, 8 M2), F [0.3906, 0.4236): passed");
    console.log(out.join("\n"));
})();
