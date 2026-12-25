/**
 * Fatal check 1, second half: arm S's rows against the rows M17's second reading saved, on the fields M17 had,
 * and M17's own counts at seed 1. usage: node check-m17.mjs  ->  out/check-m17.txt
 * M17's rows: ../2026-12-24-316-tablet-pace/out/runs/<clip>.<schedule>.s<seed>.{frames,steps}.jsonl (a4-pace.mjs).
 * Not compared: `src`, `dst` and `weights` of M17's step rows, which a5-starts.mjs does not save; and the fields
 * a5-starts.mjs appends.
 * M17's rows are not in the repository: before a file is compared, its SHA-256 must be the one M17's record
 * lists for it (not-committed.tsv, read from the repository at d294870 with `git show`, never from a checkout).
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const M17 = "../2026-12-24-316-tablet-pace/out/runs/";
const MINE = {
    frames: [
        "arm",
        "seed",
        "k",
        "time",
        "held",
        "Ht",
        "sh",
        "ss",
        "wi",
        "H1",
        "H2",
        "pred",
        "last",
        "charged",
    ],
    steps: ["arm", "seed", "kept"],
};
const THEIRS = { frames: [], steps: ["src", "dst", "weights"] };
const strip = (text, drop) =>
    text
        .split("\n")
        .filter(Boolean)
        .map((l) => {
            const o = JSON.parse(l);
            for (const q of drop) delete o[q];
            return JSON.stringify(o) + "\n";
        })
        .join("");
const L = [];
const say = (x = "") => L.push(x);
let bad = 0;
let compared = 0;
const TSV = "docs/benchmarks/2026-12-24-316-m17-exit-readings-out/2026-12-24-316-tablet-pace/not-committed.tsv";
const listed = new Map(
    execFileSync("git", ["-C", "D:/kalwalt-github/webarkit", "show", `d294870:${TSV}`], { maxBuffer: 16 << 20 })
        .toString()
        .split("\n")
        .slice(1)
        .filter(Boolean)
        .map((l) => l.split("\t"))
        .map(([file, , hash]) => [file, hash]),
);
let asListed = 0;
for (const c of ["exit", "exit-board", "pinball-bench"])
    for (const p of ["every", "D15", "D25"])
        for (const k of p === "every" ? [1] : [1, 2, 3, 4, 5, 6, 7, 8])
            for (const w of ["frames", "steps"]) {
                const a = `${M17}${c}.${p}.s${k}.${w}.jsonl`;
                const b = `out/runs/${c}.${p}.S.s${k}.${w}.jsonl`;
                if (!existsSync(U(a)) || !existsSync(U(b))) {
                    bad++;
                    say(`${c} ${p} seed ${k} ${w}: MISSING ${existsSync(U(a)) ? "here" : "M17's"}`);
                    continue;
                }
                const raw = readFileSync(U(a));
                const want = listed.get(`out/runs/${c}.${p}.s${k}.${w}.jsonl`);
                if (want === sha(raw)) asListed++;
                else {
                    bad++;
                    say(`${c} ${p} seed ${k} ${w}: M17's file is not the one its record lists (${want ? "another hash" : "not listed"})`);
                }
                const x = strip(raw.toString("utf8"), THEIRS[w]);
                const y = strip(readFileSync(U(b), "utf8"), MINE[w]);
                compared++;
                if (x !== y) bad++;
                say(
                    `${c} ${p} seed ${k} ${w}: ${y.split("\n").length - 1} rows ${sha(y).slice(0, 16)} ${x === y ? "EQUAL" : "DIFFERENT"}`,
                );
            }
say(`\n${compared} files compared with M17's, ${asListed} of them with the SHA-256 M17's record lists, ${bad} different or missing`);

// M17's own counts at seed 1 (its record's Tables 2.2a and 2.3c), from arm S's rows here.
const JL = (p) =>
    readFileSync(U(p), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
const EX = JSON.parse(
    readFileSync(U("../2026-12-24-316-exit-reading/out/s2-exits-fixed.json"), "utf8"),
);
const counted = (s) => s.loop >= 1 && s.loop <= 4;
const want = {
    "exit-board": { every: 1956, D15: 964, D25: 964 },
    exit: { D15: [8, 1892], D25: [8, 1892] },
};
say("\nM17's counts at seed 1, from arm S's rows:");
for (const p of ["every", "D15", "D25"]) {
    const f = `out/runs/exit-board.${p}.S.s1.steps.jsonl`;
    if (!existsSync(U(f))) continue;
    const n = JL(f)
        .filter(counted)
        .filter((s) => !s.cross).length;
    if (n !== want["exit-board"][p]) bad++;
    say(
        `exit-board ${p}: accepted steps, loops 1 to 4, not across the loop: ${n} (M17: ${want["exit-board"][p]}) ${n === want["exit-board"][p] ? "EQUAL" : "DIFFERENT"}`,
    );
}
for (const p of ["D15", "D25"]) {
    const fs = `out/runs/exit.${p}.S.s1.steps.jsonl`;
    const ff = `out/runs/exit.${p}.S.s1.frames.jsonl`;
    if (!existsSync(U(fs))) continue;
    const E = EX.exit.filter((e) => e.name !== "sinistra");
    const inX = (s) => E.some((e) => s.frame >= e.first && s.frame <= e.last);
    const cas = JL(fs)
        .filter(counted)
        .filter(
            (s) => !s.cross && inX(s) && s.inliers <= 13 && (s.u === null || s.u > 2.246),
        ).length;
    const proc = JL(ff).filter(counted).filter(inX).length;
    const ok = cas === want.exit[p][0] && proc === want.exit[p][1];
    if (!ok) bad++;
    say(
        `exit ${p}: steps in the case / frames processed in the four exits: ${cas} / ${proc} (M17: ${want.exit[p][0]} / ${want.exit[p][1]}) ${ok ? "EQUAL" : "DIFFERENT"}`,
    );
}
say(`\n${bad === 0 ? "ALL EQUAL" : bad + " DIFFERENT OR MISSING"}`);
writeFileSync(U("out/check-m17.txt"), L.join("\n") + "\n");
console.log(L.slice(-10).join("\n"));
process.exit(bad ? 1 : 0);
