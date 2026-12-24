// The check of this record's figures. usage: REPORTS=<folder of the two Italian reports' folders> node record-check.mjs [record.md]
// 1. Every number and hash of the record is in one of the two reports, in a committed output, or is a folder's total in
//    not-committed.tsv: by value, not by place. The digits inside a hash do not make a number known. Left out: the
//    quotes of #316's comments, the links' addresses, the commands, and references to an issue or a pull request
//    (# and digits), which are not figures.
// 2. Every paragraph, list item and table row of the reports that has numbers has one in the record with the same
//    numbers in the same order. The ones without are listed, to be read by hand; they do not fail the check.
//    The record's dated notes are left out of this part.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname, REPORTS = process.env.REPORTS;
if (!REPORTS) throw new Error("REPORTS is not set");
const FOLDERS = ["2026-12-24-316-exit-reading", "2026-12-24-316-tablet-pace"];
const read = (p) => readFileSync(p, "utf8").replace(/\r/g, "");
const record = read(process.argv[2] ?? join(HERE, "../2026-12-24-316-m17-exit-readings.md"));
const reports = [join(REPORTS, FOLDERS[0], "lettura-316.md"), join(REPORTS, FOLDERS[1], "ritmo-tablet-316.md")].map(read);
const HASH = /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*[0-9])[0-9a-f]{7,64}\b/g;
// Numbers as values: "8.248" and "0,079" in Italian are "8,248" and "0.079" in English.
const it = (s) => (s.replace(HASH, " ").match(/0\.\d+|\d{1,3}(?:\.\d{3})+(?!\d)|\d+,\d+|\d+/g) ?? []).map((x) => (/^0\./.test(x) ? +x : +x.replace(/\./g, "").replace(",", ".")));
const en = (s) => (s.replace(HASH, " ").match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+\.\d+|\d+/g) ?? []).map((x) => +x.replace(/,/g, ""));
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const outputs = FOLDERS.flatMap((f) => files(join(HERE, f))).filter((f) => /\.(txt|json|tsv|sha256)$/.test(f)).map(read);
const known = new Set([...reports.flatMap(it), ...outputs.flatMap((s) => (s.replace(HASH, " ").match(/\d+(?:\.\d+)?/g) ?? []).map(Number))]);
for (const f of FOLDERS) {
    const total = {};
    for (const l of read(join(HERE, f, "not-committed.tsv")).trim().split("\n").slice(1)) {
        const [name, bytes] = l.split("\t"), d = name.replace(/[^/]*$/, "");
        total[d] = (total[d] ?? 0) + Number(bytes);
    }
    Object.values(total).forEach((t) => known.add(t));
}
const texts = [...reports, ...outputs].join("\n");

const lines = record.replace(/^```[\s\S]*?^```$/gm, "").replace(/\]\([^)]*\)/g, "]").split("\n").filter((l) => !/^>/.test(l));
let n = 0;
const missing = [];
lines.forEach((l) => {
    for (const h of l.match(HASH) ?? []) { n++; if (!texts.includes(h)) missing.push(`${h} | ${l.slice(0, 100)}`); }
    for (const x of en(l.replace(/#\d+/g, " "))) { n++; if (!known.has(x)) missing.push(`${x} | ${l.slice(0, 100)}`); }
});
console.log(`1. ${n} numbers and hashes in the record, ${missing.length} not found`);
for (const m of missing) console.log(`   NOT FOUND ${m}`);

// A block: a table row, a list item or a paragraph, its wrapped lines joined.
const blocks = (s) => {
    const out = [];
    let open = false;
    for (const l of s.split("\n")) {
        if (/^\s*$|^```|^#|^---$/.test(l)) open = false;
        else if (/^\|/.test(l)) { out.push(l); open = false; }
        else if (/^\s*- |^>/.test(l) || !open) { out.push(l); open = true; }
        else out[out.length - 1] += " " + l.trim();
    }
    return out;
};
const have = new Set(blocks(record.replace(/^ +_Notes?, [^_]*_$/gm, "")).map((b) => en(b).join(" ")));
let m = 0;
const alone = [];
for (const r of reports) for (const b of blocks(r)) { const k = it(b); if (!k.length) continue; m++; if (!have.has(k.join(" "))) alone.push(b); }
console.log(`2. ${m} blocks with numbers in the two reports, ${alone.length} without a block of the same numbers in the record`);
for (const b of alone) console.log(`   ${b.slice(0, 260).trimEnd()}`);
process.exit(missing.length ? 1 : 0);
