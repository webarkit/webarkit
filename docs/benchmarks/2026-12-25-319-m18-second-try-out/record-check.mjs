// The check of this record's figures. usage: REPORTS=<folder of the two Italian reports' folders> node record-check.mjs [record.md]
// #316's script, with this record's reports, and the rule files beside them.
// 1. Every number and hash of the record is in one of the two reports, in a rule file or a note, in a committed output, or
//    is a folder's total in not-committed.tsv: by value, not by place. The digits inside a hash do not make a number known.
//    Left out: the quotes of the rules, which part 3 reads, the links' addresses, the commands, and what is not a figure:
//    references to an issue or a pull request (# and digits), and the numbers of the sections and tables.
// 2. Every paragraph, list item and table row of the reports that has numbers has one in the record with the same
//    numbers in the same order. A line of a report is a block of its own there: the reports are not wrapped.
//    The ones without are listed, to be read by hand; they do not fail the check.
//    The record's dated notes are left out of this part.
// 3. Every line of the rules that the record quotes is in the rule file it is quoted from, as it is there.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname, REPORTS = process.env.REPORTS;
if (!REPORTS) throw new Error("REPORTS is not set");
const FOLDERS = ["2026-12-25-two-starts", "2026-12-25-second-try"];
const read = (p) => readFileSync(p, "utf8").replace(/\r/g, "");
const record = read(process.argv[2] ?? join(HERE, "../2026-12-25-319-m18-second-try.md"));
const reports = [join(REPORTS, FOLDERS[0], "due-partenze.md"), join(REPORTS, FOLDERS[1], "secondo-tentativo.md")].map(read);
const rules = FOLDERS.flatMap((f) => ["00-fissato.md", "00-fissato-nota-1.md", "00-fissato-nota-2.md"].map((n) => read(join(HERE, f, n))));
const HASH = /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*[0-9])[0-9a-f]{7,64}\b/g;
// The numbers of sections and tables are not figures: "table 6.3", "tables 6.1 to 6.8", "tabelle 6.2 e 6.4", "#### 6.3".
const LABEL = /\b(?:tables?|sections?|tabell[ae]|sezion[ei])(?: da)? \d+(?:\.\d+)?(?:(?: and | to | e | a |, )\d+(?:\.\d+)?)*|^#+ \d+(?:\.\d+)?/gim;
// Numbers as values: "8.248" and "0,079" in Italian are "8,248" and "0.079" in English.
const it = (s) => (s.replace(LABEL, " ").replace(HASH, " ").match(/0\.\d+|\d{1,3}(?:\.\d{3})+(?!\d)|\d+,\d+|\d+/g) ?? []).map((x) => (/^0\./.test(x) ? +x : +x.replace(/\./g, "").replace(",", ".")));
const en = (s) => (s.replace(LABEL, " ").replace(HASH, " ").match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+\.\d+|\d+/g) ?? []).map((x) => +x.replace(/,/g, ""));
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const outputs = [join(HERE, "clips.tsv"), ...FOLDERS.flatMap((f) => files(join(HERE, f)))].filter((f) => /\.(txt|json|tsv|sha256)$/.test(f) && !/not-committed/.test(f)).map(read);
// The rules quote the brief in English, so their numbers are read both ways.
const known = new Set([...[...reports, ...rules].flatMap(it), ...rules.flatMap(en), ...outputs.flatMap((s) => (s.replace(HASH, " ").match(/\d+(?:\.\d+)?/g) ?? []).map(Number))]);
for (const f of FOLDERS) {
    const total = {};
    for (const l of read(join(HERE, f, "not-committed.tsv")).trim().split("\n").slice(1)) {
        const [name, bytes] = l.split("\t"), d = name.replace(/[^/]*$/, "");
        total[d] = (total[d] ?? 0) + Number(bytes);
    }
    Object.values(total).forEach((t) => known.add(t));
}
const texts = [...reports, ...rules, ...outputs].join("\n");

const plain = record.replace(/^```[\s\S]*?^```$/gm, "");
const lines = plain.replace(/\]\([^)]*\)/g, "]").split("\n").filter((l) => !/^\s*>/.test(l));
let n = 0;
const missing = [];
lines.forEach((l) => {
    for (const h of l.match(HASH) ?? []) { n++; if (!texts.includes(h)) missing.push(`${h} | ${l.trim().slice(0, 100)}`); }
    for (const x of en(l.replace(/#\d+/g, " "))) { n++; if (!known.has(x)) missing.push(`${x} | ${l.trim().slice(0, 100)}`); }
});
console.log(`1. ${n} numbers and hashes in the record, ${missing.length} not found`);
for (const m of missing) console.log(`   NOT FOUND ${m}`);

// A block: a table row, a list item or a paragraph, its wrapped lines joined.
const blocks = (s) => {
    const out = [];
    let open = false;
    for (const l of s.split("\n")) {
        if (/^\s*$|^\s*```|^#|^---$/.test(l)) open = false;
        else if (/^\s*\|/.test(l)) { out.push(l); open = false; }
        else if (/^\s*- |^>/.test(l) || !open) { out.push(l); open = true; }
        else out[out.length - 1] += " " + l.trim();
    }
    return out;
};
const have = new Set(blocks(record.replace(/^ *_Notes?, [^_]*_$/gm, "")).map((b) => en(b).join(" ")));
let m = 0;
const alone = [];
for (const r of reports) for (const b of r.split("\n")) { const k = it(b); if (!k.length) continue; m++; if (!have.has(k.join(" "))) alone.push(b); }
console.log(`2. ${m} blocks with numbers in the two reports, ${alone.length} without a block of the same numbers in the record`);
for (const b of alone) console.log(`   ${b.slice(0, 260).trimEnd()}`);

const ruleLines = new Set(rules.join("\n").split("\n").map((l) => l.trimEnd()));
const quoted = plain.split("\n").filter((l) => /^\s*> ?\S/.test(l)).map((l) => l.trim());
const changed = quoted.filter((l) => !ruleLines.has(l));
console.log(`3. ${quoted.length} quoted lines, ${changed.length} not in a rule file as they are`);
for (const l of changed) console.log(`   CHANGED ${l.slice(0, 160)}`);
process.exit(missing.length || changed.length ? 1 : 0);
