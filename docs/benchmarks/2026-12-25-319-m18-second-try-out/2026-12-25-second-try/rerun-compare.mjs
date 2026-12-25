/**
 * After the loaders' fix (00-fissato-nota-1.md): the rows against the trial's, and the sideways copy against the committed clip.
 * usage: node rerun-compare.mjs  ->  out/rerun-compare.txt
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const L = [];
let bad = 0;
const rd = (t, p, a, k) => readFileSync(U(`out/runs/${t}.${p}.${a}.k${k}.frames.jsonl`), "utf8");
const compare = (x, y, noName) => {
    let rows = 0, same = 0, second = 0;
    const h = createHash("sha256");
    for (const p of ["T", "F"]) for (const a of ["S", "Z"]) for (let k = 0; k < 8; k++) {
        // The rows name the clip's file; the sideways copy has another name.
        const f = (s) => (noName ? s.replace(/^\{"clip":"[^"]*",/gm, "{") : s);
        const [A, B] = [f(rd(x, p, a, k)), f(rd(y, p, a, k))];
        rows += A.split("\n").length - 1;
        second += A.split('"kept":true').length - 1;
        if (A === B) same++;
        h.update(A);
    }
    if (same !== 32) bad++;
    L.push(`${same === 32 ? "IDENTICAL" : "DIFFERENT"}: ${x} and ${y}${noName ? ", but for the file's name" : ", byte for byte"}: ${same} files of 32 (S and Z, T and F, eight starts), ${rows} rows, ${second} second tries kept`);
};
compare("re-fast", "pinball-fast", false);
compare("re-table", "pinball-bench-table", false);
compare("t-sideways", "t-static", true);
const sift = (t) => JSON.parse(readFileSync(U(`out/sift/${t}.json`), "utf8"));
const [a, b] = [sift("t-static"), sift("t-sideways")];
const same = a.frames.filter((f, i) => JSON.stringify(f) === JSON.stringify(b.frames[i])).length;
if (same !== a.frames.length || a.frames.length !== b.frames.length || JSON.stringify([a.source, a.processing]) !== JSON.stringify([b.source, b.processing])) bad++;
L.push(`SIFT: committed ${a.source.join("x")} -> ${a.processing.join("x")}, sideways ${b.source.join("x")} -> ${b.processing.join("x")}; the same estimate on ${same} frames of ${a.frames.length}`);
L.push(bad ? `NOT AS ASKED: ${bad}` : "ALL AS ASKED");
writeFileSync(U("out/rerun-compare.txt"), L.join("\n") + "\n"); console.log(L.join("\n"));
process.exitCode = bad ? 1 : 0;
