/**
 * The study's own arithmetic, with no dependency on the repository: projection, hulls, the
 * expected error `u`, a weighted homography refit, ZNCC and the structure tensor. Written for
 * `_reports/2026-12-21-ar2-study/`; nothing here is copied from the chat probe of 2026-12-21.
 */

/** The image of `(x, y)` under the row-major 3 x 3 `H`. */
export function project(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function mul3(a, b) {
    const r = new Float64Array(9);
    for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++)
            r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
}

export function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (!(Number.isFinite(det) && det !== 0)) throw new Error("inv3: singular matrix");
    return Float64Array.from([
        A / det,
        -(b * i - c * h) / det,
        (b * f - c * e) / det,
        B / det,
        (a * i - c * g) / det,
        -(a * f - c * d) / det,
        C / det,
        -(a * h - b * g) / det,
        (a * e - b * d) / det,
    ]);
}

/** The area of the convex hull of `[x, y]` points (Andrew's monotone chain, then the shoelace). 0 for fewer than 3 points or a degenerate hull. */
export function hullArea(points) {
    if (points.length < 3) return 0;
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const q of p) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0)
            lower.pop();
        lower.push(q);
    }
    const upper = [];
    for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0)
            upper.pop();
        upper.push(q);
    }
    const h = lower.slice(0, -1).concat(upper.slice(0, -1));
    if (h.length < 3) return 0;
    let s = 0;
    for (let i = 0; i < h.length; i++) {
        const [x1, y1] = h[i];
        const [x2, y2] = h[(i + 1) % h.length];
        s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
}

/** The inverse of a dense `n x n` matrix by Gauss-Jordan with partial pivoting, or null when a pivot is at or below `1e-13` of the largest entry. */
export function invert(M, n) {
    const a = Float64Array.from(M);
    const inv = new Float64Array(n * n);
    for (let i = 0; i < n; i++) inv[i * n + i] = 1;
    let big = 0;
    for (let i = 0; i < n * n; i++) big = Math.max(big, Math.abs(a[i]));
    if (!(big > 0) || !Number.isFinite(big)) return null;
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(a[r * n + c]) > Math.abs(a[p * n + c])) p = r;
        const piv = a[p * n + c];
        if (!(Math.abs(piv) > 1e-13 * big)) return null;
        if (p !== c)
            for (let k = 0; k < n; k++) {
                [a[c * n + k], a[p * n + k]] = [a[p * n + k], a[c * n + k]];
                [inv[c * n + k], inv[p * n + k]] = [inv[p * n + k], inv[c * n + k]];
            }
        for (let k = 0; k < n; k++) {
            a[c * n + k] /= piv;
            inv[c * n + k] /= piv;
        }
        for (let r = 0; r < n; r++) {
            if (r === c) continue;
            const f = a[r * n + c];
            if (f === 0) continue;
            for (let k = 0; k < n; k++) {
                a[r * n + k] -= f * a[c * n + k];
                inv[r * n + k] -= f * inv[c * n + k];
            }
        }
    }
    for (let i = 0; i < n * n; i++) if (!Number.isFinite(inv[i])) return null;
    return inv;
}

/**
 * The Hartley normalisation the study uses on both sides: the weighted centroid to the origin and
 * the weighted mean distance from it to sqrt(2). `pts` is interleaved, `weights` one per point;
 * only points with a weight above 0 count. Null when they all coincide.
 */
function normalisation(pts, weights) {
    let sw = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < weights.length; i++) {
        const w = weights[i];
        if (!(w > 0)) continue;
        sw += w;
        cx += w * pts[2 * i];
        cy += w * pts[2 * i + 1];
    }
    cx /= sw;
    cy /= sw;
    let d = 0;
    for (let i = 0; i < weights.length; i++) {
        const w = weights[i];
        if (w > 0) d += w * Math.hypot(pts[2 * i] - cx, pts[2 * i + 1] - cy);
    }
    const s = (Math.SQRT2 * sw) / d;
    return Number.isFinite(s) && s > 0 ? { cx, cy, s } : null;
}

