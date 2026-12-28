/*
 *  2026-12-27-321-readings.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */


/**
 * What M18's session (#321) reads from one export, in the words of
 * docs/benchmarks/2026-12-27-321-registration.md, "The words". Each counted loop is read as one
 * pass of the clip: no interruption and no wait crosses a loop wrap, where the video jumps.
 *
 * `pairFigures` is the rule's reading, of the two runs of a pair together: each loop from the first
 * moment at which both runs track. `figures` is a run alone, each loop from its own first detection.
 * It is what a run is described with, and never the rule's: where a lock crosses the wrap it leaves
 * out that run's first loss, and all before it, in that run alone.
 *
 * The judge is a file fixed before the runs, `2026-12-27-321-judge.json`: a SIFT estimate of the
 * poster on every frame of the three clips, looked up by media time.
 */

import { readFileSync } from "node:fs";
import { isLoopWrap, mediaKey } from "../../examples/js/bench-metrics.mjs";
import { WRONG_PX, inView } from "./2026-12-25-319-m18-second-try-out/2026-12-25-second-try/rule.mjs";

/** An interruption or a wait this long, ms, is also counted apart. */
export const LONG_MS = 500;

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const refuse = (why) => {
    throw new RangeError(why);
};

/** When a pose is delivered: the frame's own stamp plus its own time, ms on the page's clock. */
const delivered = (f) => f.timestampMs + f.timings.total;

/** The counted loops' frames, a list per loop; each frame with its `loop` and its `index` in the export. */
export function loops(e) {
    const { firstLoop, loopCount } = e.loops;
    const all = [];
    e.frames.forEach((f, index) => {
        if (index === 0 || isLoopWrap(e.frames[index - 1], f, e.clipDurationS, index)) all.push([]);
        all[all.length - 1].push({ ...f, loop: all.length - 1, index });
    });
    const end = firstLoop + loopCount;
    if (all.length < end) refuse(`${all.length} loops, fewer than ${end}`);
    return all.slice(firstLoop, end);
}

/** The minutes of clip time the counted loops play. */
const minutes = (e) => (e.loops.loopCount * e.clipDurationS) / 60;

/**
 * The waits for a new pose in one stretch of frames: from the delivery of a pose to that of the
 * next, except when the next is a TRACK on the frame right after it. One still open at the
 * stretch's end runs to its last frame's stamp.
 */
function waitsIn(frames) {
    const out = [];
    let from = null;
    const add = (ms, open) => out.push({ loop: frames[from].loop, index: frames[from + 1].index, media: frames[from + 1].mediaTimeSeconds, ms, open, interruption: frames[from].state === "TRACK" });
    frames.forEach((f, i) => {
        if (!f.ok) return;
        if (from !== null && !(f.state === "TRACK" && from === i - 1)) add(delivered(f) - delivered(frames[from]), false);
        from = i;
    });
    if (from !== null && from < frames.length - 1) add(Math.max(0, frames[frames.length - 1].timestampMs - delivered(frames[from])), true);
    return out;
}

const firstDetection = (l) => l.findIndex((f) => f.ok && f.state === "DETECT");
const tail = (l, i) => (i < 0 ? [] : l.slice(i));

/** The loops that open on a lock carried across the wrap, by either step: a pose tracked, and not detected, comes first. */
export const acrossWraps = (e) =>
    loops(e)
        .filter((l) => l.find((f) => f.ok)?.state === "TRACK")
        .map((l) => l[0].loop);

/**
 * Every wait of the counted loops, each loop on its own and from its first detection on; `index`
 * is its first frame without a tracked pose.
 */
export const waits = (e) => loops(e).flatMap((l) => waitsIn(tail(l, firstDetection(l))));

/** Every interruption: a frame that is not TRACK right after one that is. `ms` is the wait it opens. */
export const interruptions = (e) => waits(e).filter((w) => w.interruption);

/** The wraps into a counted loop that break the tracking: a loop's first frame not TRACK, after a TRACK. */
export const wrapBreaks = (e) => loops(e).filter(([f]) => f.index > 0 && f.state !== "TRACK" && e.frames[f.index - 1].state === "TRACK").length;

/** The second tries of the counted loops, the frames right after a wrap included: how many ran, and the frames of those kept. */
export function tries(e) {
    const ran = loops(e).flat().filter((f) => f.secondTry != null);
    return { run: ran.length, kept: ran.filter((f) => f.secondTry.kept) };
}

/** The step's time, ms, on the counted frames that ran one: without a second try, with one kept, with one refused. */
export function stepTimes(e) {
    const ran = loops(e).flat().filter((f) => f.trackerTimings.trackMs > 0);
    const ms = (keep) => ran.filter(keep).map((f) => f.trackerTimings.trackMs);
    return {
        without: ms((f) => f.secondTry == null),
        kept: ms((f) => f.secondTry?.kept === true),
        refused: ms((f) => f.secondTry?.kept === false),
    };
}

