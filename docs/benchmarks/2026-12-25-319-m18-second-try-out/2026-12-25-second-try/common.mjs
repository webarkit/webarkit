/**
 * What t-pace.mjs, a6-second-try.mjs and r1-read.mjs share: the worktree's modules, the clips, their frames.
 * The decoding is the first check's (a5-starts.mjs), which copied it from scripts/replay-clips.mjs.
 * env ST_WT: the worktree (default D:/kalwalt-github/webarkit-wt/second-try).
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const WT = process.env.ST_WT ?? "D:/kalwalt-github/webarkit-wt/second-try";
export const at = (rel) => pathToFileURL(join(WT, rel)).href;
export const sha = (x) => createHash("sha256").update(x).digest("hex");
export const git = (...a) => execFileSync("git", a, { cwd: WT }).toString().trim();

/** The schedules' times, ms. T: M9's medians on the tablet (out/t-values.txt). F: the maintainer's bracket on the other side (00-fissato.md). D25: the first check's, only for t-check-verify.mjs; never run. */
export const SCHEDULES = {
    T: { stepMs: 13.4, acquireMs: 31.2, detectMs: 82.95 },
    F: { stepMs: 13.4, acquireMs: 19.0, detectMs: 82.95 },
    D25: { stepMs: 25, acquireMs: 20.4, detectMs: 83.2 },
};

/**
 * The size the clip is SHOWN at, and every frame's time. ffprobe's width and height are the stored ones and ignore the
 * display rotation, while ffmpeg turns the picture before any filter: asking it for the stored shape squashes the
 * picture (00-fissato-nota-1.md, point 3). So a quarter turn swaps the two, and the size of the first frame ffmpeg
 * really decodes must agree. `stored` and `rotation` are for the record.
 */
export function probe(path) {
    const json = JSON.parse(
        execFileSync(
            "ffprobe",
            ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:frame=pts_time", "-of", "json", path],
            { maxBuffer: 64 << 20 },
        ).toString(),
    );
    const s = json.streams[0];
    const rotation = s.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0;
    if (rotation % 90 !== 0) throw new Error(`${path}: a rotation of ${rotation} degrees`);
    const [width, height] = rotation % 180 === 0 ? [s.width, s.height] : [s.height, s.width];
    const first = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-frames:v", "1", "-pix_fmt", "gray", "-c:v", "pgm", "-f", "image2pipe", "-"], { maxBuffer: 1 << 28 });
    const decoded = first.subarray(0, 32).toString("latin1").split(/\s+/).slice(1, 3).join("x");
    if (decoded !== `${width}x${height}`) throw new Error(`${path}: shown at ${width}x${height} by its tag, decoded at ${decoded}`);
    return { width, height, stored: [s.width, s.height], rotation, pts: json.frames.map((f) => Number(f.pts_time)) };
}
/** ffmpeg's RGB at the processing size, the page's Rec. 601 luma. */
export function greyFrames(path, width, height) {
    const rgb = execFileSync(
        "ffmpeg",
        ["-v", "error", "-i", path, "-fps_mode", "passthrough", "-vf", `scale=${width}:${height}:flags=bilinear`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
        { maxBuffer: 2 ** 31 - 1 },
    );
    const n = width * height;
    const frames = [];
    for (let o = 0; o + 3 * n <= rgb.length; o += 3 * n) {
        const data = new Uint8Array(n);
        for (let i = 0, p = o; i < n; i++, p += 3) data[i] = (rgb[p] * 0.299 + rgb[p + 1] * 0.587 + rgb[p + 2] * 0.114) | 0;
        frames.push({ data, width, height });
    }
    return frames;
}
/** The median: the mean of the two central values for an even count. */
export function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