/** The two Jacobian rows of a point's image under the normalised homography `Hn` (`Hn[8] = 1`) with respect to its eight entries. */
function jacobianRows(Hn, x, y, rowU, rowV) {
    const w = Hn[6] * x + Hn[7] * y + 1;
    const u = (Hn[0] * x + Hn[1] * y + Hn[2]) / w;
    const v = (Hn[3] * x + Hn[4] * y + Hn[5]) / w;
    rowU[0] = x / w;
    rowU[1] = y / w;
    rowU[2] = 1 / w;
    rowU[3] = 0;
    rowU[4] = 0;
    rowU[5] = 0;
    rowU[6] = (-u * x) / w;
    rowU[7] = (-u * y) / w;
    rowV[0] = 0;
    rowV[1] = 0;
    rowV[2] = 0;
    rowV[3] = x / w;
    rowV[4] = y / w;
    rowV[5] = 1 / w;
    rowV[6] = (-v * x) / w;
    rowV[7] = (-v * y) / w;
    return [u, v, w];
}

/**
 * `u_geom`: with unit noise on each inlier coordinate and the fit's weights as inverse variances,
 * the root of the mean over `grid` (target px) of sigma_x^2 + sigma_y^2 of where the homography
 * puts each grid point, frame px. The covariance of the eight parameters is `(J^T W J)^-1`, `J` at
 * the inliers' FITTED positions `project(H, src)`; both sides are Hartley-normalised and
 * `Hn[8] = 1`. `sandwich: true` gives instead `(J^T W J)^-1 (J^T W^2 J) (J^T W J)^-1`, the
 * covariance of the same weighted fit under equal noise on every inlier (not the registered form;
 * for the Monte Carlo comparison only). +Infinity when the system is singular or a point is at or
 * beyond the horizon.
 */
export function uGeom(H, src, weights, grid, { sandwich = false } = {}) {
    const n = weights.length;
    const fit = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
        const [u, v] = project(H, src[2 * i], src[2 * i + 1]);
        fit[2 * i] = u;
        fit[2 * i + 1] = v;
    }
    const ns = normalisation(src, weights);
    const nd = normalisation(fit, weights);
    if (!ns || !nd) return Infinity;
    const TsInv = Float64Array.from([1 / ns.s, 0, ns.cx, 0, 1 / ns.s, ns.cy, 0, 0, 1]);
    const Td = Float64Array.from([nd.s, 0, -nd.s * nd.cx, 0, nd.s, -nd.s * nd.cy, 0, 0, 1]);
    const raw = mul3(mul3(Td, H), TsInv);
    if (!(Math.abs(raw[8]) > 0)) return Infinity;
    const Hn = raw.map((v) => v / raw[8]);
    const A = new Float64Array(64);
    const B = new Float64Array(64);
    const rowU = new Float64Array(8);
    const rowV = new Float64Array(8);
    for (let i = 0; i < n; i++) {
        const w = weights[i];
        if (!(w > 0)) continue;
        const [, , depth] = jacobianRows(
            Hn,
            (src[2 * i] - ns.cx) * ns.s,
            (src[2 * i + 1] - ns.cy) * ns.s,
            rowU,
            rowV,
        );
        if (!(depth > 0)) return Infinity;
        for (let a = 0; a < 8; a++)
            for (let b = 0; b < 8; b++) {
                const t = rowU[a] * rowU[b] + rowV[a] * rowV[b];
                A[a * 8 + b] += w * t;
                B[a * 8 + b] += w * w * t;
            }
    }
    const Ainv = invert(A, 8);
    if (!Ainv) return Infinity;
    let C = Ainv;
    if (sandwich) {
        const AB = new Float64Array(64);
        for (let a = 0; a < 8; a++)
            for (let b = 0; b < 8; b++) {
                let s = 0;
                for (let k = 0; k < 8; k++) s += Ainv[a * 8 + k] * B[k * 8 + b];
                AB[a * 8 + b] = s;
            }
        C = new Float64Array(64);
        for (let a = 0; a < 8; a++)
            for (let b = 0; b < 8; b++) {
                let s = 0;
                for (let k = 0; k < 8; k++) s += AB[a * 8 + k] * Ainv[k * 8 + b];
                C[a * 8 + b] = s;
            }
    }
    const quad = (row) => {
        let s = 0;
        for (let a = 0; a < 8; a++) {
            let t = 0;
            for (let b = 0; b < 8; b++) t += C[a * 8 + b] * row[b];
            s += row[a] * t;
        }
        return s;
    };
    let sum = 0;
    for (const [gx, gy] of grid) {
        const [, , depth] = jacobianRows(Hn, (gx - ns.cx) * ns.s, (gy - ns.cy) * ns.s, rowU, rowV);
        if (!(depth > 0)) return Infinity;
        sum += quad(rowU) + quad(rowV);
    }
    const out = Math.sqrt(sum / grid.length);
    return Number.isFinite(out) ? out : Infinity;
}

