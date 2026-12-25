/**
 * The report's tables, made from the reading's saved counts and never typed by hand, and the report put together.
 * usage: node r5-report.mjs  ->  out/report-tables.md, and due-partenze.md = rapporto/01-prosa.md + the tables +
 * rapporto/03-controlli.md. check-figures.mjs makes the tables again and asks that the report holds them as they are.
 * The tables are in Italian, as the report is; every number comes from out/read/*.json, out/mirror and out/timing.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SIX, MAIN, QUIET, SEEDS, LIMIT } from "./r1-read.mjs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const med = (v) => {
    const a = [...v].sort((x, y) => x - y);
    const n = a.length;
    return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : NaN;
};
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const sum = (v) => v.reduce((a, b) => a + b, 0);
const min = (v) => v.reduce((a, b) => Math.min(a, b), Infinity);
const max = (v) => v.reduce((a, b) => Math.max(a, b), -Infinity);
const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
/** Italian figures: a decimal comma, a true minus sign, and no sign on a zero. */
const num = (x, d = 2) => x.toFixed(d).replace(".", ",").replace("-", "−");
const sg = (x, d = 2) => (Number(x.toFixed(d)) === 0 ? num(0, d) : (x > 0 ? "+" : "−") + Math.abs(x).toFixed(d).replace(".", ","));
const code = (c) => "`" + c + "`";

