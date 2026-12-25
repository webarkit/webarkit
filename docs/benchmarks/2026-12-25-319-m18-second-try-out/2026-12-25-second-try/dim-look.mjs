/** Beside: where on F hand-dim the arm Z spends more time without a fresh pose than S. usage: node dim-look.mjs  (writes out/hand-dim-f.txt) */
import { readFileSync, writeFileSync } from "node:fs";
const L = []; const say = (s) => (L.push(s), console.log(s));
const rows = (c, p, a, k) => readFileSync(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const c = "hand-dim", p = "F";
// non-TRACK frames per second of clip, both arms, all starts
const bin = { S: {}, Z: {} };
for (const a of ["S", "Z"]) for (let k = 0; k < 8; k++) for (const r of rows(c, p, a, k)) if (r.state !== "TRACK") { const s = Math.floor(r.media); bin[a][s] = (bin[a][s] ?? 0) + 1; }
const ss = [...new Set([...Object.keys(bin.S), ...Object.keys(bin.Z)])].map(Number).sort((a, b) => a - b);
say("frames that are not TRACK, over the eight starts, by second of the clip (S > Z), where they differ: " + ss.filter((s) => (bin.S[s] ?? 0) !== (bin.Z[s] ?? 0)).map((s) => `${s}: ${bin.S[s] ?? 0} > ${bin.Z[s] ?? 0}`).join("; "));
const show = (a, k, f, t) => rows(c, p, a, k).filter((r) => r.frame >= f && r.frame <= t).map((r) => r.frame + (r.state === "TRACK" ? (r.kept ? "K" : "t") : r.state === "DETECT" ? "D" : "L") + (r.charged && !r.kept ? "x" : "") + (r.sh ? ":" + (r.sh.inliers ?? "?") : "")).join(" ");
const kept = {};
for (let k = 0; k < 8; k++) for (const r of rows(c, p, "Z", k)) if (r.kept) (kept[r.frame] ??= []).push(k);
say("second tries kept, frame [starts]: " + Object.entries(kept).map(([f, k]) => `${f} [${k.join("")}]`).join("; "));
globalThis.show = show;
const [a0, b0] = process.argv.slice(2).map(Number);
if (a0) for (const k of [0, 1]) for (const a of ["S", "Z"]) say(`k${k} ${a}: ${show(a, k, a0, b0)}`);
writeFileSync("out/hand-dim-f.txt", L.join("\n") + "\n");