/** What a pair's reading needs of an export: the counted loops' frames, and the clip's duration. */
export const counted = (e) => ({
    clipDurationS: e.clipDurationS,
    loops: loops(e).map((l) => l.map(({ loop, index, state, ok, timestampMs, mediaTimeSeconds, timings }) => ({ loop, index, state, ok, timestampMs, mediaTimeSeconds, timings: { total: timings.total } }))),
});

/**
 * Where two runs' readings of one loop begin: the first clip time at which the last frame each one
 * has shown is a TRACK. The two frames' places in `a` and `b`, or null when there is no such time.
 */
export function commonStart(a, b) {
    const at = (l, i) => (i < l.length ? mediaKey(l[i].mediaTimeSeconds) : Infinity);
    for (let i = -1, j = -1; i + 1 < a.length || j + 1 < b.length; ) {
        const [x, y] = [at(a, i + 1), at(b, j + 1)];
        if (x <= y) i++;
        if (y <= x) j++;
        if (a[i]?.state === "TRACK" && b[j]?.state === "TRACK") return [i, j];
    }
    return null;
}

/**
 * The rule's three figures of a pair, `off` and `on` as `counted` gives them. In each loop both runs
 * are read from their common start; what comes before is left out of both, and so is a loop that has
 * none, with its minutes. Rates are per minute of the clip time of the loops that have a start, whole:
 * the same for the two. `starts` has, per loop, the clip time each run is read from, or null.
 */
export function pairFigures(off, on) {
    if (off.clipDurationS !== on.clipDurationS || off.loops.length !== on.loops.length) refuse("the two runs are not of one clip and as many loops");
    const from = off.loops.map((l, k) => commonStart(l, on.loops[k]));
    if (from.every((s) => s === null)) refuse("no loop in which both runs track at one time");
    const minutesRead = (from.filter((s) => s !== null).length * off.clipDurationS) / 60;
    const read = (run, side) => {
        const parts = run.loops.map((l, k) => (from[k] === null ? [] : l.slice(from[k][side])));
        const W = parts.flatMap(waitsIn);
        const frames = parts.flat();
        return {
            interruptions: W.filter((w) => w.interruption).length / minutesRead,
            wait: sum(W.map((w) => w.ms)) / 1000 / minutesRead,
            share: (100 * frames.filter((f) => f.state === "TRACK").length) / frames.length,
        };
    };
    const starts = from.map((s, k) => s && { loop: off.loops[k][0].loop, off: off.loops[k][s[0]].mediaTimeSeconds, on: on.loops[k][s[1]].mediaTimeSeconds });
    return { off: read(off, 0), on: read(on, 1), starts };
}

/** One export's figures, read alone, and what is read beside them. Rates are per minute of the counted loops' clip time. */
export function figures(e) {
    const L = loops(e);
    const frames = L.flat();
    const per = (x) => x / minutes(e);
    const W = waits(e);
    const I = W.filter((w) => w.interruption);
    const long = (xs) => xs.filter((w) => w.ms >= LONG_MS);
    const seconds = (xs) => sum(xs.map((w) => w.ms)) / 1000;
    const across = waitsIn(frames);
    return {
        interruptions: per(I.length),
        wait: per(seconds(W)),
        /** Of every counted frame. */
        share: (100 * frames.filter((f) => f.state === "TRACK").length) / frames.length,
        /** Per loop, the clip time of its first detection: what this reading leaves out. Null without one. */
        firstDetections: L.map((l) => l[firstDetection(l)]?.mediaTimeSeconds ?? null),
        loopsWithoutDetection: L.filter((l) => l[firstDetection(l)] === undefined).length,
        loopsWithoutTrack: L.filter((l) => !l.some((f) => f.state === "TRACK")).length,
        beside: {
            longInterruptions: per(long(I).length),
            longWaits: per(long(W).length),
            longWait: per(seconds(long(W))),
            interruptionsWithWraps: per(I.length + wrapBreaks(e)),
            waitAcrossWraps: per(seconds(across)),
        },
    };
}

/** The judge file, or another of its shape. */
export const readJudge = (url = new URL("2026-12-27-321-judge.json", import.meta.url)) => JSON.parse(readFileSync(url, "utf8"));

/**
 * `(clip, mediaTimeSeconds, H) → { frame, px, wrong }`: the pose H against the frame's estimate, the
 * RMS over the 8×8 grid's centres the estimate puts inside the processed frame, px of that frame.
 */
export function judgeOf(judge) {
    const clips = Object.fromEntries(
        Object.entries(judge.clips).map(([label, c]) => [label, { ...c, at: new Map(c.frames.map((f, i) => [mediaKey(f.t), i])) }]),
    );
    return (label, mediaTimeSeconds, H) => {
        const c = clips[label] ?? refuse(`the judge has no clip ${label}`);
        const frame = c.at.get(mediaKey(mediaTimeSeconds)) ?? refuse(`${label}: the judge has no frame at ${mediaTimeSeconds} s`);
        const M = c.frames[frame].H ?? refuse(`${label}: no estimate on frame ${frame}`);
        const px = inView(H, M, ...c.processing) ?? refuse(`${label}: the estimate on frame ${frame} puts no centre in the frame`);
        return { frame, px, wrong: px >= WRONG_PX };
    };
}
