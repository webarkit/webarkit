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

