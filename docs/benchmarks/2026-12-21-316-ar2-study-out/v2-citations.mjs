/**
 * Every `file:line` the report cites: the file exists in the checkout it belongs to, and has that
 * many lines. AR2 paths (`lib/`, `include/`) are read in the shallow clone of WebARKitLib; ours
 * (`packages/`, `examples/`, `docs/`, and `src/` or `bin/` under `packages/nft-tracker/`) in the
 * study's worktree. A bare `:123-140` continues the file cited before it.
 *
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/v2-citations.mjs
 *
 * It checks that a citation points at lines that exist, not what they say: that was read by the
 * agents that checked each cell, and for the lines listed under Tabella 11 by hand.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const AR2 = process.env.AR2_CLONE ?? "D:/kalwalt-github/webarkit-wt/ar2-study-webarkitlib";
const md = readFileSync(join(HERE, "..", "2026-12-21-316-ar2-study.md"), "utf8");
const rootOf = (path) => (/^(lib|include)\//.test(path) ? AR2 : /^(src|bin)\//.test(path) ? join(WT, "packages/nft-tracker") : /^(packages|examples|docs|scripts)\//.test(path) ? WT : null);
const lineCounts = new Map();
const linesOf = (abs) => {
    if (!lineCounts.has(abs)) lineCounts.set(abs, existsSync(abs) ? readFileSync(abs, "utf8").split("\n").length : -1);
    return lineCounts.get(abs);
};
let last = null;
let checked = 0;
const bad = [];
const files = new Set();
for (const m of md.matchAll(/`([^`\s]*):(\d+)(?:-(\d+))?`/g)) {
    const [, path, from, to] = m;
    let file = path;
    if (file === "") {
        if (!last) {
            bad.push(`${m[0]}: a bare line range with no file before it`);
            continue;
        }
        file = last;
    }
    const root = rootOf(file);
    if (root === null) continue; // not a path of either checkout (an output file, a ratio, a time)
    last = file;
    checked++;
    files.add(file);
    const n = linesOf(join(root, file));
    if (n < 0) bad.push(`${m[0]}: ${file} does not exist under ${root}`);
    else if (Number(to ?? from) > n || Number(from) < 1 || (to && Number(to) < Number(from))) bad.push(`${m[0]}: ${file} has ${n} lines`);
}
const text = [`${checked} citations of ${files.size} files checked: the file exists and has the cited lines.`, bad.length ? `${bad.length} BAD:` : "None is bad.", ...bad].join("\n") + "\n";
writeFileSync(join(HERE, "out", "v2-citations.txt"), text);
console.log(text);
if (bad.length) process.exit(1);
