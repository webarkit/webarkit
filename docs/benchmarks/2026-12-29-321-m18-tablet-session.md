# M18's tablet session: the second try, ruled on by default (2026-12-29)

Part of [#321](https://github.com/webarkit/webarkit/issues/321). 48 counted runs on the Tab 9, half with
`secondTry: { mode: "last-pose" }` and half without, read by the rule
[registered on 2026-12-27](2026-12-27-321-registration.md), before any counted run.

## 1. The outcome and the ruling

**The rule says "on by default": R1 to R5 all hold. The maintainer ruled so on 2026-12-29.** The default is still
"off" in the code: it changes in a pull request of its own.

With the second try, over the three clips together, and in each loop from the moment both runs of a pair track:

- the tracking is interrupted **8.06 times a minute and not 16.78**, 52% less;
- the wait for a new pose is **11.35 seconds a minute and not 15.06**;
- the share of frames that end in `TRACK` is **89.5% and not 84.8%**;
- **no second try that was kept gave a wrong pose:** 239 of them over the whole loops, on 70 different frames of the
  clips.

**The limits.** One target, one tablet, one day, and recorded video, not the camera. The gain is large on the two
clips on which the idea was first seen, and small on the third. How much a faster device would gain was not measured.

## 2. The rule

Differences are on − off, over the three clips together, with their 95% intervals.

| | what it asks | figure | holds |
| --- | --- | --- | --- |
| R1 | interruptions a minute: at least 15% fewer, the interval below 0 | **−52.0%**: −8.72 (−10.14 to −7.30) | yes |
| R2 | wait for a new pose, s a minute: the interval below 0 | **−3.70** (−4.56 to −2.85) | yes |
| R3 | `TRACK` share, points: does not fall | **+4.70** (+3.56 to +5.84) | yes |
| R4 | no clip whose own interval of the wait is above 0 | **none:** `table` −4.77 to −2.26, `wall` −7.98 to −3.54, `handfar` −3.14 to −0.52 | yes |
| R5 | of the clip frames on which a second try was kept, at most 5% where that try is wrong | **0 of 70** | yes |

- **The fourth outcome, "none", does not apply:** in every counted loop the two runs of a pair track at one time.
- **An independent recount agrees.** An agent that had not seen the results wrote the calculation again from the
  registration's text. The 269 figures compared are equal, to the decimals that the analysis prints, and so is the
  outcome. They are those of R1 to R4, per pair, per clip and over the three clips; R5's counts are equal too.
- **The registration's text leaves one point open:** whether a run's `TRACK` share pools the frames of its four loops
  or averages the loops' four shares. Pooled, as the analysis does, it is +4.70 points; averaged, +4.82. R3 holds both
  ways.

## 3. By clip, off and on

Each is the mean of eight runs an arm. The difference has the clip's own 95% interval.

| | clip | off → on | difference | of the off arm |
| --- | --- | ---: | ---: | ---: |
| interruptions a minute | `table` | 13.90 → 1.26 | −12.64 (−16.25 to −9.03) | −91% |
| | `wall` | 19.91 → 9.09 | −10.82 (−13.56 to −8.08) | −54% |
| | `handfar` | 16.53 → 13.83 | −2.70 (−4.05 to −1.34) | −16% |
| wait, s a minute | `table` | 4.46 → 0.95 | −3.52 (−4.77 to −2.26) | −79% |
| | `wall` | 15.02 → 9.26 | −5.76 (−7.98 to −3.54) | −38% |
| | `handfar` | 25.69 → 23.86 | −1.83 (−3.14 to −0.52) | −7% |
| `TRACK` share, % | `table` | 96.41 → 99.31 | +2.90 (+1.86 to +3.94) | |
| | `wall` | 80.60 → 89.63 | +9.03 (+5.80 to +12.25) | |
| | `handfar` | 77.46 → 79.62 | +2.16 (+0.70 to +3.62) | |

The rule reads each loop from the moment both runs of the pair track, so it leaves out how each loop begins. **That
makes all the levels above look better than whole loops do, in both arms.** The `TRACK` share over whole loops:

| `TRACK` share of every counted frame, % | off → on | difference |
| --- | ---: | ---: |
| `table` | 82.00 → 85.20 | +3.20 (+2.16 to +4.23) |
| `wall` | 55.18 → 64.12 | +8.93 (+5.94 to +11.93) |
| `handfar` | 72.04 → 74.67 | +2.63 (+1.46 to +3.80) |

And the wait, each run alone, when the one from a loop's last pose to the next loop's first is counted too: 21.71 → 17.49
seconds a minute on `table`, 34.79 → 29.03 on `wall`, 31.30 → 29.13 on `handfar`. That is 14% less over the three clips,
where the rule's own reading gives 25%. The seconds saved are about the same, 4.05 a minute and 3.70: what is added is
how each loop begins, and before a run's first lock the option does nothing.

## 4. The second tries

| clip | run | kept | distinct clip frames kept | wrong | the farthest from the SIFT estimate |
| --- | ---: | ---: | ---: | ---: | ---: |
| `table` | 94 | 56 (60%) | 15 | 0 | 0.75 px |
| `wall` | 208 | 123 (59%) | 28 | 0 | 1.40 px |
| `handfar` | 183 | 60 (33%) | 27 | 0 | 0.49 px |
| all | 485 | 239 (49%) | 70 | 0 | |

A pose is wrong at 5 px or more. The two farthest were drawn on their frames and looked at, knowing what they were: by
eye both are right.

**What this does not see.** R5 judges the second try's own pose, not what follows it. And two of the 70 frames, `wall` 271
and 272, do have wrong poses, given by the ordinary step in other passes: they are in the next section.

## 5. The wrong poses, in both arms

**Of the accepted `TRACK` steps, 13 are wrong with the option off, of 8,972, and 6 with it on, of 10,005. None of the
19 is a second try's.** They are few, and read beside the rule: no interval was computed on them, and "fewer wrong
poses" is not a result of this session.

| clip, frame | distance, px | inliers | off: runs | on: runs |
| --- | ---: | ---: | --- | --- |
| `table` 84 | 5.8 | 10 | 4, 12 | |
| `table` 204 | 5.7 | 13 | 7 | |
| `table` 224 | 12.7 | 8 | 15 | |
| `table` 227 | 9.1 | 8 | 4, 7 | |
| `wall` 159 | 7.6 | 8 | 23 | |
| `wall` 199 | 34.1 | 8 | | 19 |
| `wall` 271 | 20.9 | 8 | 17, 22, 30 (twice), 31 | 24, 27 (twice), 29, 32 |
| `wall` 272 | 20.5 | 8 | 28 | |

- **Per 1,000 accepted steps,** off and on: `table` 2.21 and 0; `wall` 3.77 and 2.55; `handfar` 0 and 0.
- **The six of the on arm are the ordinary step's.** Each comes 3 to 28 frames after a kept second try 0.1 px from the
  estimate, in the same lock. R5 does not count them.
- **`wall` 159, 199 and 271 were wrong in M9 too,** at the same distances, when the option did not exist. M9 had no
  wrong pose on `table`, in 3,391 steps.

**The detections' wrong poses, apart.** Of the poses that a detection gave, 128 of 2,221 are wrong with the option off
and 143 of 1,874 with it on. All of them come before the run's first `TRACK` of their loop, where there is no lock and
the option does nothing, so none is in the rule's figures. After two of them, one an arm, at frame 75 of `table`, the
next frame is a `TRACK` 0.5 px from the estimate.

## 6. What it costs

The step's time in ms, median (95th percentile). The table reads every counted frame that ran a step, those whose step
was refused included; over the off arm's frames that end in `TRACK` alone, the eight runs of a clip put together, it is
17.2 (22.7) on `table`, 18.7 (23.7) on `wall` and 19.3 (23.6) on `handfar`.

| | `table` | `wall` | `handfar` |
| --- | ---: | ---: | ---: |
| off | 17.5 (23.8) | 20.4 (24.7) | 20.2 (25.0) |
| on, without a second try | 17.4 (23.4) | 19.5 (24.2) | 19.9 (24.9) |
| on, one kept: both steps | 45.6 (56.6) | 42.5 (48.4) | 45.4 (55.8) |
| on, one refused: both steps | 47.5 (69.4) | 48.0 (50.7) | 47.7 (51.5) |

- The last two rows rest on few frames, 38 to 123 a cell, so their 95th percentiles are rough.
- **On a frame that tries twice, the two steps take 23 to 30 ms more** than the one step of the arm's other frames,
  between the medians.
- **That is 3.0% of the on arm's frames in this table on `table`, 7.4% on `wall` and 3.1% on `handfar`.**
- **An interruption of the off arm lasts, on average, 216, 226 and 186 ms** on the three clips.
- The on arm shows more frames a second than the off arm, not fewer: 12.2 against 11.6, 9.6 against 8.8, and 12.3
  against 11.9.

## 7. The tablet's pace

Medians over the counted loops, in ms; where there are more runs, the mean of their medians, or the least and the most.
**The rest** is a `TRACK` frame's whole time less the tracker's step, as the registration defines the two desktop
paces: T has 31.2 ms and F 19.0.

| clip | | `acquire` | rest | step | a frame without `TRACK`, whole | frames a second |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| static | M9, eight runs | 27.5 to 28.3 | 28.7 to 29.5 | 9.3 to 9.5 | | 19.7 to 20.6 |
| | first trial, 2026-12-27, two runs | 33.0, 31.8 | 34.0, 32.7 | 12.8, 12.7 | | 18.2, 18.7 |
| | after the restart, two runs | 32.9, 32.9 | 34.0, 34.0 | 13.1, 13.3 | | 18.0, 18.0 |
| `table` | M9 | 31.9 | 32.7 | 12.8 | 119 | 14.5 |
| | session, off | 37.2 | 38.2 | 17.5 | 178 | 11.6 |
| `wall` | M9 | 25.0 | 26.5 | 15.9 | 85 | 10.4 |
| | session, off | 17.9 | 19.6 | 20.5 | 122 | 8.8 |
| `handfar` | session, off | 25.8 | 26.5 | 20.2 | 147 | 11.9 |

**What is known:**

- **The computing is slower than in M9.** On `table` and `wall` the step takes 37% and 29% longer, and a frame without
  `TRACK`, on which the detection runs, 49% and 44%.
- **Restarting the tablet did not bring M9's times back.** Nor is it the newer build or the driver: on 2026-12-27, on the
  static clip, the step took 12.6 and 12.7 ms in two runs of M9's own build, and 12.5 in one started by a tap with
  nothing attached (registration, "The trial").
- **On `wall` a frame is acquired faster than in M9,** 17.9 ms against 25.0. Why is not known.
- **The pace held over the session.** In run order, the medians of `acquire` stay within 35.4 to 37.8 ms on `table`,
  17.8 to 18.6 on `wall` and 25.6 to 26.1 on `handfar`.

**What is only likely:** that the cause is Chrome, 156 in M9 and 159 now. It was not tested, since that needs the older
Chrome.

## 8. What the maintainer knew when he ruled

1. **`handfar` gains the least, and it is the only clip not chosen for this idea.** The other two are clips on which the
   first desktop check saw it; this one is a piece of `hand-far`, from the second check. With the option on, it still has
   13.83 interruptions and 23.86 seconds of wait a minute. The gain is there, since the three intervals leave out 0,
   but not in every pair: in pair 2 the interruptions are the same in both arms, and in pair 6 the wait is 0.26 seconds
   a minute longer and the share 0.39 points lower.
2. **The two desktop paces did not foretell the tablet.** On `wall` the rest is that of the faster pace, 19.6 ms against
   19.0, but the gain is closer to the slower one's: 19.91 → 9.09 interruptions a minute, where the desktop gave
   7.64 → 7.01 at the faster pace and 31.20 → 8.92 at the slower. Both models have a step of 13.4 ms
   ([the second check](2026-12-25-319-m18-second-try.md), "The words, as fixed before the runs"); here its median is
   17.5 to 20.5.
3. **A faster device was not measured.**
4. **The long waits, half a second or more, say nothing about the second try.** The maintainer was given them as a limit,
   since on `wall` they do not fall, and they are not one. There are 88 in the counted loops, and 86 come before the
   run's first `TRACK` of that loop, where there is no lock and the option does nothing. The other two are on `handfar`,
   in the off arm. So neither the rise on `wall` nor the fall on `table` is the option's doing.

   | waits of half a second or more, off and on | in all | before the first `TRACK` | after it | a minute |
   | --- | ---: | ---: | ---: | ---: |
   | `table` | 28 and 15 | 28 and 15 | 0 and 0 | 5.90 and 3.16 |
   | `wall` | 11 and 14 | 11 and 14 | 0 and 0 | 1.72 and 2.19 |
   | `handfar` | 12 and 8 | 10 and 8 | 2 and 0 | 1.41 and 0.94 |

5. **One step alone is already over the 8 ms of [ADR-0001](../adr/0001-nft-tracker-ts-reference-above-cvbackend.md),
   point 5,** without the option, and was in M9.
6. **One target, one tablet, one day, recorded video.** Each clip is one recording, played again and again: the
   intervals speak of the runs' spread on these three clips, not of other clips.

Two more limits are the registration's own. The distances are from a SIFT estimate, not from a reference. And the arms
cannot be blind, which is why the rule, the judge and the analysis were fixed before the runs.

He read the six points in a summary written in Italian after the session, which is not in the repository. **Where it and the
outputs differ, this page follows the outputs.** The summary did not say that `wall` 159 was wrong in M9 too. It gave one
figure for how often a frame tries twice, about 4 in 100, and on `wall` it is 7.4. It put the slowdown since M9 at about
30 to 50%, and the four figures of section 7 are 29 to 49%.

**Ideas, not results.** On a faster device the gain could be smaller, since at the desktop's faster pace it was close
to nothing. And 16 of the 19 wrong `TRACK` poses rest on 8 inliers, which is matter for
[#92](https://github.com/webarkit/webarkit/issues/92), not for this option.

## 9. How the session went

- **Settings.** The page was served from `dev` at `08c9785`, on Node v24.21.0. The tablet had Chrome 159.0.8154.112. At
  every run it was on USB power, kept awake, at 100% charge, with the battery saver off. The maintainer turned off
  Chrome's automatic update and restarted the tablet before the static runs; no file records those two.
- **Times,** UTC, all on 2026-12-29, of the driver's commands. The first counted run began at 13:52:08.

| | from | to | valid runs |
| --- | --- | --- | ---: |
| static clip, after the restart | 12:10:52 | 12:19:18 | 2 of 2 |
| pre-flight | 12:21:22 | 12:26:20 | 2 of 2 |
| `table`, runs 1 to 16 | 13:52:03 | 14:38:23 | 16 of 16 |
| `wall`, runs 17 to 32 | 14:38:48 | 15:30:55 | 16 of 16 |
| `handfar`, runs 33 to 48 | 15:31:11 | 16:28:58 | 16 of 16 |

- **Incidents: none.** Every run was valid at its first attempt, the driver never stopped, and no page was hidden.
- **The result was read once.** No figure of an arm was read before run 48 had passed. Then the checks of all 48 runs
  were read, and after them the rule and the three blocks. The recount, the lists of the wrong poses and the pace came
  after that, and changed nothing of the rule. For this record the same commands were run again, from a fresh checkout,
  and gave the same output. No file records this order, nor that the recount's agent had not seen the results, nor the
  look at the two drawings: they are the word of the session that did them.

## 10. The files, and how to make every figure again

Everything is in [`2026-12-29-321-m18-tablet-session-out/`](2026-12-29-321-m18-tablet-session-out/), beside this page:
392 files, 101.7 MB. The registration's date is in the exports' names, as it fixed them.

| folder | what it holds |
| --- | --- |
| `session/` | the session as the driver left it: `counted/`, 48 exports with five text files each; `preflight/`, two more; `freeze.json`, `provenance.json`, `session.log` |
| `static-2026-12-29/` | the two static runs after the restart, off arm, with their own three files |
| `static-2026-12-27/` | `trial-b/`, the first trial's two static runs; `trial-cause/`, the six more, listed below. The registration said that the two were not committed: they are now, since its conclusion rests on all eight |
| `reading/` | what the analysis printed: `checks-counted.txt`, `session.txt`, `block-table.txt`, `block-wall.txt`, `block-handfar.txt` |
| `recount/` | the independent recount: its code, what it was given (`dati/`), its result (`risultato.md`, `risultato.json`), its own checks (`verifica.txt`) and the comparison with the analysis (`confronto.txt`) |
| `poses/` | the wrong `TRACK` poses (`lista.txt`), the wrong detections (`detection-sbagliate.txt`, and one by one in `detection-elenco.txt`), the kept second tries' distances (`frames.txt`), and the code that made them. `draw.py` draws the poses of the two `.json` lists; the drawings, 15 MB, are not committed |
| `pace/` | the tablet's pace: `pace-statico.txt` and `pace-sessione.txt`, and their code |
| `option-320/` | the scripts of [#320](https://github.com/webarkit/webarkit/issues/320) and their outputs, below |
| `again.sh` | makes every saved reading again and compares it |

Some names and a few words in them are Italian: "lista" and "elenco" are list, "sbagliate" wrong, "risultato" result,
"dati" data, "confronto" comparison, "verifica" check, "calcola", "regola" and "scrivi" compute, rule and write.

**Where each figure is:**

| section | files |
| --- | --- |
| 1 and 2 | `reading/session.txt`; the off and on levels, `recount/risultato.md`; the 269 figures, `recount/confronto.txt`; the averaged `TRACK` share, `recount/verifica.txt` |
| 3 | the differences, the whole loops and the waits from loop to loop, `reading/session.txt`; the first table's levels, `recount/risultato.md` |
| 4 | `reading/session.txt`, `recount/risultato.md`, `poses/frames.txt` |
| 5 | `poses/`; M9's, the registration |
| 6 | `reading/session.txt`; the frames that end in `TRACK`, the last command below; the frames a second, `pace/pace-sessione.txt` |
| 7 | `pace/`, `static-2026-12-27/trial-cause/read.txt` |
| 8 | `reading/session.txt`; where the long waits are, the last command below; the desktop's figures, the registration, "What is already known"; the paces, [the second check](2026-12-25-319-m18-second-try.md) |
| 9 | `session/session.log`, `session/freeze.json`, `static-2026-12-29/session.log` |

**To make them again,** from the repository's root, in a POSIX shell, with the Node of `.nvmrc`:

```sh
npm ci && npm run build
D=docs/benchmarks/2026-12-29-321-m18-tablet-session-out
A="node docs/benchmarks/2026-12-27-321-analysis.mjs --manifest $D/session/provenance.json --dir $D/session/counted"
$A --checks-only counted        # the 48 runs' validity, and no figure
$A --session                    # the rule, and what is read beside it
$A --block table                # one block; also wall and handfar
sh $D/again.sh ../m18-again     # these five, the recount, the poses and the pace, each compared with the saved output
```

`../m18-again` is the folder that `again.sh` works in, and it must not exist yet. The script takes about 20 seconds and
ends with "18 the same, 0 different". The scripts are committed as they ran, with
the paths of the machine they ran on; it runs copies with those paths replaced. It was written for this record, on
2026-12-30, and two outputs that the session had printed and not saved were made with it: `poses/frames.txt` and
`recount/verifica.txt`. Every other file has the bytes of its source.

The long waits, and the step on the frames that end in `TRACK`, with M9's beside it, are in no saved output. This prints
them, from the exports and with the readings' own functions:

```sh
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { LONG_MS, loops, waits } from "./docs/benchmarks/2026-12-27-321-readings.mjs";
import { stats } from "./examples/js/bench-metrics.mjs";
const B = "docs/benchmarks/", E = B + "2026-12-29-321-m18-tablet-session-out/session/counted/";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const step = (name, runs) => {
    const tracked = runs.flatMap((e) => loops(e).flat()).filter((f) => f.state === "TRACK" && !f.secondTry);
    const { n, p50, p95 } = stats(tracked.map((f) => f.trackerTimings.trackMs));
    console.log(name, "step on", n, "TRACK frames, ms: median", p50.toFixed(1), "p95", p95.toFixed(1));
};
const { counted } = json(B + "2026-12-27-321-session-table.json");
for (const clip of ["table", "wall", "handfar"])
    for (const arm of ["off", "on"]) {
        const runs = counted.filter((r) => r.clip === clip && r.arm === arm).map((r) => json(E + r.exportName + ".json"));
        const long = runs.flatMap((e) => {
            const first = new Map(loops(e).map((l) => [l[0].loop, l.find((f) => f.state === "TRACK")?.index ?? Infinity]));
            return waits(e).filter((w) => w.ms >= LONG_MS).map((w) => w.index <= first.get(w.loop));
        });
        console.log(clip, arm, "long waits", long.length, "before the first TRACK", long.filter(Boolean).length);
        if (arm === "off") step(clip + " off", runs);
    }
for (const [clip, from] of [["table", 17], ["wall", 25]])
    step("M9 " + clip, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => json(B + "2026-11-12-tab9-m9-" + clip + "-" + (from + i) + ".json")));
'
```

**The six more static runs of 2026-12-27,** all off arm, on Chrome 159. The build is in each export, as
`provenance.manifest.head`; how each was started is in its name, and `cause.mjs` is the script that made them.
`read.txt` has their figures, with M9's eight and the trial's two.

| file | build | started at, UTC | Start pressed by | the page |
| --- | --- | --- | --- | --- |
| `m9-dt-901.json` | M9's `8192265` | 22:39:58 | DevTools | at its top |
| `m9-scroll-902.json` | M9's `8192265` | 22:43:59 | DevTools | scrolled to Start |
| `new-scroll-903.json` | `7171f93` | 22:45:15 | DevTools | scrolled to Start |
| `new-dt-904.json` | `7171f93` | 22:46:30 | DevTools | at its top |
| `new-scroll-905.json` | `7171f93` | 22:47:46 | DevTools | scrolled to Start |
| `new-tap-906.json` | `7171f93` | 22:49:14 | a tap | scrolled to Start |

**What #320's scripts showed.** They run the tracker, on clips and saved rows that are not in the repository, so
`again.sh` leaves them out.

- `prove.mjs`, started by `prove-all.sh`: through the option, with nothing overridden, the tracker writes the same rows
  as the second desktop check's arms, byte for byte, in all 96 files: 118,734 rows, 563 second tries, 184 of them kept.
  `out/prove.option.*` is from the working tree, `out/prove.final.*` from the commit `a577972`.
- `cost.mjs`: on that desktop, over 90 second tries of one clip, a second try takes 0.95 times the refused step before
  it, and 1.27 times an accepted step, in the medians (`out/cost.json`).

**Their size in git.** With the README's command, in a throwaway bare clone repacked alone, as M9's were measured:
`docs/benchmarks` goes from 20.14 MB stored to 33.86 with this folder, 13.72 more. Alone the folder takes 13.77, 9.66 of
them the 48 runs': a few of its files were already stored. This page is not in the count.
