/** The report's tables, in Italian, from the saved results. usage: node r5-report.mjs  (writes out/hand-tables.txt); check-figures.mjs imports tables() */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const n = (x, d = 2) => x.toFixed(d).replace("-", "−").replace(".", ",");
const med = (x) => { const y = [...x].sort((a, b) => a - b); return (y[(y.length - 1) >> 1] + y[y.length >> 1]) / 2; };
export function tables() {
    const { conditions: c, beside375: b } = J("out/hand.json");
    const text = readFileSync(new URL("out/hand.txt", import.meta.url), "utf8");
    const yes = (x) => (x ? "**vale**" : "**non vale**");
    const w3 = (q) => `${q.wrong} su ${q.judged}`;
    const L = [];
    L.push("| condizione | soglia | risultato | |", "| --- | --- | --- | --- |");
    L.push(`| 1. meno interruzioni, T | almeno −30% e −1 al minuto; scende su 2 video, non sale su nessuno | −${n(100 * c.c1.less, 1)}% e −${n(c.c1.fewer)}; scende su ${c.c1.falls}, sale su ${c.c1.rises} | ${yes(c.c1.ok)} |`);
    L.push(`| 2. non insegue di meno, T | quota \`TRACK\` più alta in 7 partenze su 8 | più alta in ${c.c2.higher} su 8 | ${yes(c.c2.ok)} |`);
    L.push(`| 3. secondi tentativi sbagliati, T e F | nessuno, sotto i 50 fotogrammi distinti | T: ${w3(c.c3.T)}; F: ${w3(c.c3.F)} | ${yes(c.c3.ok)} |`);
    L.push(`| 4. pose sbagliate ogni 1.000 passi accettati, T e F | al più quelle di S più 1 | T: S ${n(c.c4.T.S.per1000)}, Z ${n(c.c4.T.Z.per1000)}; F: S ${n(c.c4.F.S.per1000)}, Z ${n(c.c4.F.Z.per1000)} | ${yes(c.c4.ok)} |`);
    L.push(`| 5. costo, T | al più 10 secondi tentativi ogni 100 fotogrammi, su ogni video | il peggiore ${n(Math.max(...Object.values(c.c5.perClip).map((x) => x.worst)))} | ${yes(c.c5.ok)} |`);
    L.push(`| 6. F non contraddice | la mediana delle differenze non sale | ${n(c.c6.change)} al minuto | ${yes(c.c6.ok)} |`, "");
    L.push("| ritmo, video | interruzioni al minuto, S → Z | momenti distinti, S → Z | attesa di una posa nuova, secondi al minuto, S → Z | secondi tentativi eseguiti / tenuti (fotogrammi distinti) |", "| --- | ---: | ---: | ---: | ---: |");
    const per = (p, name) => { const m = text.match(new RegExp(`^   ${p} ${name}: S (\\d+) \\[(\\d+)\\], ([\\d.]+) s \\(([\\d.]+) s\\); Z (\\d+) \\[(\\d+)\\], ([\\d.]+) s \\(([\\d.]+) s\\); (\\d+) / (\\d+) \\[(\\d+)\\]`, "m")); return m.slice(1).map(Number); };
    const sec = J("out/hand-seconds.json");
    for (const p of ["T", "F"]) for (const name of ["hand-near", "hand-far", "hand-dim", "all"]) {
        const q = per(p, name);
        const r = (i) => (name === "all" ? med((p === "T" ? c.c1 : c.c6).perStart.map((x) => (i ? x.Z : x.S))) : sec[p][name][i ? "Z" : "S"]);
        const lab = name === "all" ? `**${p}, insieme**` : `${p}, \`${name}\``;
        L.push(`| ${lab} | ${n(r(0))} → ${n(r(1))} | ${q[1]} → ${q[5]} | ${n(q[2])} → ${n(q[6])} | ${q[8]} / ${q[9]} (${q[10]}) |`);
    }
    L.push("");
    L.push("| partenza | " + [0, 1, 2, 3, 4, 5, 6, 7].join(" | ") + " |", "| --- |" + " ---: |".repeat(8));
    L.push("| T, interruzioni al minuto, S → Z | " + c.c1.perStart.map((x) => `${n(x.S)} → ${n(x.Z)}`).join(" | ") + " |");
    L.push("| T, quota `TRACK` %, S → Z | " + c.c2.shares.map((x) => `${n(100 * x.S)} → ${n(100 * x.Z)}`).join(" | ") + " |");
    L.push("| F, interruzioni al minuto, S → Z | " + c.c6.perStart.map((x) => `${n(x.S)} → ${n(x.Z)}`).join(" | ") + " |", "");
    L.push(`<!-- 3,75 px: condizione 3, T ${w3(b.c3.T)}, F ${w3(b.c3.F)}; condizione 4, T S ${n(b.c4.T.S.per1000)} (${b.c4.T.S.wrong}), Z ${n(b.c4.T.Z.per1000)} (${b.c4.T.Z.wrong}); F ${b.c4.F.S.wrong} e ${b.c4.F.Z.wrong} -->`);
    return L.join("\n");
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    // interruptions per minute, clip by clip, the medians of the starts, from the rows
    const out = {};
    for (const p of ["T", "F"]) { out[p] = {}; for (const c of ["hand-near", "hand-far", "hand-dim"]) { const t = J(`out/times/${c}.json`); out[p][c] = {}; for (const a of ["S", "Z"]) out[p][c][a] = med([0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const R = readFileSync(new URL(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l)); return (60 * R.filter((r, i) => i && r.state !== "TRACK" && R[i - 1].state === "TRACK").length) / (t.at(-1) - t[k]); })); } }
    writeFileSync(new URL("out/hand-seconds.json", import.meta.url), JSON.stringify(out));
    const t = tables(); writeFileSync(new URL("out/hand-tables.txt", import.meta.url), t + "\n"); console.log(t);
}
