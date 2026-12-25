/**
 * Every figure of the report must be in a saved output of Part B. usage: node check-figures.mjs [report]
 * - a decimal (Italian comma) must be a rounding of a number in the saved outputs, at the report's own decimals;
 * - a whole number of two digits or more must be there as written ("1.000" is read as 1000);
 * - the two tables must be the ones r5-report.mjs makes again from the saved results, line by line.
 * Skipped: code spans and blocks, "g mese aaaa" dates, times of the day (14:50, 18:02) and clip times 0:50, which are the maintainer's.
 * A figure can be found and still be said of the wrong thing: the independent reading looks at that.
 */
import { readFileSync, readdirSync } from "node:fs";
import { tables } from "./r5-report.mjs";
const U = (p) => new URL(p, import.meta.url);
const files = ["out/hand.txt", "out/hand-gate.txt", "out/hand-audit.txt", "out/hand-beside.txt", "out/hand-waits.txt", "out/hand-beside-2.txt", "out/clip-facts-b.txt", "out/hand-pictures/key.txt", "out/hand-pictures/judgement.txt", "out/hand-pictures/counts.txt", "out/view/unjudged.txt", "out/threshold.txt", "out/recount-compare.txt", "recount/recount.txt"];
const text = files.map((f) => readFileSync(U(f), "utf8")).join("\n");
const decimals = (text.match(/\d+\.\d+/g) ?? []).map(Number);
const wholes = new Set(text.match(/(?<![\d.])\d+(?!\.\d|\d)/g) ?? []);
const report = readFileSync(process.argv[2] ?? U("secondo-tentativo.md"), "utf8");
const blank = (m) => " ".repeat(m.length);
const t = report.replace(/```[\s\S]*?```/g, blank).replace(/`[^`\n]*`/g, blank).replace(/\b\d{1,2} dicembre \d{4}\b/g, blank).replace(/\b\d{1,2}:\d{2}\b/g, blank);
let n = 0, bad = 0;
const miss = (m) => { bad++; console.log("NOT FOUND", m[0], "|", report.slice(Math.max(0, m.index - 45), m.index + m[0].length + 25).replace(/\n/g, " ")); };
for (const m of t.matchAll(/\d+,\d+/g)) { n++; const v = Number(m[0].replace(",", ".")), h = 0.5000001 * 10 ** -m[0].split(",")[1].length; if (!decimals.some((x) => Math.abs(x - v) <= h)) miss(m); }
for (const m of t.matchAll(/(?<![\d,.])(?:\d{1,3}(?:\.\d{3})+|\d{2,})(?![\d]|,\d)/g)) { n++; if (!wholes.has(m[0].replace(/\./g, ""))) miss(m); }
const have = new Set(report.split("\n"));
const made = tables().split("\n\n").slice(0, 2).join("\n").split("\n");
const gone = made.filter((l) => !have.has(l));
for (const l of gone) console.log("TABLE LINE NOT AS MADE |", l.slice(0, 150));
console.log(`${n} figures looked for in ${files.length} saved outputs, ${bad} not found; ${made.length} table lines made again, ${gone.length} not in the report as made`);
process.exitCode = bad || gone.length ? 1 : 0;