export function tables() {
    const runs = new Map(J("out/read/runs.json").map((m) => [`${m.tag}|${m.sched}|${m.arm}|${m.seed}`, m]));
    const get = (c, p, a, k) => runs.get(`${c}|${p}|${a}|${k}`);
    const rule = J("out/read/rule.json");
    const saved = J("out/read/saved.json");
    const losses = J("out/read/losses.json").filter((r) => !r.tag.includes("@"));
    const special = J("out/read/special.json");
    const far = J("out/read/far.json").filter((x) => !x.tag.includes("@") && !x.unjudged && !x.large);
    const mirror = J("out/read/mirror.json");
    const share = (m) => (100 * m.track) / m.processed;
    const diff = (c, p, a) => SEEDS.map((k) => share(get(c, p, a, k)) - share(get(c, p, "S", k)));
    const L = [];
    const say = (x = "") => L.push(x);
    const row = (cells) => say(`| ${cells.join(" | ")} |`);
    const head = (cells, right) => {
        row(cells);
        row(cells.map((_, i) => (right && i > 0 ? "---:" : "---")));
    };
    const SCHED = ["D15", "D25"];

    say("### 6.1 La regola, parte per parte");
    say();
    head(["braccio", "ritmo", "guadagno", "sicurezza", "costo", "tutte e tre"]);
    for (const a of ["Z", "W", "Zx", "Wx"])
        for (const p of SCHED) {
            const r = rule[a][p];
            const worst = max(SIX.map((c) => r.worst[c]));
            row([
                a.length === 1 ? `**${a}**` : `_${a}, accanto_`,
                p,
                `${r.gain ? "sì" : "no"} (${r.up.length} video su 6${r.down.length ? `, ${r.down.length} scendono` : ""})`,
                r.safety ? "sì" : `no (${r.more.length} ${r.more.length === 1 ? "coppia" : "coppie"})`,
                `${r.cost ? "sì" : "no"} (${num(worst)})`,
                r.all ? "sì" : "no",
            ]);
        }
    say();
    say("Guadagno: video dei sei con una mediana di almeno 1 punto, e video degli otto che scendono di più di 0,5. Sicurezza: coppie di video e seme in cui il braccio ha più fotogrammi con una posa lontana di S; le altre due condizioni valgono per tutti. Costo: il seme peggiore sui sei video. Zx e Wx sono Z e W senza la seconda partenza sui passi a cavallo del giro (nota 1): non decidono.");
    say();

    say("### 6.2 Il guadagno: quota `TRACK`, braccio meno S sullo stesso seme");
    say();
    say("Mediana degli 8 semi, in punti; per Z e W anche il seme peggiore. La quota di S è la mediana dei semi, in percento.");
    for (const p of SCHED) {
        say();
        head([p, "quota di S", "Z", "Z, seme peggiore", "W", "W, seme peggiore", "_Zx_", "_Wx_", "_Sp_"], true);
        for (const c of MAIN) {
            const cell = (a) => {
                const m = med(diff(c, p, a));
                const mark = (SIX.includes(c) && m >= 1) || m < -0.5;
                return mark ? `**${sg(m)}**` : sg(m);
            };
            row([code(c), num(med(SEEDS.map((k) => share(get(c, p, "S", k))))), cell("Z"), sg(min(diff(c, p, "Z"))), cell("W"), sg(min(diff(c, p, "W"))), cell("Zx"), cell("Wx"), sg(med(diff(c, p, "Sp")))]);
        }
    }
    say();
    say("In grassetto le mediane che contano per la regola: almeno 1 punto sui sei video, o sotto −0,5 sugli otto. Sp è il tracker spedito con un passo in più addebitato a ogni passo a cavallo del giro che rifiuta: non prova nessuna seconda partenza, e misura di quanto la quota si muove per quel solo ritardo.");
    {
        const s = (c, p) => diff(c, p, "Sp");
        const ts = (a, p) => num(Math.abs(share(get("pinball-tilt-sweep", p, a, 1)) - share(get("pinball-tilt-sweep", p, "S", 1))));
        say(`Per seme Sp va da ${sg(min(s("pinball-bench", "D15")))} a ${sg(max(s("pinball-bench", "D15")))} su ${code("pinball-bench")} a D15, da ${sg(min(s("pinball-bench-table", "D15")))} a ${sg(max(s("pinball-bench-table", "D15")))} su ${code("pinball-bench-table")}, da ${sg(min(s("exit-board", "D15")))} a ${sg(max(s("exit-board", "D15")))} su ${code("exit-board")}. Su ${code("pinball-tilt-sweep")} (seme 1) Sp perde ${ts("Sp", "D15")} punti su D15 e ${ts("Sp", "D25")} su D25; Z ne perde ${ts("Z", "D15")} su D15 e ${ts("Z", "D25")} su D25.`);
        const falls = (a, p) => rule[a][p].seedFalls.length;
        say(`Se "nessuno degli 8" si leggesse sui semi e non sui video, il guadagno non varrebbe nemmeno per Z su D25: ${code("exit")}, seme 8, scende di ${num(Math.abs(min(diff("exit", "D25", "Z"))))} punti (coppie di video e seme sotto −0,5: Z ${falls("Z", "D15")} su D15 e ${falls("Z", "D25")} su D25).`);
        const t41 = (a, p) => med(SEEDS.map((k) => share(get("pinball-bench-table@41", p, a, k)) - share(get("pinball-bench-table@41", p, "S", k))));
        say(`Con l'acquisizione di 41 ms su ${code("pinball-bench-table")}: Z ${sg(t41("Z", "D15"))} su D15 e ${sg(t41("Z", "D25"))} su D25; W ${sg(t41("W", "D15"))} e ${sg(t41("W", "D25"))}.`);
    }
    say();
    {
        const g = J("out/read/gain-nc.json");
        const cells = ["Z", "W"].flatMap((a) => SCHED.map((p) => [a, p]));
        const moved = max(cells.map(([a, p]) => g[a][p].moved));
        const same = cells.every(([a, p]) => g[a][p].holds === g[a][p].holdsWith && g[a][p].holdsWith === rule[a][p].gain);
        const b = g.Z.D15.rows.find((r) => r.clip === "pinball-bench");
        say(`Accanto, senza i fotogrammi il cui passo è a cavallo del giro (${code("out/gain-without-cross.txt")}): le mediane si spostano di al più ${num(moved, 2)} punti; quella di Z su ${code("pinball-bench")} a D15 passa da ${sg(b.with, 3)} a ${sg(b.without, 3)}, ${b.without < 1.0 ? "ancora sotto 1 punto" : "sopra 1 punto"}. L'esito del guadagno ${same ? "è lo stesso in tutte e quattro le celle" : "cambia"}.`);
        say();
    }
    say("Accanto, senza decidere: lo stesso braccio contro Sp sullo stesso seme, cioè contro il tracker spedito con lo stesso ritardo a fine giro. Mediana degli 8 semi, e fra parentesi quadre il seme più basso e il più alto.");
    say();
    head(["braccio meno Sp", "Z, D15", "Z, D25", "W, D15", "W, D25"], true);
    {
        const dsp = (c, p, a) => SEEDS.map((k) => share(get(c, p, a, k)) - share(get(c, p, "Sp", k)));
        const cell = (c, p, a) => {
            const d = dsp(c, p, a);
            return `${sg(med(d))} [${sg(min(d))} .. ${sg(max(d))}]`;
        };
        for (const c of MAIN) row([code(c), cell(c, "D15", "Z"), cell(c, "D25", "Z"), cell(c, "D15", "W"), cell(c, "D25", "W")]);
        const up = (p, a) => SIX.filter((c) => med(dsp(c, p, a)) >= 1.0).length;
        say();
        say(`Contro Sp la mediana di Z è ad almeno 1 punto su ${up("D15", "Z")} dei sei video a D15 e su ${up("D25", "Z")} a D25; quella di W su ${up("D15", "W")} e su ${up("D25", "W")}. Le cadute di W su D25 restano anche contro Sp: ${MAIN.filter((c) => med(dsp(c, "D25", "W")) < -0.5).map((c) => `${code(c)} ${sg(med(dsp(c, "D25", "W")))}`).join(", ") || "nessuna"}. La regola confronta con S, non con Sp.`);
        const same = MAIN.filter((c) => SEEDS.every((k) => get(c, "D15", "S", k).processed === get(c, "D25", "S", k).processed && get(c, "D15", "S", k).track === get(c, "D25", "S", k).track && get(c, "D15", "S", k).heldLoss === get(c, "D25", "S", k).heldLoss));
        say(`Per S, D15 e D25 danno gli stessi conteggi con ogni seme su ${same.length} degli otto video (tutti tranne ${MAIN.filter((c) => !same.includes(c)).map(code).join(", ")}): lì i due ritmi differiscono solo per il tempo addebitato a una seconda partenza.`);
    }
    say();

    say("### 6.3 L'aggancio con Z");
    say();
    say("Perdite di un aggancio in corso, seconde partenze e agganci salvati, senza i passi a cavallo del giro. Totali su 8 semi e 4 giri; fra parentesi quadre i fotogrammi distinti del video. Durata: mediana di un aggancio salvato.");
    for (const p of SCHED) {
        say();
        head([p, "perdite, S → Z", "seconde partenze: eseguite / accettate", "agganci salvati", "durata"], true);
        const tot = { s: 0, z: 0, ds: 0, dz: 0, run: 0, ok: 0, dr: 0, dk: 0, sv: 0, dv: 0 };
        for (const c of MAIN) {
            const S = SEEDS.map((k) => get(c, p, "S", k));
            const Z = SEEDS.map((k) => get(c, p, "Z", k));
            const d = (M, f) => uniq(M.flatMap((m) => m[f])).length;
            const v = { s: sum(S.map((m) => m.heldLossNC)), z: sum(Z.map((m) => m.heldLossNC)), ds: d(S, "heldLossNCFrames"), dz: d(Z, "heldLossNCFrames"), run: sum(Z.map((m) => m.ssNC)), ok: sum(Z.map((m) => m.ssOk - m.ssCrossOk)), dr: d(Z, "ssNCFrames"), dk: d(Z, "ssNCOkFrames"), sv: sum(Z.map((m) => m.savedNC)), dv: d(Z, "savedNCFrames") };
            for (const k of Object.keys(tot)) tot[k] += v[k];
            const sv = saved.filter((x) => x.tag === c && x.sched === p && x.arm === "Z" && !x.cross);
            const dur = sv.length ? (med(sv.map((x) => x.frames)) === 1 ? "1 fotogramma" : `${num(med(sv.map((x) => x.seconds)))} s`) : "–";
            row([code(c), `${v.s} → ${v.z} [${v.ds} → ${v.dz}]`, `${v.run} / ${v.ok} [${v.dr} / ${v.dk}]`, `${v.sv} [${v.dv}]`, dur]);
        }
        row(["**gli otto**", `**${tot.s} → ${tot.z}** [${tot.ds} → ${tot.dz}]`, `${tot.run} / ${tot.ok} [${tot.dr} / ${tot.dk}]`, `${tot.sv} [${tot.dv}]`, ""]);
    }
    say();
    {
        const good = (p) => [sum(MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, "S", k).heldLossNCDetected))), sum(MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, "S", k).heldLossNC)))];
        const one = saved.filter((x) => x.tag === "pinball-bench" && x.sched === "D15" && x.arm === "Z" && !x.cross);
        say(`Delle perdite di S, una rilevazione sullo stesso fotogramma ne ripara ${good("D15")[0]} su ${good("D15")[1]} su D15 e ${good("D25")[0]} su ${good("D25")[1]} su D25. Su ${code("pinball-bench")} a D15 ${one.filter((x) => x.frames === 1).length} agganci salvati su ${one.length} durano un solo fotogramma. Per Z, su D15 e D25 negli otto video, nessuna seconda partenza a cavallo del giro è accettata (${sum(MAIN.flatMap((c) => SCHED.flatMap((p) => SEEDS.map((k) => get(c, p, "Z", k).ssCrossOk))))} su ${sum(MAIN.flatMap((c) => SCHED.flatMap((p) => SEEDS.map((k) => get(c, p, "Z", k).ssCross))))}); per W lo sono su ${code("exit")} (${sum(SCHED.flatMap((p) => SEEDS.map((k) => get("exit", p, "W", k).ssCrossOk)))} su ${sum(SCHED.flatMap((p) => SEEDS.map((k) => get("exit", p, "W", k).ssCross)))}).`);
        {
            const all = (a, p) => sum(MAIN.flatMap((c) => SEEDS.map((k) => get(c, p, a, k).heldLoss)));
            const crossOf = (c, a, p) => sum(SEEDS.map((k) => get(c, p, a, k).crossHeldLoss));
            const cross = (a, p) => sum(MAIN.map((c) => crossOf(c, a, p)));
            const differ = MAIN.filter((c) => SCHED.some((p) => crossOf(c, "S", p) !== crossOf(c, "Z", p)));
            const exitCells = ["S", "Z"].flatMap((a) => SCHED.map((p) => [sum(SEEDS.map((k) => get("exit", p, a, k).crossSteps)), crossOf("exit", a, p)]));
            const exitNone = exitCells.every(([n, l]) => l === 0 && n === exitCells[0][0]);
            const exitSteps = exitCells[0][0];
            say(`Con i passi a cavallo del giro, che la definizione di perdita tenuta comprende, le perdite sono ${all("S", "D15")} per S e ${all("Z", "D15")} per Z su D15, ${all("S", "D25")} e ${all("Z", "D25")} su D25: di queste, a cavallo del giro, ${cross("S", "D15")} per S e ${cross("Z", "D15")} per Z su D15, ${cross("S", "D25")} e ${cross("Z", "D25")} su D25${differ.length ? ` (la differenza fra i due bracci è su ${differ.map(code).join(", ")})` : ""}; di questi totali non do i fotogrammi distinti.${exitNone ? ` Su ${code("exit")} nessun passo a cavallo del giro è una perdita, in nessuno dei due bracci e ritmi.` : ""}`);
        }
        {
            const w = (p) => {
                const t = { s: 0, a: 0, ds: 0, da: 0, run: 0, ok: 0 };
                for (const c of MAIN) {
                    const S = SEEDS.map((k) => get(c, p, "S", k));
                    const W = SEEDS.map((k) => get(c, p, "W", k));
                    const d = (M, f) => uniq(M.flatMap((m) => m[f])).length;
                    t.s += sum(S.map((m) => m.heldLossNC));
                    t.a += sum(W.map((m) => m.heldLossNC));
                    t.ds += d(S, "heldLossNCFrames");
                    t.da += d(W, "heldLossNCFrames");
                    t.run += sum(W.map((m) => m.ssNC));
                    t.ok += sum(W.map((m) => m.ssOk - m.ssCrossOk));
                }
                return t;
            };
            const a = w("D15");
            const b = w("D25");
            say(`Per W, sugli otto video e senza i passi a cavallo del giro: perdite ${a.s} → ${a.a} [${a.ds} → ${a.da}] su D15 e ${b.s} → ${b.a} [${b.ds} → ${b.da}] su D25; seconde partenze eseguite / accettate ${a.run} / ${a.ok} e ${b.run} / ${b.ok}. Video per video, e per B e per ogni fotogramma, in ${code("out/tables.txt")}, sezione 1.`);
        }
        const lost = (c, p, a) => med(SEEDS.map((k) => (100 * get(c, p, a, k).lostState) / get(c, p, a, k).processed));
        const det = (c, p, a) => med(SEEDS.map((k) => (100 * get(c, p, a, k).detect) / get(c, p, a, k).processed));
        say();
        {
            const rowsOf = MAIN.flatMap((c) => SCHED.map((p) => [c, p]));
            const fewer = rowsOf.filter(([c, p]) => det(c, p, "Z") < det(c, p, "S")).length;
            const more = rowsOf.filter(([c, p]) => det(c, p, "Z") > det(c, p, "S"));
            const moreL = rowsOf.filter(([c, p]) => lost(c, p, "Z") > lost(c, p, "S"));
            say(`Sulle ${rowsOf.length} righe di video e ritmo, Z ha meno fotogrammi con una posa da rilevazione di S in ${fewer} e più in ${more.length} (${more.map(([c, p]) => `${code(c)} ${p}`).join(", ")}); più fotogrammi senza posa in ${moreL.length} (${moreL.map(([c, p]) => `${code(c)} ${p}`).join(", ")}).`);
            say();
        }
        say("Fotogrammi senza posa, e con una posa da rilevazione, in percento dei fotogrammi elaborati (mediana dei semi):");
        say();
        head(["video, ritmo", "senza posa, S", "senza posa, Z", "da rilevazione, S", "da rilevazione, Z"], true);
        for (const [c, p] of [["pinball-bench", "D15"], ["pinball-bench", "D25"], ["pinball-bench-table", "D15"], ["pinball-bench-table", "D25"], ["pinball-fast", "D15"], ["exit", "D15"], ["exit-board", "D15"]])
            row([`${code(c)}, ${p}`, num(lost(c, p, "S")), num(lost(c, p, "Z")), num(det(c, p, "S")), num(det(c, p, "Z"))]);
    }
    say();

    say("### 6.4 Le pose lontane");
    say();
    say(`Fotogrammi distinti con una posa accettata lontana almeno ${num(LIMIT)} px del target dalla stima SIFT, per seme (semi 1–8; i video tranquilli hanno il solo seme 1).`);
    say();
    head(["video, ritmo", "S", "Z", "W"]);
    for (const c of [...SIX, "exit", ...QUIET])
        for (const p of SCHED) {
            const seeds = QUIET.includes(c) ? [1] : SEEDS;
            const n = (a) => seeds.map((k) => get(c, p, a, k).farFrames.length);
            if (!["S", "Z", "W"].some((a) => sum(n(a)))) continue;
            const s = n("S");
            const cell = (a) => n(a).map((v, i) => (v > s[i] ? `**${v}**` : `${v}`)).join(" ");
            row([`${code(c)}, ${p}`, s.join(" "), cell("Z"), cell("W")]);
        }
    say();
    {
        const A = (a) => far.filter((x) => x.sched !== "every" && x.arm === a).length;
        say(`In grassetto le coppie in cui il braccio ne ha più di S: sono quelle che fanno cadere la sicurezza. Sugli altri video nessuna posa lontana in S, Z e W. Nessuna posa è rimasta senza stima. Sommando semi e ritmi, i passi lontani sono ${A("S")} per S, ${A("Z")} per Z e ${A("W")} per W.`);
    }
    say();
    {
        const all = [...SIX, "exit", "exit-board", ...QUIET];
        const M = (c, p, a) => (QUIET.includes(c) ? [1] : SEEDS).map((k) => get(c, p, a, k));
        const boardSift = sum(["S", "Z", "W"].flatMap((a) => SCHED.flatMap((p) => M("exit-board", p, a).map((m) => m.farSteps))));
        say(`Su ${code("exit-board")} decide il riferimento di M17; accanto, con la stima SIFT, le pose lontane di S, Z e W su D15 e D25 sono ${boardSift}.`);
        say();
        say("Accanto, e senza decidere: le pose **da rilevazione** lontane dalla stima. Il rilevatore è lo stesso in tutti i bracci, ma i bracci cambiano quali fotogrammi vanno alla rilevazione. Passi sommati sui semi, e fra parentesi quadre i fotogrammi distinti.");
        say();
        const cell = (c, p, a) => `${sum(M(c, p, a).map((m) => m.farDetectSteps))} [${uniq(M(c, p, a).flatMap((m) => m.farDetectFrames)).length}]`;
        const tot = (p, a) => sum(all.flatMap((c) => M(c, p, a).map((m) => m.farDetectSteps)));
        head(["video", "S, D15", "Z, D15", "W, D15", "S, D25", "Z, D25", "W, D25"], true);
        for (const c of all) {
            if (!SCHED.some((p) => ["S", "Z", "W"].some((a) => sum(M(c, p, a).map((m) => m.farDetectSteps))))) continue;
            row([code(c), ...SCHED.flatMap((p) => ["S", "Z", "W"].map((a) => cell(c, p, a)))]);
        }
        row(["**tutti i video**", ...SCHED.flatMap((p) => ["S", "Z", "W"].map((a) => `**${tot(p, a)}**`))]);
        say();
        say(`Per confronto, Sp (lo stesso ritardo a fine giro e nessuna seconda partenza) ne ha ${tot("D15", "Sp")} su D15 e ${tot("D25", "Sp")} su D25: anche questo conteggio si muove per il solo ritardo.`);
    }
    say();
    say("Quali fotogrammi: quelli lontani in S che il braccio non ha sullo stesso seme (evitati) e quelli del braccio che S non ha (nuovi).");
    say();
    head(["video, ritmo", "Z: evitati", "Z: nuovi", "W: evitati", "W: nuovi"]);
    for (const c of [...SIX, "exit", ...QUIET])
        for (const p of SCHED) {
            const seeds = QUIET.includes(c) ? [1] : SEEDS;
            const cells = [];
            for (const a of ["Z", "W"]) {
                const av = uniq(seeds.flatMap((k) => get(c, p, "S", k).farFrames.filter((f) => !get(c, p, a, k).farFrames.includes(f))));
                const nw = uniq(seeds.flatMap((k) => get(c, p, a, k).farFrames.filter((f) => !get(c, p, "S", k).farFrames.includes(f))));
                cells.push(av.join(" ") || "–", nw.join(" ") || "–");
            }
            if (cells.some((x) => x !== "–")) row([`${code(c)}, ${p}`, ...cells]);
        }
    say();
    {
        const has = (a, p) => SEEDS.some((k) => get("pinball-bench-table", p, a, k).farFrames.some((f) => f === 60 || f === 64));
        const who = (p) => ["Z", "W", "Zx", "Wx"].filter((a) => has(a, p));
        say(`Le due pose lontane di S su ${code("pinball-bench-table")} (fotogrammi 60 e 64) non compaiono in Z né in W. Restano però in ${who("D15").join(" e ") || "nessuno"} su D15 e in ${who("D25").join(" e ") || "nessuno"} su D25, cioè senza la seconda partenza a fine giro: a toglierle può essere lo spostamento a fine giro e non la seconda partenza.`);
        say();
    }
    say("Le pose lontane che una seconda partenza ha dato essa stessa (un aggancio salvato, o una posa che sostituisce quella spedita), su D15 e D25:");
    say();
    head(["video, ritmo, braccio", "fotogrammi", "semi", "px del target", "px in vista", "inlier", "a cavallo del giro"]);
    {
        const G = new Map();
        for (const x of far) {
            if (x.sched === "every" || (x.cat !== "saved" && x.cat !== "replaced") || !["Z", "W"].includes(x.arm)) continue;
            const k = `${code(x.tag)}, ${x.sched}, ${x.arm}, ${x.cat === "saved" ? "salvato" : "sostituita"}`;
            const g = G.get(k) ?? { frames: [], seeds: [], eT: [], eV: [], inl: [], cross: 0, n: 0 };
            g.frames.push(x.frame);
            g.seeds.push(x.seed);
            g.eT.push(x.eT);
            g.eV.push(x.eV);
            g.inl.push(x.inliers);
            g.n++;
            if (x.cross) g.cross++;
            G.set(k, g);
        }
        const range = (v, d) => (num(min(v), d) === num(max(v), d) ? num(min(v), d) : `${num(min(v), d)}–${num(max(v), d)}`);
        for (const [k, g] of [...G].sort()) row([k, uniq(g.frames).join(" "), uniq(g.seeds).join(" "), range(g.eT, 1), range(g.eV, 2), uniq(g.inl).join("–"), g.cross === g.n ? "sì" : g.cross ? "in parte" : "no"]);
        const second = far.filter((x) => x.cat === "saved" || x.cat === "replaced");
        const own = far.filter((x) => x.arm === "S");
        say();
        const zw = far.filter((x) => x.sched !== "every" && ["Z", "W"].includes(x.arm) && (x.cat === "saved" || x.cat === "replaced"));
        const s15 = own.filter((x) => x.sched !== "every");
        say(`Con la misura della regola queste pose sono lontane: da ${num(min(zw.map((x) => x.eT)), 1)} a ${num(max(zw.map((x) => x.eT)), 1)} px del target. In vista, cioè sui centri della griglia dentro l'inquadratura (una misura che sta accanto: la regola non la fissa per le pose), sbagliano fra ${num(min(zw.map((x) => x.eV)))} e ${num(max(zw.map((x) => x.eV)))} px; le pose lontane di S, su D15 e D25, fra ${num(min(s15.map((x) => x.eV)))} e ${num(max(s15.map((x) => x.eV)))} px. In tutti i bracci e i ritmi le pose lontane date da una seconda partenza vanno da ${num(min(second.map((x) => x.eV)))} a ${num(max(second.map((x) => x.eV)))} px in vista.`);
        say();
        say("Le coppie di video e seme che fanno cadere la sicurezza, e di che cosa sono fatte: fotogrammi distinti e passi lontani, braccio contro S; e quanti passi lontani del braccio vengono da una seconda partenza, quanti dall'aggancio che segue.");
        say();
        head(["braccio, ritmo, video, seme", "fotogrammi distinti", "passi lontani", "da una seconda partenza", "dall'aggancio che segue"]);
        for (const a of ["Z", "W"])
            for (const p of SCHED)
                for (const c of [...SIX, "exit", ...QUIET])
                    for (const k of QUIET.includes(c) ? [1] : SEEDS) {
                        const x = get(c, p, a, k);
                        const s = get(c, p, "S", k);
                        if (x.farFrames.length > s.farFrames.length) row([`${a}, ${p}, ${code(c)}, ${k}`, `${x.farFrames.length} contro ${s.farFrames.length}`, `${x.farSteps} contro ${s.farSteps}`, `${x.cat.saved[1] + x.cat.replaced[1]}`, `${x.cat.following[1]}`]);
                    }
        say();
        {
            const pairs = (p) => [...SIX, "exit", ...QUIET].flatMap((c) => (QUIET.includes(c) ? [1] : SEEDS).filter((k) => get(c, p, "Sp", k).farFrames.length > get(c, p, "S", k).farFrames.length).map((k) => `${code(c)} seme ${k}`));
            say(`La stessa condizione applicata a Sp, che non prova nessuna seconda partenza: Sp ha più fotogrammi lontani di S in ${pairs("D15").length} coppie su D15 (${pairs("D15").join(", ") || "nessuna"}) e in ${pairs("D25").length} su D25.`);
            const nc = (a, p) => [...SIX, "exit", ...QUIET].flatMap((c) => (QUIET.includes(c) ? [1] : SEEDS).filter((k) => get(c, p, a, k).farFramesNC.length > get(c, p, "S", k).farFramesNC.length)).length;
            const flips = ["Z", "W"].flatMap((a) => SCHED.filter((p) => !rule[a][p].safety && rule[a][p].safetyNC).map((p) => [a, p]));
            const still = ([a, p]) => {
                const miss = [!rule[a][p].gain && "il guadagno", rule[a][p].overNC.length > 0 && "il costo"].filter(Boolean);
                return miss.length ? `per ${a} su ${p}, dove però ${miss.length > 1 ? "mancano" : "manca"} comunque ${miss.join(" e ")}` : `per ${a} su ${p}, che rispetterebbe allora le tre parti su quel ritmo`;
            };
            const opensNC = ["Z", "W"].filter((a) => SCHED.every((p) => rule[a][p].gain && rule[a][p].safetyNC && rule[a][p].overNC.length === 0));
            say(`Senza i passi a cavallo del giro le coppie sono ${nc("Z", "D15")} e ${nc("Z", "D25")} per Z su D15 e D25, ${nc("W", "D15")} e ${nc("W", "D25")} per W. ${flips.length ? `La sicurezza varrebbe allora ${flips.map(still).join("; ")}` : "La sicurezza non varrebbe per nessun braccio in più"}. L'esito della regola ${opensNC.length ? `cambierebbe per ${opensNC.join(" e ")}` : "non cambierebbe: nessun braccio rispetterebbe le tre parti sui due ritmi"}.`);
            const un = ["Z", "W"].flatMap((a) => SCHED.map((p) => `${a} su ${p}: ${rule[a][p].unionMore.map(code).join(", ") || "nessun video"}`));
            say(`Sull'unione degli 8 semi, al posto di ogni seme, il braccio ha più fotogrammi lontani di S su questi video. ${un.join("; ")}.`);
        }
    }
    say();
    {
        const b = (a, p) => (a === "S" || p !== "every" ? SEEDS : [1]).map((k) => get("exit-board", p, a, k).board);
        const mx = (a) => max(SCHED.flatMap((p) => b(a, p).map((x) => x.maxET.eT)));
        const big = sum(["S", "Z", "W", "Zx", "Wx"].flatMap((a) => SCHED.flatMap((p) => b(a, p).map((x) => x.large))));
        const und = (a, p) => sum(b(a, p).map((x) => x.undecided));
        say(`**${code("exit-board")} contro il riferimento di M17:** passi grandi ${big}, in ogni braccio, ritmo e seme. Su D15 e D25 l'errore massimo è ${num(mx("S"))} px del target per S, ${num(mx("Z"))} per Z e ${num(mx("W"))} per W (limite ${num(LIMIT)}). I passi non decisi, cioè più vicini al limite dell'errore proprio del riferimento, sono tutti sotto il limite: ${und("S", "D15")} per S, ${und("Z", "D15")} per Z, ${und("W", "D15")} per W su D15 e ${und("W", "D25")} su D25.`);
    }
    say();

    say("### 6.5 Perché i passi falliscono: le perdite tenute di S");
    say();
    say("Perdite, e fra parentesi coppie distinte di video e fotogramma; senza i passi a cavallo del giro. Errore di una partenza: contro la stima SIFT, sui centri della griglia in vista. Portata: 4 px.");
    say();
    const cls = (r) => (r.eP === null || r.eL === null ? "unjudged" : r.eP > 4 && r.eL <= 4 ? "fault" : r.eP <= 4 && r.eL <= 4 ? "within" : r.eP > 4 && r.eL > 4 ? "beyond" : "pred");
    const key = (r) => `${r.tag}|${r.frame}`;
    const P = ["every", "D15", "D25"];
    const A = (p, cross) => losses.filter((r) => r.sched === p && r.cross === cross);
    const cnt = (X) => `${X.length} (${uniq(X.map(key)).length})`;
    head(["", "ogni fotogramma, seme 1", "D15, semi 1–8", "D25, semi 1–8"], true);
    row(["perdite", ...P.map((p) => cnt(A(p, false)))]);
    for (const [k, name] of [["fault", "colpa della previsione: previsione oltre 4 px, ultima posa entro"], ["within", "tutte e due entro 4 px"], ["beyond", "tutte e due oltre"], ["pred", "previsione entro, ultima posa oltre"]])
        row([name, ...P.map((p) => cnt(A(p, false).filter((r) => cls(r) === k)))]);
    row(["l'ultima posa è la più vicina", ...P.map((p) => cnt(A(p, false).filter((r) => r.eP !== null && r.eL < r.eP)))]);
    row(["la seconda partenza dallo stato di S è accettata", ...P.map((p) => cnt(A(p, false).filter((r) => r.second && r.second.ok)))]);
    row(["tutte e due: ultima posa più vicina e seconda partenza accettata", ...P.map((p) => cnt(A(p, false).filter((r) => r.eP !== null && r.eL < r.eP && r.second && r.second.ok)))]);
    row(["ultima posa più vicina, ma seconda partenza rifiutata", ...P.map((p) => `${A(p, false).filter((r) => r.eP !== null && r.eL < r.eP && !(r.second && r.second.ok)).length}`)]);
    row(["seconda partenza accettata, ma la più vicina era la previsione", ...P.map((p) => `${A(p, false).filter((r) => r.eP !== null && !(r.eL < r.eP) && r.second && r.second.ok).length}`)]);
    row(["dentro il caso \"tutte e due entro 4 px\": ultima posa più vicina / seconda accettata", ...P.map((p) => { const C = A(p, false).filter((r) => cls(r) === "within"); return `${C.filter((r) => r.eL < r.eP).length} / ${C.filter((r) => r.second && r.second.ok).length}`; })]);
    row(["seconda partenza accettata: nella colpa della previsione / con la previsione entro e l'ultima posa oltre", ...P.map((p) => { const ok = (X) => `${X.filter((r) => r.second && r.second.ok).length} su ${X.length}`; return `${ok(A(p, false).filter((r) => cls(r) === "fault"))} / ${ok(A(p, false).filter((r) => cls(r) === "pred"))}`; })]);
    say();
    {
        const X = A("D15", true);
        const acc = X.filter((r) => r.second && r.second.ok);
        const accP = (p) => A(p, true).filter((r) => r.second && r.second.ok);
        say(`A cavallo del giro (ogni fotogramma, D15, D25): ${P.map((p) => cnt(A(p, true))).join(", ")} perdite, con le due partenze oltre 4 px in ${P.map((p) => A(p, true).filter((r) => cls(r) === "beyond").length).join(", ")}; la seconda partenza è accettata in ${P.map((p) => `${accP(p).length} (${uniq(accP(p).map((r) => r.tag)).map(code).join(", ") || "nessun video"})`).join(", ")}, con una posa lontana in ${P.map((p) => accP(p).filter((r) => r.e2T !== null && r.e2T >= LIMIT).length).join(", ")}.`);
        const by = (c, f) => A("D15", false).filter((r) => r.tag === c && cls(r) === f).length;
        const acc15 = (c) => A("D15", false).filter((r) => r.tag === c && r.second && r.second.ok).length;
        const dx = (X) => uniq(X.map(key)).length;
        const ex = (p) => A(p, false).filter((r) => r.tag === "exit");
        const pr = A("D15", false).filter((r) => cls(r) === "pred");
        say(`Su D15: ${code("exit")} ${ex("D15").length} perdite su ${dx(ex("D15"))} fotogrammi distinti, la seconda partenza accettata in ${acc15("exit")}; su ogni fotogramma ${ex("every").length} perdite su ${dx(ex("every"))} fotogrammi distinti, accettata in ${ex("every").filter((r) => r.second && r.second.ok).length}. Previsione entro e ultima posa oltre: ${by("pinball-fast", "pred")} perdite di ${code("pinball-fast")} e ${by("pinball-fast-locked", "pred")} di ${code("pinball-fast-locked")}, su ${dx(pr)} fotogrammi distinti in tutto.`);
        const eight = A("D15", false).filter((r) => MAIN.includes(r.tag));
        const nearW = (p) => A(p, false).filter((r) => r.ePw !== null && r.eLw !== null && r.eLw < r.ePw).length;
        const farSecond = (p) => A(p, false).filter((r) => r.second && r.second.ok && r.e2T !== null && r.e2T >= LIMIT);
        const clsW = (r) => (r.ePw > 4 && r.eLw <= 4 ? "fault" : r.ePw <= 4 && r.eLw <= 4 ? "within" : r.ePw > 4 && r.eLw > 4 ? "beyond" : "pred");
        const G = (p, k) => A(p, false).filter((r) => clsW(r) === k);
        const changed = uniq(P.flatMap((p) => A(p, false).filter((r) => clsW(r) !== cls(r)).map((r) => r.tag)));
        say(`Sull'intera griglia, al posto dei soli centri in vista (ogni fotogramma, D15, D25): l'ultima posa resta la più vicina in ${P.map(nearW).join(", ")} perdite, ma le classi cambiano. La colpa della previsione sarebbe ${P.map((p) => cnt(G(p, "fault"))).join(", ")}, con la seconda partenza accettata in ${P.map((p) => G(p, "fault").filter((r) => r.second && r.second.ok).length).join(", ")}; tutte e due entro 4 px ${P.map((p) => cnt(G(p, "within"))).join(", ")}; tutte e due oltre ${P.map((p) => cnt(G(p, "beyond"))).join(", ")}; previsione entro e ultima posa oltre ${P.map((p) => cnt(G(p, "pred"))).join(", ")}. Le perdite che cambiano classe sono tutte di ${changed.map(code).join(", ")}, dove il poster è in vista solo in parte.`);
        say(`Delle seconde partenze accettate dallo stato di S, danno una posa lontana dalla stima ${P.map((p) => cnt(farSecond(p))).join(", ")}.`);
        say(`Le ${A("D15", false).length} perdite di D15 sono le ${eight.length} degli otto video (tabella 6.3) più ${A("D15", false).length - eight.length} di ${uniq(A("D15", false).filter((r) => !MAIN.includes(r.tag)).map((r) => r.tag)).map(code).join(", ")}.`);
    }
    say();
    say("I fotogrammi 191 e 271 di `pinball-bench` nel braccio S (passi accettati): le due partenze contro la stima SIFT.");
    say();
    head(["fotogramma, ritmo", "semi", "previsione, px", "ultima posa, px", "passo spedito: inlier, px del target", "seconda partenza: inlier, px del target"]);
    for (const [f, p] of [[191, "every"], [191, "D15"], [271, "every"], [271, "D15"], [271, "D25"]]) {
        const X = special.filter((r) => r.tag === "pinball-bench" && r.frame === f && r.sched === p && r.arm === "S" && r.held);
        if (!X.length) continue;
        const r = X[0];
        row([`${f}, ${p === "every" ? "ogni fotogramma" : p}`, uniq(X.map((x) => x.seed)).join(" "), num(r.eP), num(r.eL), `${r.shipped.inliers}; ${num(r.e1T, 1)}`, r.second ? `${r.second.inliers}; ${num(r.e2T, 1)}` : "non provata"]);
    }
    say();

    say("### 6.6 Il costo");
    say();
    say("Seconde partenze ogni 100 fotogrammi elaborati, seme peggiore; fra parentesi il massimo in un secondo.");
    say();
    head(["video", "Z, D15", "Z, D25", "W, D15", "W, D25"], true);
    for (const c of MAIN) {
        const cell = (a, p) => {
            const w = rule[a][p].worst[c];
            const mps = max(SEEDS.map((k) => get(c, p, a, k).maxPerSecond));
            return `${SIX.includes(c) && w > 10 ? `**${num(w)}**` : num(w)} (${mps})`;
        };
        row([SIX.includes(c) ? code(c) : `_${code(c)}, non decide_`, cell("Z", "D15"), cell("Z", "D25"), cell("W", "D15"), cell("W", "D25")]);
    }
    say();
    {
        const cells = ["Z", "W"].flatMap((a) => SCHED.map((p) => [a, p]));
        const list = (key, val) => cells.flatMap(([a, p]) => rule[a][p][key].map((c) => `${a} su ${code(c)} a ${p} (${num(val(a, p, c))})`));
        const om = list("overMedian", (a, p, c) => rule[a][p].costMedian[c]);
        const on = list("overNC", (a, p, c) => rule[a][p].worstNC[c]);
        const same = cells.every(([a, p]) => (rule[a][p].over.length === 0) === (rule[a][p].overMedian.length === 0) && (rule[a][p].over.length === 0) === (rule[a][p].overNC.length === 0));
        say(`Accanto, sui sei video: con la mediana dei semi al posto del seme peggiore, sopra 10 ${om.length ? `resta ${om.join(", ")}` : "non resta nessuna cella"}; senza le seconde partenze sui passi a cavallo del giro, ${on.length ? `resta ${on.join(", ")}` : "nessuna"}. L'esito del costo ${same ? "non cambia in nessuno dei due modi" : "cambia"}.`);
    }
    say();
    {
        const a = [];
        const b = [];
        for (const c of MAIN) {
            const f = `out/timing/timing-${c}.every.B.s1.json`;
            if (!existsSync(U(f))) continue;
            for (const t of J(f)) if (t[1] !== null) (a.push(t[0]), b.push(t[0] + t[1]));
        }
        a.sort((x, y) => x - y);
        b.sort((x, y) => x - y);
        say(`**Tempi sul desktop,** un processo alla volta, braccio B, ogni fotogramma, seme 1, ${a.length} passi tenuti su tutti e sei i giri (l'unica cifra delle tabelle da 6.1 a 6.8 che non è sui giri 1–4): un passo solo ${num(med(a), 3)} ms in mediana e ${num(pct(a, 0.95), 3)} al 95° percentile; con la seconda partenza ${num(med(b), 3)} e ${num(pct(b, 0.95), 3)}. Rapporti ${num(med(b) / med(a))} e ${num(pct(b, 0.95) / pct(a, 0.95))}.`);
        const d = (p) => share(get("pinball-bench", p, "B", 1)) - share(get("pinball-bench", p, "S", 1));
        say();
        say(`**B non è un tetto sui ritmi del tablet:** su ${code("pinball-bench")} a D15 la sua quota è ${num(Math.abs(d("D15")))} punti sotto quella di S (seme 1); su ogni fotogramma, dove nulla si addebita, è ${num(d("every"))} sopra, come Z e W.`);
    }
    say();

    say("### 6.7 I fotogrammi specchiati");
    say();
    {
        const t = (k) => sum(Object.values(mirror).map((m) => m[k][0]));
        say(`Da ogni stato tenuto di S (ogni fotogramma, seme 1, gli otto video, giri 1–4), le due partenze sul fotogramma specchiato: ${t("states")} stati, ${sum(Object.values(mirror).map((m) => m.states[1]))} fotogrammi distinti. Accettazioni della partenza spedita ${t("shipped")}, della seconda ${t("second")}, della seconda dove la spedita è rifiutata ${t("extra")}. Sui soli stati in cui il braccio la eseguirebbe: Z in ${t("states") - t("shipped")} stati su ${t("states")}, W in ${t("wRuns")}, perché la partenza spedita non è mai accettata; le accettazioni sono le stesse, ${t("extra")}. Il test passa ma mostra poco.`);
    }
    say();

    say("### 6.8 Contro la prova della chat (D15, seme 1, senza addebito)");
    say();
    head(["video", "S", "Z senza addebito", "perdite, S → Z", "Z con l'addebito"], true);
    for (const c of SIX) {
        const s = get(c, "D15", "S", 1);
        const z0 = get(c, "D15", "Z0", 1);
        row([code(c), num(share(s)), num(share(z0)), `${s.heldLossNC} → ${z0.heldLossNC}`, num(share(get(c, "D15", "Z", 1)))]);
    }
    say();
    say("**Le prime tre colonne sono quelle della chat,** al decimo di punto e alla perdita. Le mie cifre differiscono dalle sue solo per l'addebito.");
    say();
    return L.join("\n") + "\n";
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
    const t = tables();
    writeFileSync(U("out/report-tables.md"), t);
    const prosa = readFileSync(U("rapporto/01-prosa.md"), "utf8");
    const controlli = readFileSync(U("rapporto/03-controlli.md"), "utf8");
    writeFileSync(U("due-partenze.md"), `${prosa.trimEnd()}\n\n## 6. Tabelle, file e come rieseguire\n\nLe tabelle da 6.1 a 6.8 sono fatte da \`r5-report.mjs\` dai conteggi salvati, non copiate a mano. Quote in percento, differenze in punti; giri 1–4 di sei.\n\n${t}${controlli.trimEnd()}\n`);
    console.log(`out/report-tables.md ${t.split("\n").length} lines; due-partenze.md written`);
}
