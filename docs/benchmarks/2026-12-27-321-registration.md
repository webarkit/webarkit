# #321, M18's tablet session: the question, the runs, the rule and the driver, registered before any counted run (2026-12-27)

Part of [#321](https://github.com/webarkit/webarkit/issues/321), the last item of M18. It decides one
option of the tracker, `secondTry: { mode: "last-pose" }`, off by default since
[#320](https://github.com/webarkit/webarkit/issues/320): when a held step is refused, the step runs once
more on the same frame, from the last pose, before the lock drops.

**No run of the session has been made.** This page, the driver, the run check, the analysis and the judge
are fixed here. The pre-flight and the 48 counted runs come later, under a brief of their own.

Every figure below comes from `dev` at `7171f93` (the merge of PR #323), from M9's committed exports, or
from the rows saved by [#319's record](2026-12-25-319-m18-second-try.md), called "the record" here.

## The question

On the Tab 9, does the second try interrupt the tracking less often **and bring new poses sooner**,
without accepting wrong ones?

Both halves matter. On the slower desktop pace both improved. On the faster one, over the record's three
hand-held clips together, the interruptions barely fell (5.10 to 4.95 per minute) and the wait for a new pose
got slightly longer (9.86 to 10.06 seconds). That came from one moment of `hand-dim`, a clip this session does
not run. In M9 the tablet lay between the two paces, or at the slower one; in the trial it was slower still (below).

## What is already known

**The two desktop checks.** The first said no and that no stands. The second said yes on three clips
filmed by hand, each played once from eight different first frames. The record has both.

**The two paces** are the record's. A frame's **rest** is its whole time less the tracker's step. T, the
slower, has a rest of 31.2 ms, M9's median on this tablet. F, the faster, has 19.0 ms, chosen and not
measured. Clip by clip, the median rest of M9's `TRACK` frames is 32.6 ms on `pinball-bench-table` and
26.6 ms on `pinball-bench`: at the slower pace on the first, between the two on the second.

Of this session's three clips, two are clips those checks ran, and the third is a piece of one. Off → on,
the means of the second check's eight starts, computed for this page from its saved rows and counted as this
page counts (below): each pass from the moment both arms track. So the waits and the shares leave out the
clip's beginning, which the record counts, and are lower and higher than the record's. The differences between
the arms are the same as over the whole passes for the interruptions and the wait.

| pace, clip | interruptions per minute | wait for a new pose, s per minute | `TRACK` share, points |
| --- | ---: | ---: | ---: |
| T, `pinball-bench-table` | 9.42 → 0.00 | 1.75 → 0.00 | +1.75 |
| T, `pinball-bench` | 31.20 → 8.92 | 14.50 → 8.45 | +10.63 |
| T, the whole of `hand-far` | 19.70 → 13.05 | 21.23 → 20.45 | +1.31 |
| F, `pinball-bench-table` | 0.00 → 0.00 | 0.00 → 0.00 | 0.00 |
| F, `pinball-bench` | 7.64 → 7.01 | 8.61 → 7.08 | +2.00 |
| F, the whole of `hand-far` | 7.65 → 7.28 | 14.87 → 14.46 | +0.31 |

**What is not known, on purpose:** what the second try does between seconds 5 and 21 of `hand-far`. Those
rows exist, inside the whole clip's. They were not read apart for this page, and no tracker ran on the new
clip, on the desktop or on the tablet. The SIFT estimates on it were made, for the judge; they say nothing
of the tracker. **One thing was seen by the way:** the table above needed the moment at which both arms first
track, and on the whole of `hand-far` it is on average 6.6 seconds in, at both paces, which is inside the new
clip's stretch. It was seen after the reading below was chosen, and changed nothing.

**M9's sixteen runs** on `pinball-bench-table` and `pinball-bench` were read in full for this page. They
are all "off", since the option did not exist. The rule was tested on them (below).

**What has changed in the tracker since M9's build** (`8192265`, against `7171f93`). Under
`packages/*/src`, one commit changes behaviour, `cfd50ae`, which adds this option. Two more, `90667aa` and
`9c60f1f`, change comments in `cv-backend-jsfeatnext`. jsfeatNext is 1.2.0 in both, and `METRICS_VERSION` is
2 in both. With the option off no result changes (#320). So the off arm runs M9's tracker, on whatever
Chrome the tablet has that day; M9's was 156.0.

## The runs

- **Two arms.** Off: no `?secondTry=` in the address. On: `?secondTry=last-pose`. The page records the
  option in both, `{ mode: "off" }` in the first.
- **Everything else is M9's pinned string:**
  `mode=tracking&target=wnft&detection=sync&clip=<clip>&loops=4&window=2000&seed=1&run=<n>`.
- **Three clips, a block each, in this order:**

| block | runs | clip | seconds | frames |
| --- | --- | --- | ---: | ---: |
| `table` | 1 to 16 | `pinball-bench-table.mp4` | 8.900 | 267 |
| `wall` | 17 to 32 | `pinball-bench.mp4` | 11.960 | 298 |
| `handfar` | 33 to 48 | `pinball-hand-far.mp4`, new | 15.995 | 480 |

- **Eight pairs a clip.** The two runs of a pair are next to each other, one off and one on. The order
  inside the pairs is off-on, on-off, on-off, off-on, and the same again. Every run's address, arm, place
  and export name is in [`2026-12-27-321-session-table.json`](2026-12-27-321-session-table.json).

**Why pairs.** M9's runs drift inside a block. Each run read alone, `pinball-bench-table`'s first
four runs have 13.06 interruptions per minute and its last four 8.01. That is 5.06 more before rounding, as large as the
effect looked for, and it confirms the maintainer's quick reading of "about 5". The wait drifts with it, from
7.88 to 5.53 seconds per minute. `pinball-bench` drifts less: 25.40 to 22.89, and 17.59 to 16.37. In the
order above, a drift that is a straight line inside each group of four pairs cancels.

## The new clip

`pinball-hand-far.mp4` is seconds 5 to 21 of `hand-far.mp4`, filmed on the tablet on 2026-12-25. The
stretch was fixed in #321's brief before anyone looked at it. The command, the quality and the hashes are in
[`examples/README.md`](../../examples/README.md).

- **Why `hand-far`:** of the record's three hand-held clips, the shipped tracker loses it most often, and
  the second try gained least on it in proportion.
- **Why 16 seconds:** the page keeps 2,000 frames, and a run plays five loops. At the fastest pace the
  tablet could keep, about 22 frames a second, that is 5 × 16 × 22 = 1,760. At the fastest M9 measured,
  20.15 a second on the static clip, it is about 1,612. The pre-flight checks it on the tablet.

## The words

Those of the record, restated for an export of the tablet.

- **A counted loop** is one of loops 1 to 4; loop 0 warms up. **Each counted loop is read as a pass of its
  own.** At a wrap the video jumps from its last frame to its first, and the tracking should break in both
  arms. No interruption and no wait crosses a wrap.
- **Where a loop's reading begins: the first moment at which both runs of the pair track.** Loop k of the off
  run is set beside loop k of the on run. At a clip time t, each run is at the last frame it has shown. The
  reading begins at the first t at which both of those frames are `TRACK`, and each run is read from that frame
  of its own on. **What comes before is left out of both runs, and of all three figures:** interruptions, wait
  and `TRACK` share.
- **Why not each run's own first detection,** which this page used at first. On M9's exports that is sound: the lock
  drops at all 64 wraps of the two clips. But the new clip may have the target in view at
  once, and then a lock can cross the wrap, by an accepted step or, in the on arm alone, by a kept second try.
  That run's first detection comes only after its first loss. Read from there, its loss, its wait and the good
  stretch before them would be left out, in that run alone. **The stretch left out would depend on the arm, so
  the rule was changed before any run.** Exchanging the two runs exchanges their figures and nothing else.
- **What it costs.** On M9's runs it leaves out 2.75 seconds of a loop's 8.9 on the table clip and 4.66 of 11.96 on the
  wall clip, so the levels are lower than with the first reading: the mean wait is 2.86 and 11.40 seconds per minute.
  Per minute is still of the whole loop. **An arm that locks later than the other is not charged for it.** The
  option acts only on a held lock, so until a loop's first one the two arms run the same code; the seconds to each
  run's own first detection are given beside.
- **A loop in which the two runs never track at one time** has no start. It is left out of both, named, and counted
  by arm beside the rule. That would hide an arm that failed to lock there, so **with one such loop anywhere in the
  session the rule gives no outcome:** the analysis says what it would have been without them, and the maintainer
  rules. M9's couples have none. If a pair has no loop with a start, there is nothing to read, and the analysis stops.
- **A loop with no detection at all** is no special case. If the run tracks through it, on a carried lock, it is
  read as any other. If it never tracks, the loop has no start.
- **A pose is delivered** at its frame's own stamp plus its own time: `timestampMs + timings.total`.
- **An interruption:** a frame that is not `TRACK` right after one that is, inside a loop, after its start.
- **The wait for a new pose:** from the delivery of a pose to the delivery of the next, unless the next is
  a `TRACK` on the frame right after it. A wait still open at the end of a loop runs to the stamp of that
  loop's last frame.
- **Per minute** is per minute of the clip time of the counted loops that have a start, whole: the same
  minutes for the two runs of a pair.
- **The `TRACK` share:** of the frames from the loops' starts on, those that end in `TRACK`, in percent.
- **Wrong:** a pose 5 processed px or more from the SIFT estimate of its frame. The distance is the root
  mean square over the centres of the target's 8×8 grid that the estimate puts inside the image.
- **The judge** is [`2026-12-27-321-judge.json`](2026-12-27-321-judge.json), looked up by media time. It was
  made before any run, by the record's own SIFT script
  ([`2026-12-27-321-make-judge.mjs`](2026-12-27-321-make-judge.mjs) says how). **It has a usable estimate on
  every frame of the three clips,** so the record's "no usable estimate" has no case here. The fewest inliers
  are 307 on the table clip, 24 on the wall clip and 31 on the new one.
- **Distinct clip frames:** a frame of a clip on which a second try was kept, in a counted loop, counts once,
  whatever the number of runs and loops. It is wrong if any pose that a second try kept on it is; a pose of
  the shipped step on the same frame does not count here. **A second try kept across a wrap is judged with the
  others:** a wrong pose is wrong wherever it is accepted.

## The rule

For each pair, d = on − off. For clip c, m_c is the mean of its eight d and s_c their sample standard
deviation, over 7. For the three clips together:

```text
D  = (m_table + m_wall + m_handfar) / 3
SE = √((s_table² + s_wall² + s_handfar²) / 8) / 3
ν  = 7 · (Σ s_c²)² / Σ s_c⁴                  Welch and Satterthwaite; between 7 and 21, not rounded
the 95% interval:  D ± t(0.975; ν) · SE
one clip's own:    m_c ± t(0.975; 7) · s_c / √8
```

- **R1, fewer interruptions.** For the interruptions per minute, D is at most −15% of the off arm's figure
  (the mean of the three clips' off means), and the interval is wholly below 0.
- **R2, new poses sooner.** For the wait, the interval is wholly below 0.
- **R3, no less tracking.** For the `TRACK` share, D is not negative.
- **R4, no clip made worse.** On no clip is the wait's own interval wholly above 0.
- **R5, no wrong poses.** Of the distinct clip frames on which a second try was kept, over the three clips,
  at most 5% are wrong; or none, if fewer than 20 were judged.

| outcome | when |
| --- | --- |
| **on by default** | R1 to R5 all hold |
| **removed** | R5 fails, or the wait's interval over the three clips is wholly above 0 |
| **kept, off** | anything else |
| none | in any counted loop the two runs of a pair never track at one time ("The words") |

The rule gives the recommendation. The maintainer rules.

**What the brief left open, closed here:**

- **The rule is read only on 24 whole pairs.** With fewer there is no outcome, and the maintainer rules on
  what to do.
- **No second try kept, anywhere:** there is nothing to judge, and R5 holds. The arms then differ only in the
  time the refused tries cost.
- **R5's "none, if fewer than 20"** changes nothing, since one frame in 19 is already more than 5%. It is
  kept as the brief wrote it. One wrong in exactly 20 is 5%, and holds.
- **An off arm with no interruption at all:** a fall in proportion has no meaning, and R1 fails.
- **Eight equal differences on every clip:** the interval has no width, and is read as a point.
- **Two runs of a pair with a stop between them:** the pair stands, whatever the time between. The analysis
  names every pair whose runs are more than ten minutes apart.
- **A run repeated** is made at once, before the next one of the table, so the order inside its pair stays
  the registered one.

## How often the rule is wrong, on M9's runs

`2026-12-27-321-error-rates.mjs` does it, seed 321; its output is
[`2026-12-27-321-error-rates.txt`](2026-12-27-321-error-rates.txt).

**What is assumed, since M9 has two clips and four pairs of each.** A pair of a simulated session is any two
runs of M9 made one after the other on a clip, seven such couples a clip, drawn with replacement and kept in
the order they were made; the registered order says which of the two is "on". The third clip is taken once as the wall
clip and once as the table clip, the two spreads we have. Each is read again with the spread half as large
again. That the new clip's spread is between those is an assumption; nothing measures it. The effects added
are those of the table above, clip by clip, and no figure goes below zero. R5 is taken as held throughout,
since M9's runs have no second try.

| M9's runs, all "off" | cases | "on by default" | "removed" |
| --- | ---: | ---: | ---: |
| **Nothing added.** M9's own pairs, every balanced way | 36 | 0% | 0% |
| M9's own pairs, every way | 256 | 0% | 1.2% |
| three clips of eight pairs, the four assumptions | 20,000 each | 0.1 to 0.7% | 2.4 to 2.5% |
| **The slower pace's effects added.** M9's own pairs, both ways | 36, 256 | 100% | 0% |
| three clips of eight pairs | 20,000 each | 98.9 to 100% | 0% |
| **Half of them.** M9's own pairs, balanced and every way | 36, 256 | 66.7%, 68.4% | 0% |
| three clips of eight pairs | 20,000 each | 57.1 to 97.6% | 0% |
| **The faster pace's effects added.** M9's own pairs, both ways | 36, 256 | 2.8%, 0.4% | 0% |
| three clips of eight pairs | 20,000 each | 0.7 to 2.7% | 0 to 0.2% |

The brief asked for a change if the rule said "on" by chance in more than 5% of cases, or could not tell
the slower pace's effect from nothing. **Neither happens, so no change to R1 to R5 is proposed.** Two things did
change, for the reason in "The words": where a loop's reading begins, and the case with no outcome. These figures are
those of the new reading.

**The smallest effect eight pairs see four times in five,** the same on every clip:

| | M9's spread | half as large again |
| --- | --- | --- |
| R1, interruptions per minute | a fall of 3.4 to 4.0, 20 to 23% of the off arm's | 5.1 to 5.4, 27 to 34% |
| R2, the wait, seconds per minute | a fall of 1.0 to 1.3, 15 to 18% | 1.7 to 1.9, 23 to 29% |

**A lock carried across the wraps, in one arm alone.** The same script takes each of M9's sixteen runs beside a
copy of itself in which every counted loop opens on a carried lock. Nothing else differs, so the three figures
should not either:

| the copy's lock | the first reading: interruptions and wait from the run's own first detection, the share of every counted frame | the pair's common start |
| --- | --- | --- |
| held until the run's own first `TRACK` | up to 6.74 interruptions and 7.79 s per minute, 33.5 points | 0, 0, 0 |
| lost on the next frame | 0, 0, up to 0.87 points | 0, 0, 0 |

Then whole sessions with no other effect, the third clip as the wall. With the held lock in the on arm alone,
the first reading says "on by default" 97.3% of the time; in the off arm alone, "removed" 100%. The common start
says "on" 0.9% and 0.0%, and "removed" 0.7% and 7.2%. It is not the 0.1% and 2.4% of no lock at all, because two different
runs are paired: from the moment both track until the copy's own first `TRACK`, the copy's lock cannot be lost, by
construction, while the other run's can. **So a lock held in the off arm alone at every wrap would still remove the
option 7.2% of the time, against 2.4%.** The loops that open on a carried lock are counted by arm, beside the rule.

**What this says plainly:**

- **"Kept, off" does not mean no effect.** An effect half as large as the slower pace's ends there up to
  four times in ten.
- **R1's 15% is less than what the session sees four times in five.** A true fall of exactly 15% passes R1
  less than half of the time.
- **R2 rests on the three clips together.** On the whole of `hand-far` the slower pace's gain in the wait was
  0.8 seconds per minute, less than R2's smallest effect.
- **R4 catches only a large harm.** Give the first two clips the slower pace's effects, and the new one nothing
  but a longer wait. With 1 second per minute more, the rule still says "on by default" in 47 to 79% of the
  sessions; with 2, in 2 to 44%; with 3, in 0 to 12%. No condition reads one clip's interruptions or share
  alone.
- **R5 counts the frames on which a second try was kept, not what follows.** A wrong pose kept once and then
  held by the shipped step for a second counts as one frame, and as good tracking in R1 to R3. The wrong poses
  per 1,000 accepted steps, in both arms, show it, and they are read beside the rule.
- **R3 is a coin toss when the share does not change:** with no effect it holds half the time. It stops an
  option that costs tracking; it is no evidence that one gains it.

## Read, never part of the rule

- The step's time on the frames without a second try, with one kept and with one refused, apart.
  `trackerTimings.trackMs` holds both steps on a frame that ran two. ADR-0001's 8 ms is about one step.
- Second tries run and kept, per minute and per clip; and an interruption's time on this tablet, which is
  what a saved frame would have cost.
- Interruptions and waits of half a second or more, apart.
- Wrong poses per 1,000 accepted steps, in both arms. **The shipped step has its own on `pinball-bench`**
  ([#92](https://github.com/webarkit/webarkit/issues/92)). The brief names frames 191 and 271, which are the
  desktop's. In M9's eight runs on the tablet they are frames 159 (once), 199 (once) and 271 (four times), 7.6,
  34.1 and 20.9 px from the estimate, each on 8 inliers: 6 of 2,244 accepted steps. On the table clip, none
  of 3,391. Frame 191 is not among them.
- `acquire` and the step's time in run order, as M9's V9.
- The off arm beside M9's runs on the same two clips. The tablet's pace has changed since ("The trial").
- **How the loops begin, by arm and clip:** the seconds that the rule leaves out of each loop; the seconds to each
  run's own first detection; the loops that open on a carried lock; the loops without a common start, named; the
  loops in which a run never tracks; and the `TRACK` share of every counted frame.
- The three figures with each run read alone, as this page did at first, with their intervals and no
  outcome. Runs during which the page was hidden.

## Validity

M9's rules ([its registration](2026-11-10-243-registration.md), "Validity rules"), with this session's freeze,
runs and arms. V1 to V8 are read by [`2026-12-27-321-run-check.mjs`](2026-12-27-321-run-check.mjs) after each
run, and again by the analysis.

- **V1.** `run.failure` is `null` and `run.endedBy` is `"done"`.
- **V2.** The export's manifest is the freeze's, field for field, `builtAt` apart.
- **V3.** The parameters are those of the run's row in the session table: the recorded address
  (`.url.txt`), the export's own fields, and the export's name.
- **V4.** The target's SHA-256 is `9e8eb486…`, M9's. The clip's is the registered one, read on the PC before
  Start and after the export is pulled (`.clip.txt`).
- **V5.** What the page was served at Start is what the manifest says.
- **V6. The arm.** `tracker.options.secondTry` is recorded, and is the arm's own: `{ mode: "off" }` or
  `{ mode: "last-pose" }`. In the on arm every frame carries `secondTry`; in the off arm none does. The pose
  filter is off, no pose guard is on, the seed is 1 with the policy `frame`, `metricsVersion` is 2 and
  `protocol.sessionRun` is true.
- **V7.** The link did not drop, by M9's link monitor (`.link.txt`).
- **V8.** The page's loop rule and `scripts/stall-check.mjs` refuse nothing.
- **V9, V10.** Heat and visibility are reported and stop nothing, as in M9.
- **V11, the analysis's own.** The run's start and end, and on every frame the fields it reads, are there. Every
  accepted pose is finite and has its estimate. Every pair has at least one loop with a common start.
  `runSummary`, recomputed from the frames, is the recorded one bit for bit. The export is still the one the
  driver pulled, by the SHA-256 in its journal. A failure here stops the reading, with a second attempt beside
  it or without, and the maintainer rules.

**A run that fails V1 to V8, or that the driver could not bring to its end,** is run again once, at its own
place. The second attempt's files end in `-again`. A second failure stops the session, and the maintainer rules
before anything else runs, in an addendum to this page. Neither the driver nor the analysis knows a third
attempt: if the ruling allows one, the addendum says how it is read, before it is made. The failed attempt's
journal stays, and the record names the run, the time and the reason.

**A pair counts only whole. No figure of an arm is read before the 48th run has passed,** not only a block's
sixteenth (the maintainer, 2026-12-28): until all 48 stand, the analysis refuses `--block` as it does `--session`.
`--checks-only` prints no figure, and may be given at any time. Nothing read decides a new run. If the campaign ends
early, the maintainer rules on what is read.

## The session: one command, and nobody at the tablet

```bash
bash docs/benchmarks/2026-12-27-321-session.sh <output folder>             # the counted runs left in the block
bash docs/benchmarks/2026-12-27-321-session.sh <output folder> preflight   # the pre-flight's two runs
bash docs/benchmarks/2026-12-27-321-session.sh <output folder> prova       # a static run, the first and then the second
bash docs/benchmarks/2026-12-27-321-session.sh <output folder> stato       # what is done and what is next
bash docs/benchmarks/2026-12-27-321-session.sh <output folder> --dry-run   # what it would do
```

The maintainer connects the tablet, unlocks it, gives the command and leaves. The driver makes the runs that
are left in the block, in the table's order. It stops by itself at the block's end, or at the first thing it
cannot go past, with one line in Italian that says what happened and what to do. **The same command goes on
from where it was.**

**Before every run** it checks, and refuses to start if one fails:

- the serving checkout: `check:provenance` passes, and nothing in the freeze has changed;
- the page server: `no-store`, and the freeze's manifest. If none answers it starts one, on this PC only, and
  stops it at the end;
- the tablet: connected, authorised, awake, unlocked, battery at 20% or more; the screen set to stay on while
  charging and the battery saver off. The tunnel is made if it is missing;
- the clip's SHA-256;
- Chrome: no other program on its DevTools, no other bench page open. A page of the session's own that was
  left open is closed. Other tabs are neither touched nor named;
- Chrome started, if it was closed, so that the tabs it brings back are looked at too;
- 120 seconds since the last run's end; and, for a command's first run, five minutes since the link last
  dropped or adb last started, which it waits for. A drop during the wait starts it again; after three it stops;
- that the PC does not go to sleep before the block ends.

**One run:**

1. It opens the address in Chrome (`am start`), attaches to that page alone through DevTools, and waits for
   the page to be ready and in the foreground. The page stays at its top, with the camera's picture on the screen.
2. It writes the attempt in its journal, starts the link monitor and reads the clip's hash. Then it types the
   label and presses Start.
3. Once the clip plays, it closes the DevTools connection and removes the forward, while loop 0, the
   uncounted one, still plays. It confirms on the tablet that no client is left. **Nothing is attached and no
   adb command is sent while the counted loops play.**
4. It waits five clip lengths and ten seconds, attaches again, and checks that it is the same page, not
   reloaded, and that the page says `done`. It ends the link monitor there.
5. It presses Download, copies the export and compares the two hashes. It takes only a name that the page can write
   for this session's label, `bench-nft-tracking-Tab-9-WiFi-<milliseconds>.json`, and ignores any other in that
   folder. It reads the clip's hash again, closes the page's tab and moves the export into a folder of its own on the
   tablet (`Download/webarkit-m18`). Then it runs the run check.

DevTools is used for `Runtime.evaluate` alone, with no domain enabled. It changes no setting of the
tablet. On the PC it moves, renames and deletes nothing.

**What it remembers** is only files: beside each export, `<export>.steps.txt`, one line a step with its time.

- **An attempt interrupted before DevTools was detached** is spent.
- **From there on, a trouble of Chrome's DevTools or of the PC does not spend it, nor one of the cable once the
  run is found to be over.** The driver tries for a minute, then stops with the page open. The next command
  takes the attempt up where its journal ends: it waits until the loops are over, sending nothing to the tablet,
  and collects the run. An attempt so collected has played as any other, with nothing attached, and passes the
  same V1 to V8. One case is left: a PC that dies in the instant in which it writes the export's file.
- **What spends it is its page,** if it is gone, reloaded or not over, **or the run check.** V7 is part of it: a
  link that dropped before the run was found to be over fails it.
- **A command with another word** (`preflight`, or none) refuses to begin while a run of this one is still to be
  collected, and says which command to give first.

**If an export does not arrive** in the tablet's downloads, the driver leaves the page open and asks the
maintainer to look at the tablet, touch "Scarica" if Chrome asks, and give the command again. An export that
has landed meanwhile is taken as it is.

**Asked of the maintainer, not changed by the driver:** the screen that stays on while charging ("Rimani
attivo", in the developer options), the battery saver off, Chrome's automatic update off in the Play Store, and the
PC's sleep off. The session's record says how they were set.

**Expected length,** from the clips' durations, the 120 seconds of idle and about 25 seconds around each run:

| block | expected |
| --- | ---: |
| `table` | 51 minutes |
| `wall` | 55 minutes |
| `handfar` | 60 minutes |
| **in all, pauses excluded** | **about 2 hours and 45 minutes** |

## The freeze

What may not change from the pre-flight's first run to the last export:

- the serving checkout's head, and the bundle and the manifest built there. It is a git worktree of its own,
  detached at `dev`'s merge of this page's pull request, never committed into; the exports are committed from
  another one;
- the node of `.nvmrc`, v24.21.0;
- the tablet's Chrome and Android versions. Chrome's automatic update is the likely offender, so it is turned off in
  the Play Store before the pre-flight and stays off until the last export;
- the driver, the run check, the analysis, the rule, the readings, the judge and the session table, and M9's
  link monitor and run check, by their SHA-256;
- the clips and the target. `examples/targets/pinball.wnft` keeps the SHA-256 of M9 from the pre-flight until
  the last export is committed (`AGENTS.md`).

The pre-flight writes all of it but the last line into `freeze.json`, with the manifest beside it, in the
output folder. The driver compares it before every run and stops if anything differs. V4 holds the clips and
the target.

## Before the pre-flight: the tablet restarted, and two static runs

The maintainer's order for the day (2026-12-28). It is not optional.

1. Chrome's automatic update is turned off in the Play Store, until the last export.
2. The tablet is restarted, and unlocked.
3. Two runs of `pinball-static.mp4`, off arm, are made as in "The trial", in an output folder of their own:
   `bash docs/benchmarks/2026-12-27-321-session.sh <another folder> prova`, given twice.
4. Then the pre-flight.

It is the only cheap way to tell the tablet's own state from the new Chrome, which "The trial" could not. If the times
come back to M9's, it was the tablet's state. If they do not, a restart does not mend it, and Chrome is the likelier
cause. **The result decides nothing:** the session goes on at whichever pace the tablet has, and the record says which.

## The pre-flight, for the next brief

Two runs, not counted, with the same driver:

1. **`pinball-bench`, on.** Second tries fire, at least one is kept, and every field the analysis reads is
   there.
2. **`pinball-hand-far`, off.** The run fits the page's window of 2,000 frames.

Then `node docs/benchmarks/2026-12-27-321-analysis.mjs --manifest <out>/provenance.json --dir <out>/preflight
--checks-only preflight`. It prints each check's verdict and no figure of an arm. **No comparison is read:** the
two runs are of two clips. If it fails, the counted runs do not start, and the maintainer rules.

## The trial

Two runs of `pinball-static.mp4`, **off arm only**, to try the driver and nothing else: the static clip is not in
the session and does not lose the lock.

**Both runs are valid** (2026-12-27, 22:31 to 22:36 UTC, Chrome 159, on `7171f93`), each from one command, with nobody
at the tablet: V1 to V8 pass, and so does `--checks-only trial`. Each run is a block of its own there, so the driver
stopped between the two, and the same command made the second. The second waited out the idle by itself. The two exports
are kept by the maintainer and are not committed.

**Three commands stopped before any run was made,** and nothing was measured in them. In the first Chrome did not
answer DevTools within ten seconds, for a reason not found; the driver now brings Chrome to the front and asks again for
a minute. In the second the driver took its own connection, closed a moment before, for another program's; it now waits
up to five seconds for it to leave. In the third the freeze refused the driver so corrected, as it should; the trial then
began again in a folder of its own.

**The times are not within the range of M9's eight static runs.** Medians over the counted loops:

| static clip, off | `acquire`, ms | step, ms | frames a second |
| --- | ---: | ---: | ---: |
| M9's eight runs, Chrome 156 | 27.5 to 28.3 | 9.3 to 9.5 | 19.7 to 20.6 |
| the trial's two, Chrome 159 | 33.0, 31.8 | 12.8, 12.7 | 18.2, 18.7 |

So six more runs of the same clip were made, off arm only, one thing changed at a time. A seventh did not start,
because the comparison's own page server had been stopped too soon.

| build | Start | the page | `acquire` | step | frames a second |
| --- | --- | --- | ---: | ---: | ---: |
| M9's `8192265` | DevTools | at its top | 31.3 | 12.7 | 18.8 |
| `7171f93` | DevTools | at its top | 31.5 | 12.7 | 18.8 |
| M9's `8192265` | DevTools | scrolled to Start | 22.6 | 12.6 | 14.6 |
| `7171f93`, twice | DevTools | scrolled to Start | 22.6, 22.8 | 12.7, 12.8 | 14.6, 14.6 |
| `7171f93` | a tap, nothing attached before the end | scrolled to Start | 22.7 | 12.5 | 14.6 |

- **It is not the newer build:** M9's own is as slow today.
- **It is not driving the page:** a run started by a tap gives the driver's figures, with the page in the same place.
- **What is left is Chrome, 156 then and 159 now, or the tablet's own state.** The tablet had not been restarted since
  before M9. The two were not told apart: that needs the older Chrome, or a restart, which now comes before the
  pre-flight.
- **Where the page is scrolled changes the pace.** With the camera's picture off the screen the tablet shows 14.6
  frames a second and not 18.8. M9's runs left about 5 ms between one frame's work and the next, as the runs at the top do
  (4), and not 31. The driver opens a new page for every run and leaves it at its top, so the picture is on the screen in
  every run of both arms. **Nobody scrolls the page.**

**What it means for the session.** Both arms meet the same tablet, so the comparison stands. But the tablet is slower than
in M9: on this clip a frame's rest is 33 to 34 ms, against 29. The off arm beside M9's will differ for that too, and
the pace may be slower than the slower desktop one.

## The exports' storage: a proposal

**Decided on 2026-12-28: plain JSON.** What follows is the proposal as it was made.

The README's rule ("How exports are stored") says that new exports switch to gzip once `docs/benchmarks` passes
about 20 MB stored in git. Measured with its command on `7171f93`, in a fresh and repacked bare clone:
**1,126 blobs, 19.96 MB stored,** 143 MB on disk. So this session is the one that passes it.

But the rule assumed that gzip makes an export smaller for a clone. It does not:

| M9's sixteen table and wall exports | size |
| --- | ---: |
| on disk, plain JSON | 21.6 MB |
| **stored in git, plain JSON** (git compresses them, one against the other) | **2.86 MB** |
| the same as `.json.gz`, level 9, which git cannot compress further | 3.17 MB |

At the same rate the 48 exports are about 82 MB on disk, more than the 65 MB of the brief because the new
clip's runs are longer, and about 11 MB stored.

**Proposed: plain JSON, as now.** `git diff` and GitHub keep reading it, and a clone pays slightly less than
with gzip. What gzip would save is the checkout, about 70 MB of it. If that matters more, gzip is the form;
brotli is about 30% smaller than gzip, and fewer tools read it. The analysis reads plain JSON only. **The
maintainer decides,** before the exports are committed, and the README's rule is then corrected.

## Left to the maintainer

1. The form of the exports, above.
2. Whether the rule stands as written. **It has one outcome more than the brief's table:** none, if in any counted
   loop the two runs of a pair never track at one time. Two limits are worth a look, and neither was changed here: R5
   does not see the wrong poses that follow a wrong second try, and R4 lets a small harm on one clip through. The
   smallest change for the first would be a stop, with no outcome, if the on arm has more wrong poses per 1,000
   accepted steps than the off arm.
3. After the session, the option itself.

**Ruled by the maintainer on 2026-12-28, before any counted run:**

- **The 48 exports stay plain JSON.** The README's rule is corrected in the pull request that commits them.
- **The rule stands as registered,** with its fourth outcome, "none".
- **No stop on wrong poses per 1,000 accepted steps.** It would compare two small counts: M9's off runs have 6 wrong in
  2,244 on the wall clip. With no real difference between the arms, the on arm would have more of them close to half of
  the time, and the session would end with no outcome for nothing. They are read beside the rule, in both arms, with the
  frames named, and the maintainer looks at them before ruling.
- **No figure of an arm is read before the 48th run has passed,** as "Validity" now says.
- **The tablet is restarted before the pre-flight,** as "Before the pre-flight" says.

## What this session will not show

- **One target, one tablet, one day.** Each clip is one recording, played 64 times. The interval speaks of the
  runs' spread on these three clips, not of other clips.
- **A video, not the camera.** The frames come from a file at the pace the tablet can decode.
- **The two older clips are the ones on which the idea was seen,** in the first check. Only the new one was not
  chosen for it; and it comes from a clip of the second check, whose whole result is known.
- **SIFT is an estimate,** not a reference. Its own error is not in the interval.
- **The arms cannot be blind.** The rule, the judge and the analysis are fixed here for that reason.

## The files

| file | what it is |
| --- | --- |
| `2026-12-27-321-session.sh` | the one command: finds the pinned node and starts the driver |
| `2026-12-27-321-session.mjs`, `-tablet.mjs` | the driver, and what it touches: adb, DevTools, the server |
| `2026-12-27-321-session-table.json` | every run, in order |
| `2026-12-27-321-run-check.mjs` | V1 to V8 on one export |
| `2026-12-27-321-analysis.mjs` | V11, the rule and what is read beside it |
| `2026-12-27-321-rule.mjs`, `-readings.mjs` | the rule and the words above, as functions |
| `2026-12-27-321-judge.json`, `-make-judge.mjs` | the SIFT estimates, and how they were made |
| `2026-12-27-321-error-rates.mjs`, `.txt` | the rule on M9's runs |
| `*-321-*.test.mjs`, `-fixtures.mjs` | their tests, in `npm run test:benchmarks` |

M9's files are imported and never edited.

## The independent review

**The rule, recounted.** An agent that had seen none of this work was given this page without this section, the
analysis and M9's sixteen exports, and wrote its own code from the text. The pairing was the first four of the registered
order on M9's own pairs: `table` and `wall`, four pairs each. Its figures and this page's code agree to every digit it
gave, on the sixteen runs and on the rule:

| M9, off-on, on-off, on-off, off-on | D and its 95% interval | degrees of freedom | read |
| --- | --- | ---: | --- |
| interruptions per minute | −1.362 (−7.463 to 4.739), −7.9% | 4.92 | R1 fails |
| wait, s per minute | +0.254 (−1.529 to 2.038) | 4.56 | R2 fails; R4 holds |
| `TRACK` share, points | −0.152 (−3.400 to 3.096) | 3.48 | R3 fails |

The outcome is "kept, off", as it should be between runs that are all the same tracker. It also found again,
with its own code, the exact counts of the first table of error rates, over the 36 and the 256 orders.

**What it found, and what changed here before any run:**

- **An arm that never tracks in a loop** had its failure left out with the loop. The rule now gives no outcome then.
- The `TRACK` share beside the rule was labelled as if read from the first detection; it is of every counted frame.
- The interval of a condition was printed with two decimals, and could round onto 0. It now has six digits.
- A loop tracked throughout, with no detection, was shown as the slowest to detect. It is now counted apart.
- What the reading leaves out on M9's clips, and what R4 and R5 do not see, are now written out.
- The smallest effects with the wider spread were too small: at the falls first written here, R2 held in 72 to 76% of the
  sessions and not in 80%, because a wait cannot go below 0. They are now searched on the sessions themselves.

**What it found and was left as it is.** The two limits of R4 and R5 are the brief's rule, and are left to the
maintainer. So was `--block`, which gave a block's figures after its sixteenth run, and with them the direction before the
session's end; the maintainer has since closed that. One thing it could not settle: at the common start one run's lock is
often newer than the other's, and a newer lock might be lost sooner or later than an older one. M9's eight runs a clip
point one way on the table clip and the other on the wall clip.

**An earlier recount,** by another agent, was of the first reading, and also agreed to every digit. It found that a second
try kept across a wrap would have counted against the on arm alone. Closing that by reading each loop from its own first
detection opened the opposite case, which the maintainer saw; the common start closes both. It also found that an export
changed on the PC after it was pulled was treated as a failed attempt; it now stops the reading. R5's "none, if fewer than
20" is redundant: it is the brief's wording, and harmless.

**Two findings of the pull request's own review,** by Qodo, both right and both corrected on 2026-12-28, before the
freeze:

- **A file name from the tablet's shared download folder went into a shell command unchecked.** A name with a quote in
  it, written there by another program, could have run commands on the tablet. The driver now takes only the names the
  page can write, and checks again one it reads back from a journal.
- **A loop without a common start was left out, and its minutes were not.** This page says "of the counted loops that have
  a start"; the code divided by all four. On M9's run 25 with one loop so dropped, 20.07 interruptions per minute read
  15.05. It touches only the case in which the rule gives no outcome. The error rates, run again, are the same byte for
  byte.

**The driver, reviewed** by a second agent, on a fake tablet and without touching the real one. It found no
overwrite, no Start pressed twice and no attempt counted twice. It found that a run already over could be lost
to a trouble of the cable, of Chrome or of the PC. A third agent read the whole change and found two more such
cases, and four checks that no test held. "What it remembers" above is what changed. Left as it is: a
page server whose driver was killed outright stays on. The next command finds it, checks what it serves, uses
it, says so and leaves it on.