/**
 * A weighted least-squares homography through `src -> dst` with fixed `weights`, by Gauss-Newton
 * on the geometric (transfer) error from `H0`, in Hartley-normalised coordinates with `Hn[8] = 1`.
 * Returns the homography (frame px, `H[8] = 1`) or null when a step is singular. The estimator
 * whose covariance `uGeom` gives; used by the Monte Carlo check only.
 */
export function refitHomography(H0, src, dst, weights, { iterations = 25 } = {}) {
    const ns = normalisation(src, weights);
    const nd = normalisation(dst, weights);
    if (!ns || !nd) return null;
    const Ts = Float64Array.from([ns.s, 0, -ns.s * ns.cx, 0, ns.s, -ns.s * ns.cy, 0, 0, 1]);
    const TsInv = Float64Array.from([1 / ns.s, 0, ns.cx, 0, 1 / ns.s, ns.cy, 0, 0, 1]);
    const Td = Float64Array.from([nd.s, 0, -nd.s * nd.cx, 0, nd.s, -nd.s * nd.cy, 0, 0, 1]);
    const TdInv = Float64Array.from([1 / nd.s, 0, nd.cx, 0, 1 / nd.s, nd.cy, 0, 0, 1]);
    let raw = mul3(mul3(Td, H0), TsInv);
    if (!(Math.abs(raw[8]) > 0)) return null;
    let Hn = raw.map((v) => v / raw[8]);
    const rowU = new Float64Array(8);
    const rowV = new Float64Array(8);
    for (let it = 0; it < iterations; it++) {
        const A = new Float64Array(64);
        const g = new Float64Array(8);
        for (let i = 0; i < weights.length; i++) {
            const w = weights[i];
            if (!(w > 0)) continue;
            const [u, v] = jacobianRows(
                Hn,
                (src[2 * i] - ns.cx) * ns.s,
                (src[2 * i + 1] - ns.cy) * ns.s,
                rowU,
                rowV,
            );
            const ru = (dst[2 * i] - nd.cx) * nd.s - u;
            const rv = (dst[2 * i + 1] - nd.cy) * nd.s - v;
            for (let a = 0; a < 8; a++) {
                g[a] += w * (rowU[a] * ru + rowV[a] * rv);
                for (let b = 0; b < 8; b++)
                    A[a * 8 + b] += w * (rowU[a] * rowU[b] + rowV[a] * rowV[b]);
            }
        }
        const Ainv = invert(A, 8);
        if (!Ainv) return null;
        let step = 0;
        const next = Float64Array.from(Hn);
        for (let a = 0; a < 8; a++) {
            let d = 0;
            for (let b = 0; b < 8; b++) d += Ainv[a * 8 + b] * g[b];
            next[a] += d;
            step = Math.max(step, Math.abs(d));
        }
        Hn = next;
        if (step < 1e-13) break;
    }
    raw = mul3(mul3(TdInv, Hn), Ts);
    if (!(Math.abs(raw[8]) > 0)) return null;
    return raw.map((v) => v / raw[8]);
}

/** RMS, frame px, between where `A` and `B` put `points` (target px). */
export function rmsBetween(points, A, B) {
    let s = 0;
    for (const [x, y] of points) {
        const [ax, ay] = project(A, x, y);
        const [bx, by] = project(B, x, y);
        s += (ax - bx) ** 2 + (ay - by) ** 2;
    }
    return Math.sqrt(s / points.length);
}

