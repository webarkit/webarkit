// Every wrong pose of either arm, and where it comes from; the farthest right kept second tries. ONLY AFTER RUN 48.
//     node wrong-poses.mjs <folder of the counted exports> <out.json>      (--m9: M9's sixteen, as a trial of this script)
// origin: "second try" = kept by one on that frame; "follows" = shipped step, in a lock in which a second try was kept earlier; "shipped" = no second try before it in its lock.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const ROOT = "D:/kalwalt-github/webarkit-wt/m18-serve/", B = `${ROOT}docs/benchmarks/`;
const { loops, judgeOf, readJudge } = await import(`file:///${B}2026-12-27-321-readings.mjs`);
const J = readJudge(), says = judgeOf(J);
export function origins(e) {
    // Over ALL the frames, wraps and warm-up included: a lock may cross them.
    const o = []; let last = null;
    e.frames.forEach((f, i) => {
        if (f.state !== "TRACK") last = null;
        if (f.secondTry?.kept) { last = i; o[i] = { origin: "second try", since: 0, from: i }; }
        else o[i] = last === null ? { origin: "shipped" } : { origin: "follows", since: i - last, from: last };
    });
    return o;
}
export function read(e, clip, run, arm) {
    const o = origins(e);
    return loops(e).flat().filter((f) => f.state === "TRACK").map((f) => {
        const j = says(clip, f.mediaTimeSeconds, f.H), w = o[f.index], g = w.from === undefined || w.since === 0 ? null : e.frames[w.from];
        return { clip, run, arm, loop: f.loop, index: f.index, frame: j.frame, media: f.mediaTimeSeconds, px: j.px, wrong: j.wrong, inliers: f.numInliers, sift: J.clips[clip].frames[j.frame].inliers, ...w, ...(g ? { fromPx: says(clip, g.mediaTimeSeconds, g.H).px } : {}), H: f.H };
    });
}
if (process.argv[1]?.endsWith("wrong-poses.mjs")) {
    const [dir, out] = process.argv.slice(2), T = JSON.parse(readFileSync(`${B}2026-12-27-321-session-table.json`, "utf8"));
    const rows = dir === "--m9" ? [["table", 17], ["wall", 25]].flatMap(([c, a]) => Array.from({ length: 8 }, (_, k) => [c, a + k, "off", `${B}2026-11-12-tab9-m9-${c}-${a + k}.json`]))
        : T.counted.map((r) => { const p = `${dir}/${r.exportName}`; return [r.clip, r.run, r.arm, existsSync(`${p}-again.json`) ? `${p}-again.json` : `${p}.json`]; });
    const all = rows.flatMap(([c, n, arm, p]) => read(JSON.parse(readFileSync(p, "utf8")), c, n, arm));
    const wrong = all.filter((p) => p.wrong), kept = all.filter((p) => p.origin === "second try");
    const line = (p) => `${p.clip} frame ${p.frame} (${p.media.toFixed(3)} s) run ${p.run} ${p.arm} loop ${p.loop}: ${p.px.toFixed(1)} px, ${p.inliers} inliers, SIFT ${p.sift}; ${p.origin}${p.origin === "follows" ? ` by ${p.since} frames one at ${p.fromPx.toFixed(1)} px` : ""}`;
    for (const c of ["table", "wall", "handfar"]) for (const arm of ["off", "on"]) { const s = all.filter((p) => p.clip === c && p.arm === arm), w = s.filter((p) => p.wrong); if (s.length) console.log(`${c} ${arm}: ${s.length} accepted, ${w.length} wrong (${["second try", "follows", "shipped"].map((k) => `${k} ${w.filter((p) => p.origin === k).length}`).join(", ")}); second tries kept ${s.filter((p) => p.origin === "second try").length}`); }
    console.log(`\nwrong, ${wrong.length}:`); wrong.forEach((p) => console.log(`- ${line(p)}`));
    const far = kept.filter((p) => !p.wrong).sort((a, b) => b.px - a.px).slice(0, 2);
    console.log(`\nthe farthest right second tries:`); far.forEach((p) => console.log(`- ${line(p)}`));
    const pick = [...wrong.filter((p) => dir === "--m9" || p.origin === "second try"), ...far];
    writeFileSync(out, JSON.stringify(pick.map((p) => ({ clip: p.clip, file: ROOT + J.clips[p.clip].file, frame: p.frame, H: p.H, M: J.clips[p.clip].frames[p.frame].H, processing: J.clips[p.clip].processing, title: `${p.clip} f${p.frame} run ${p.run} loop ${p.loop}: ${p.px.toFixed(1)} px, ${p.inliers} inliers`, name: `${p.wrong ? "wrong" : "right"}-${p.clip}-${p.frame}-run${p.run}-loop${p.loop}` }))));
}
