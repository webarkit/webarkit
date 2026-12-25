/**
 * The blind recount against the reading: every count the two recounters saved (check/recount-a.json,
 * check/recount-b.json, written by subagents with their own code from 00-fissato.md and the rows) beside the
 * reading's own (out/read/*.json). usage: node c1-compare-recount.mjs  ->  out/recount-compare.txt
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const L = [];
const say = (x = "") => L.push(x);
const runs = new Map(J("out/read/runs.json").map((m) => [`${m.tag}|${m.sched}|${m.arm}|${m.seed}`, m]));
const saved = J("out/read/saved.json");
const rule = J("out/read/rule.json");
const mirror = J("out/read/mirror.json");
let compared = 0;
let bad = 0;
const same = (what, mine, theirs, tol = 0) => {
    compared++;
    const eq =
        Array.isArray(mine) || Array.isArray(theirs)
            ? JSON.stringify(mine) === JSON.stringify(theirs)
            : typeof mine === "number" && typeof theirs === "number"
              ? Math.abs(mine - theirs) <= tol
              : mine === theirs;
    if (!eq) {
        bad++;
        if (bad <= 60) say(`DIFFERENT ${what}: the reading ${JSON.stringify(mine)}, the recount ${JSON.stringify(theirs)}`);
    }
};
for (const part of ["a", "b"]) {
    const f = `check/recount-${part}.json`;
    if (!existsSync(U(f))) {
        say(`${f}: MISSING`);
        bad++;
        continue;
    }
    const X = J(f);
    const before = compared;
    const seen = new Set();
    for (const r of X.runs) {
        if (String(r.tag).includes("@")) continue;
        const k = `${r.tag}|${r.sched}|${r.arm}|${r.seed}`;
        const m = runs.get(k);
        seen.add(k);
        if (!m) {
            bad++;
            say(`${k}: a run the recount has and the reading has not`);
            continue;
        }
        if (part === "a") {
            same(`${k} processed`, m.processed, r.processed);
            same(`${k} track`, m.track, r.track);
            same(`${k} held`, m.held, r.held);
            same(`${k} heldShippedRefused`, m.heldShippedRefused, r.heldShippedRefused);
            same(`${k} heldLoss`, m.heldLoss, r.heldLoss);
            same(`${k} heldLossCross`, m.crossHeldLoss, r.heldLossCross);
            same(`${k} ss`, m.ss, r.ss);
            same(`${k} ssOk`, m.ssOk, r.ssOk);
            same(`${k} ssKept`, m.ssKept, r.ssKept);
            same(`${k} ssCross`, m.ssCross, r.ssCross);
            same(`${k} saved`, m.saved, r.saved);
            same(`${k} savedNotCross`, m.savedNC, r.savedNotCross);
            same(`${k} savedFrames`, saved.filter((s) => s.tag === m.tag && s.sched === m.sched && s.arm === m.arm && s.seed === m.seed).map((s) => s.frames), r.savedFrames);
            same(`${k} maxPerSecond`, m.maxPerSecond, r.maxPerSecond);
        } else {
            same(`${k} accepted`, m.accepted, r.accepted);
            if (m.clip !== "exit-board") {
                same(`${k} farSteps`, m.farSteps, r.farSteps);
                same(`${k} farFrames`, m.farFrames, r.farFrames);
                same(`${k} farStepsNotCross`, m.farStepsNC, r.farStepsNotCross);
                same(`${k} unjudgedSteps`, m.unjudgedSteps, r.unjudgedSteps);
            } else {
                same(`${k} board.accepted`, m.board.accepted, r.board?.accepted);
                same(`${k} board.large`, m.board.large, r.board?.large);
                same(`${k} board.undecided`, m.board.undecided, r.board?.undecided);
                same(`${k} board.maxTargetPx`, m.board.maxET.eT, r.board?.maxTargetPx, 1e-9);
            }
        }
    }
    const absent = [...runs.keys()].filter((k) => !k.includes("@") && !seen.has(k));
    if (absent.length) {
        bad++;
        say(`recount ${part}: ${absent.length} runs of the reading are not in the recount, e.g. ${absent.slice(0, 5).join(" ")}`);
    }
    for (const arm of ["Z", "W", "Zx", "Wx"])
        for (const p of ["D15", "D25"]) {
            const mine = rule[arm][p];
            if (part === "a") {
                const g = X.gain?.[arm]?.[p];
                const c = X.cost?.[arm]?.[p];
                for (const clip of Object.keys(mine.median)) same(`gain ${arm} ${p} ${clip} median`, mine.median[clip], g?.median?.[clip], 1e-9);
                same(`gain ${arm} ${p} up`, [...mine.up].sort(), [...(g?.up ?? ["?"])].sort());
                same(`gain ${arm} ${p} down`, [...mine.down].sort(), [...(g?.down ?? ["?"])].sort());
                same(`gain ${arm} ${p} holds`, mine.gain, g?.holds);
                for (const clip of Object.keys(mine.worst)) {
                    same(`cost ${arm} ${p} ${clip} worst`, mine.worst[clip], c?.worst?.[clip], 1e-9);
                    same(`cost ${arm} ${p} ${clip} median`, mine.costMedian[clip], c?.median?.[clip], 1e-9);
                }
                same(`cost ${arm} ${p} over`, [...mine.over].sort(), [...(c?.over ?? ["?"])].sort());
                same(`cost ${arm} ${p} holds`, mine.cost, c?.holds);
            } else {
                const s = X.safety?.[arm]?.[p];
                same(`safety ${arm} ${p} large`, mine.large, s?.large);
                same(`safety ${arm} ${p} pairs with more far frames than S`, mine.more.length, s?.more?.length);
                same(`safety ${arm} ${p} mirrorExtra`, mine.mirrorExtra, s?.mirrorExtra);
                same(`safety ${arm} ${p} holds`, mine.safety, s?.holds);
            }
        }
    if (part === "b")
        for (const [c, m] of Object.entries(mirror)) {
            const t = X.mirror?.[c];
            same(`mirror ${c} states`, m.states[0], t?.states);
            same(`mirror ${c} shipped`, m.shipped[0], t?.shipped);
            same(`mirror ${c} second`, m.second[0], t?.second);
            same(`mirror ${c} second where the shipped is refused`, m.extra[0], t?.secondWhereShippedRefused);
        }
    say(`recount ${part}: ${X.runs.length} runs, ${compared - before} values compared; the recounter's choices: ${(X.choices ?? []).length ? X.choices.map((c, i) => `(${i + 1}) ${c}`).join(" ") : "none"}`);
}
say(`\n${compared} values compared, ${bad} different or missing  ->  ${bad === 0 ? "THE RECOUNT AGREES" : "THE RECOUNT DISAGREES"}`);
writeFileSync(U("out/recount-compare.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
process.exit(bad ? 1 : 0);
