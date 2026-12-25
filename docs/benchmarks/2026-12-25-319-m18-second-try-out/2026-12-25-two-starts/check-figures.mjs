/**
 * Every figure of the report must be in a saved output. usage: node check-figures.mjs [report]  (default due-partenze.md)
 * - a decimal figure (Italian comma) must be a rounding of a number in the saved outputs;
 * - a whole number of three digits or more must be there as written.
 * - the tables 6.1 to 6.8 must be the ones r5-report.mjs makes from the saved counts: they are made again here, and
 *   every line of them must be in the report as it is (the rule's own counts are words and small numbers there).
 * Skipped: what is in a code span (file names, hashes, commands), issue numbers after "#", and dates.
 * The saved outputs: out/tables.txt, out/check-m17.txt, out/negatives.txt, out/sift/*.txt, out/timing/same-rows.txt,
 * out/pictures-list.txt, out/pictures-seen.txt, out/checks.txt, out/recount-compare.txt, out/gain-without-cross.txt,
 * check/*.txt but check/report-*, which are the records and diffs of the page itself.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { tables } from "./r5-report.mjs";
const U = (p) => new URL(p, import.meta.url);
const files = [
    "out/tables.txt",
    "out/check-m17.txt",
    "out/negatives.txt",
    "out/timing/same-rows.txt",
    "out/pictures-list.txt",
    "out/pictures-seen.txt",
    "out/checks.txt",
    "out/audit-rows.txt",
    "out/check-sift.txt",
    "check/review/posthoc.out.txt",
    "out/recount-compare.txt",
    "out/gain-without-cross.txt",
    ...readdirSync(U("out/sift/"))
        .filter((f) => /^(pinball|exit).*\.txt$/.test(f))
        .map((f) => "out/sift/" + f),
    ...(existsSync(U("check/")) ? readdirSync(U("check/")).filter((f) => f.endsWith(".txt") && !f.startsWith("report-")).map((f) => "check/" + f) : []),
].filter((f) => existsSync(U(f)));
const text = files.map((f) => readFileSync(U(f), "utf8")).join("\n");
const decimals = (text.match(/\d+\.\d+/g) ?? []).map(Number);
const wholes = new Set(text.match(/\d+/g) ?? []);
const report = readFileSync(process.argv[2] ? process.argv[2] : U("due-partenze.md"), "utf8");
// Out of the check: code spans, issue numbers, dates.
const t = report
    .replace(/```[\s\S]*?```/g, (m) => " ".repeat(m.length))
    .replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length))
    .replace(/#\d+/g, (m) => " ".repeat(m.length))
    .replace(/\b\d{1,2} (gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre) \d{4}\b/g, (m) => " ".repeat(m.length));
let n = 0;
let bad = 0;
const ctx = (i, l) => report.slice(Math.max(0, i - 45), i + l + 25).replace(/\n/g, " ");
for (const m of t.matchAll(/\d+,\d+(?![\d,])/g)) {
    if (/^\d+, /.test(m[0])) continue;
    n++;
    const [, d] = m[0].split(",");
    const v = Number(m[0].replace(",", "."));
    const h = 0.5000001 * 10 ** -d.length;
    if (!decimals.some((x) => Math.abs(x - v) <= h)) {
        bad++;
        console.log("NOT FOUND", m[0], "|", ctx(m.index, m[0].length));
    }
}
for (const m of t.matchAll(/(?<![\d,.])\d{3,}(?![\d]|,\d)/g)) {
    n++;
    if (!wholes.has(m[0])) {
        bad++;
        console.log("NOT FOUND", m[0], "|", ctx(m.index, m[0].length));
    }
}
console.log(`${n} figures (decimals, and whole numbers of three digits or more) looked for in ${files.length} saved outputs, ${bad} not found`);
const have = new Set(report.split("\n"));
const made = tables().split("\n").filter((l) => l.trim());
const missing = made.filter((l) => !have.has(l));
for (const l of missing) console.log("TABLE LINE NOT AS MADE |", l.slice(0, 150));
console.log(`${made.length} lines of the tables 6.1 to 6.8 made again from the saved counts, ${missing.length} not in the report as made`);
process.exit(bad || missing.length ? 1 : 0);