/** Zero-normalised cross-correlation of two equally long arrays; 0 when either has no spread. */
export function zncc(a, b) {
    const n = a.length;
    let ma = 0;
    let mb = 0;
    for (let i = 0; i < n; i++) {
        ma += a[i];
        mb += b[i];
    }
    ma /= n;
    mb /= n;
    let sab = 0;
    let saa = 0;
    let sbb = 0;
    for (let i = 0; i < n; i++) {
        const x = a[i] - ma;
        const y = b[i] - mb;
        sab += x * y;
        saa += x * x;
        sbb += y * y;
    }
    if (!(saa > 0 && sbb > 0)) return 0;
    return Math.max(-1, Math.min(1, sab / Math.sqrt(saa * sbb)));
}

/**
 * A `P x P` window of a level image, sampled bilinearly at `(left + i, top + j)`: the samples, and
 * how many fell outside `[0, w - 1] x [0, h - 1]` and were given `background`.
 */
export function windowAt(level, left, top, P, background = 128) {
    const out = new Float64Array(P * P);
    let outside = 0;
    const { width: w, height: h, data } = level;
    for (let j = 0; j < P; j++)
        for (let i = 0; i < P; i++) {
            const x = left + i;
            const y = top + j;
            if (!(x >= 0 && x <= w - 1 && y >= 0 && y <= h - 1)) {
                out[j * P + i] = background;
                outside++;
                continue;
            }
            const x0 = Math.min(Math.floor(x), w - 1);
            const y0 = Math.min(Math.floor(y), h - 1);
            const x1 = Math.min(x0 + 1, w - 1);
            const y1 = Math.min(y0 + 1, h - 1);
            const ax = x - x0;
            const ay = y - y0;
            const top0 = (1 - ax) * data[y0 * w + x0] + ax * data[y0 * w + x1];
            const bot = (1 - ax) * data[y1 * w + x0] + ax * data[y1 * w + x1];
            out[j * P + i] = (1 - ay) * top0 + ay * bot;
        }
    return { pixels: out, outside };
}

/**
 * The structure tensor of a `P x P` patch (central differences over its interior): its
 * eigenvalues `l1 >= l2` and the unit eigenvector of `l2`, the direction in which the patch
 * changes least.
 */
export function structureTensor(pix, P) {
    let a = 0;
    let b = 0;
    let c = 0;
    for (let j = 1; j < P - 1; j++)
        for (let i = 1; i < P - 1; i++) {
            const gx = (pix[j * P + i + 1] - pix[j * P + i - 1]) / 2;
            const gy = (pix[(j + 1) * P + i] - pix[(j - 1) * P + i]) / 2;
            a += gx * gx;
            b += gx * gy;
            c += gy * gy;
        }
    const half = (a + c) / 2;
    const disc = Math.sqrt(Math.max(0, half * half - (a * c - b * b)));
    const l1 = half + disc;
    const l2 = half - disc;
    let vx = b;
    let vy = l2 - a;
    if (Math.hypot(vx, vy) < 1e-9 * Math.max(1, l1)) {
        vx = l2 - c;
        vy = b;
    }
    const norm = Math.hypot(vx, vy);
    if (norm < 1e-9 * Math.max(1, l1)) return { l1, l2, vx: 1, vy: 0, isotropic: true };
    return { l1, l2, vx: vx / norm, vy: vy / norm, isotropic: false };
}

/** The angle, degrees in [0, 90], between a vector and an axis given by a unit vector, up to sign. NaN for a zero vector. */
export function angleToAxis(dx, dy, vx, vy) {
    const n = Math.hypot(dx, dy);
    if (!(n > 0)) return NaN;
    return (Math.acos(Math.min(1, Math.abs(dx * vx + dy * vy) / n)) * 180) / Math.PI;
}

/** The sorted values' element at `min(n - 1, floor(p n))` (#294's percentile rule); NaN for none. */
export function pct(sorted, p) {
    if (!sorted.length) return NaN;
    return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}
export const sortNum = (a) => [...a].sort((x, y) => x - y);

/** A seeded generator (mulberry32) and a standard normal from it (Box-Muller). */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function normalFrom(rng) {
    let spare = null;
    return () => {
        if (spare !== null) {
            const s = spare;
            spare = null;
            return s;
        }
        let u = 0;
        while (u === 0) u = rng();
        const v = rng();
        const r = Math.sqrt(-2 * Math.log(u));
        spare = r * Math.sin(2 * Math.PI * v);
        return r * Math.cos(2 * Math.PI * v);
    };
}
