import fs from "node:fs";
const O = "D:/kalwalt-github/webarkit/_reports/2026-12-24-316-exit-reading/out/";
const load = (c) => fs.readFileSync(`${O}ext/${c}.s1.steps.jsonl`, "utf8").trim().split("\n").map(JSON.parse);
const uu = (r) => (r.u === null ? Infinity : r.u);
const inL = (r) => r.loop >= 1 && r.loop <= 4;
const isCase = (r, t = 2.246) => r.inliers <= 13 && uu(r) > t;
const nf = (a) => new Set(a.map((r) => r.frame)).size;
const sz = (a) => `${a.length} steps / ${nf(a)} frames`;
const f4 = (x) => (x === Infinity ? "Inf" : x === null || x === undefined ? String(x) : x.toFixed(4));
const G = [];
for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) G.push([((i + 0.5) / 8) * 512 - 0.5, ((j + 0.5) / 8) * 640 - 0.5]);
const P = (H, [x, y]) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
function scale(H, p) { const [X, Y, w] = P(H, p);
  return Math.sqrt(Math.abs(((H[0] - X * H[6]) * (H[4] - Y * H[7]) - (H[1] - X * H[7]) * (H[3] - Y * H[6])) / (w * w))); }
function hull(pts) { const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q) => { const h = []; for (const z of q) { while (h.length > 1 && c(h.at(-2), h.at(-1), z) <= 0) h.pop(); h.push(z); } h.pop(); return h; };
  const h = [...half(p), ...half(p.reverse())]; let A = 0;
  h.forEach((a, i) => { const b = h[(i + 1) % h.length]; A += a[0] * b[1] - a[1] * b[0]; }); return Math.abs(A) / 2; }
function inv(M) { const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) { let k = c; for (let r = c; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[k][c])) k = r;
    [A[c], A[k]] = [A[k], A[c]]; const d = A[c][c]; if (!d) return null; A[c] = A[c].map((v) => v / d);
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; A[r] = A[r].map((v, j) => v - f * A[c][j]); } }
  return A.map((r) => r.slice(n)); }
function recompute(r) { const pts = r.weights.map((w, i) => ({ w, s: [r.src[2 * i], r.src[2 * i + 1]], d: [r.dst[2 * i], r.dst[2 * i + 1]] })).filter((q) => q.w > 0);
  // target coordinates centred on the inliers and scaled; last entry of H fixed at 1
  const m = [0, 1].map((k) => pts.reduce((s, q) => s + q.s[k], 0) / pts.length);
  const S = rms(pts.map((q) => dist(q.s, m)));
  const h = r.H, K = [h[0] * S, h[1] * S, h[0] * m[0] + h[1] * m[1] + h[2], h[3] * S, h[4] * S, h[3] * m[0] + h[4] * m[1] + h[5], h[6] * S, h[7] * S, h[6] * m[0] + h[7] * m[1] + h[8]].map((v, _, a) => v / a[8]);
  const J = (p) => { const x = (p[0] - m[0]) / S, y = (p[1] - m[1]) / S, [X, Y, w] = P(K, [x, y]);
    return [[x / w, y / w, 1 / w, 0, 0, 0, (-X * x) / w, (-X * y) / w], [0, 0, 0, x / w, y / w, 1 / w, (-Y * x) / w, (-Y * y) / w]]; };
  const N = Array.from({ length: 8 }, () => Array(8).fill(0));
  for (const q of pts) for (const v of J(q.s)) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) N[a][b] += q.w * v[a] * v[b];
  const C = inv(N); let t = 0;
  for (const g of G) for (const v of J(g)) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) t += v[a] * C[a][b] * v[b];
  const ug = Math.sqrt(t / 64), sw = pts.reduce((s, q) => s + q.w, 0), e2 = pts.map((q) => dist(P(r.H, q.s), q.d) ** 2);
  const rw = Math.sqrt(pts.reduce((s, q, i) => s + q.w * e2[i], 0) / sw), ru = Math.sqrt(e2.reduce((a, b) => a + b, 0) / pts.length);
  return { n: pts.length, hull: hull(pts.map((q) => q.s)) / (512 * 640), ug, rw, ru, u: rw * ug }; }
const EX = JSON.parse(fs.readFileSync(O + "s2-exits-fixed.json", "utf8"));
const where = (c, f) => (EX[c] ?? []).find((e) => f >= e.first && f <= e.last)?.name ?? "outside";
const by = (c, a) => { const m = {}; for (const r of a) (m[where(c, r.frame)] ??= []).push(r); return Object.entries(m).map(([k, v]) => `${k}: ${sz(v)}`).join("; "); };
const clips = fs.readdirSync(O + "ext").filter((f) => f.endsWith(".s1.steps.jsonl")).map((f) => f.replace(".s1.steps.jsonl", ""));
const all = {};
for (const c of clips) { const raw = load(c); all[c] = raw.filter(inL);
  const key = (r) => JSON.stringify([r.frame, r.inliers, r.u, r.H]);
  const L = [0, 1, 2, 3, 4, 5].map((l) => raw.filter((r) => r.loop === l).map(key));
  console.log(`\n## ${c}: rows ${raw.length}, loops1-4 ${sz(all[c])}, per loop ${L.map((l) => l.length)}; loops 2-4 identical to 1: ${[2, 3, 4].map((l) => L[l].length === L[1].length && L[l].every((k, i) => k === L[1][i]))}; duplicate frames in loop 1: ${L[1].length - nf(raw.filter((r) => r.loop === 1))}; null u ${all[c].filter((r) => r.u === null).length}; clip field ${[...new Set(raw.map((r) => r.clip))]}`);
  for (const [n, a] of [["CASE u>2.246", all[c].filter((r) => isCase(r))], ["u>2.786", all[c].filter((r) => isCase(r, 2.786))], ["u>1.388", all[c].filter((r) => isCase(r, 1.388))], ["inliers<=13", all[c].filter((r) => r.inliers <= 13)], ["u>2.246 any inliers", all[c].filter((r) => uu(r) > 2.246)]]) console.log(`  ${n}: ${sz(a)} | ${by(c, a)}`);
  const seen = new Set();
  for (const r of all[c].filter((r) => isCase(r))) { const k = key(r); if (seen.has(k)) continue; seen.add(k);
    let q = "NO src/weights";
    if (r.src && r.weights) { const z = recompute(r); q = `mine: n ${z.n} hull ${f4(z.hull)} rms ${f4(z.rw)} (unweighted ${f4(z.ru)}) ug ${f4(z.ug)} u ${f4(z.u)}`; }
    console.log(`   frame ${r.frame} [${where(c, r.frame)}] saved: n ${r.inliers}/${r.attempted} hull ${f4(r.hull)} rms ${f4(r.rms)} ug ${f4(r.ug)} u ${f4(uu(r))} | ${q}`); } 
  // the formula against every row carrying src, beyond the case
  const w = all[c].filter((r) => r.src && r.weights && r.u !== null); let mu = 0, mh = 0, mn = 0;
  for (const r of w) { const z = recompute(r); mu = Math.max(mu, Math.abs(z.u / r.u - 1)); mh = Math.max(mh, Math.abs(z.hull - r.hull)); mn += z.n !== r.inliers; }
  console.log(`  rows with src ${w.length}: max rel diff u ${mu.toExponential(2)}, max diff hull ${mh.toExponential(2)}, inlier mismatches ${mn}`);
}
const R = new Map(JSON.parse(fs.readFileSync(O + "s3-reference.json", "utf8")).frames.map((f) => [f.frame, f]));
const B = all["exit-board"]; let noRef = 0;
const E = []; for (const r of B) { const f = R.get(r.frame); if (!f?.R1 || !f?.R2 || f.errInView == null) { noRef++; continue; }
  const e = rms(G.map((g) => dist(P(r.H, g), P(f.R1, g)))), rr = rms(G.map((g) => dist(P(f.R1, g), P(f.R2, g)) + f.errInView)), s = scale(f.R1, [255.5, 319.5]);
  E.push({ ...r, e, rr, s, t: e / s, group: f.group }); }
console.log(`\n## exit-board errors: ${sz(E)}, without reference ${noRef}`);
for (const [n, lim] of [["primary", (x) => (5 / 0.45) * x.s], ["sensitivity", () => 5]]) {
  const cl = (x) => (Math.abs(x.e - lim(x)) < x.rr ? "UNDECIDED" : x.e >= lim(x) ? "LARGE" : "NOT LARGE");
  for (const k of ["LARGE", "UNDECIDED", "NOT LARGE"]) { const a = E.filter((x) => cl(x) === k); console.log(`${n} ${k}: ${sz(a)} | in CASE ${sz(a.filter((x) => isCase(x)))} | outside ${sz(a.filter((x) => !isCase(x)))}${k === "NOT LARGE" ? "" : " | frames " + [...new Set(a.map((x) => x.frame))]}`); }
  console.log(`${n} e>=limit ignoring r: ${sz(E.filter((x) => x.e >= lim(x)))}; limit range ${f4(Math.min(...E.map(lim)))}..${f4(Math.max(...E.map(lim)))}`); }
for (const [n, k] of [["frame px", "e"], ["target px", "t"], ["r", "rr"]]) { const m = E.reduce((a, b) => (b[k] > a[k] ? b : a)); console.log(`max ${n}: frame ${m.frame} e ${f4(m.e)} fpx ${f4(m.t)} tpx r ${f4(m.rr)} inliers ${m.inliers} u ${f4(uu(m))} group ${m.group}`); }
const so = E.map((x) => x.rr).sort((a, b) => a - b); console.log(`r median ${f4(so[so.length >> 1])} min ${f4(so[0])}`);
