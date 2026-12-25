# The saved rows

What each saved file holds, so that the counts can be made again from the rows alone. The rule and its definitions are in `00-fissato.md` and `00-fissato-nota-1.md`; nothing here is a result.

## The runs

`out/runs/<tag>.<schedule>.<arm>.s<seed>.frames.jsonl`: one JSON object per line, **one per processed frame**, in the order processed.

- **tag:** the clip's name without `.mp4`. `pinball-bench-table@41` is the table clip run with an acquisition of 41.0 ms (beside).
- **schedule:** `every` (every frame), `D15`, `D25` (a step of 15 or 25 ms, acquisition 20.4 ms, detection 83.2 ms; the next frame processed is the first whose time is at or after this frame's time plus the time it cost).
- **arm:** `S` shipped; `Z`, `W`, `B` as the brief's table; `Z0` is Z with no time charged; `Zx`, `Wx` are Z and W with no second start on a step across the loop; `Sp` is S charged one more step on a held step across the loop that it refuses (note 1).
- **Six loops** of the clip are replayed on one timeline, loops 0 to 5; **loops 1 to 4 are counted.**

| clip                  | frames a loop | processed at |
| --------------------- | ------------: | ------------ |
| `pinball-bench`       |           298 | 480 × 270    |
| `pinball-bench-table` |           267 | 203 × 360    |
| `pinball-fast`        |           898 | 480 × 270    |
| `pinball-fast-locked` |           905 | 480 × 270    |
| `pinball-distance`    |         1,486 | 480 × 270    |
| `pinball-edge`        |         1,136 | 480 × 270    |
| `exit`                |         2,118 | 480 × 270    |
| `exit-board`          |           490 | 480 × 270    |
| `pinball-static`      |           363 | 203 × 360    |
| `pinball-tilt-cross`  |           417 | 203 × 360    |
| `pinball-tilt-mid`    |           657 | 203 × 360    |
| `pinball-tilt-sweep`  |           868 | 203 × 360    |

### A frame row

The first 22 fields are those of M17's rows (`a4-pace.mjs`), with the same names and values:

| field                                                                            | what it is                                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clip`                                                                           | the clip's file name                                                                                                                                                            |
| `loop`, `frame`                                                                  | the loop (0 to 5) and the frame's index in the clip (from 0)                                                                                                                    |
| `media`                                                                          | the frame's time in the clip, seconds                                                                                                                                           |
| `state`                                                                          | `TRACK` (a tracking step was accepted), `DETECT` (a detection succeeded on this frame) or `LOST`                                                                                |
| `reason`                                                                         | why the frame is `LOST`, else `null`                                                                                                                                            |
| `step`                                                                           | whether a tracking step ran on this frame (it runs when the tracker holds a lock)                                                                                               |
| `loss`                                                                           | why the step, as the arm kept it, was refused; `null` if it was accepted or none ran. A refused step is followed by a detection on the same frame                               |
| `attempted`, `observed`, `unconverged`, `rejected`, `lost`, `stepInliers`, `rms` | the kept step's counts: the shipped start's, or the second start's when its pose was kept                                                                                       |
| `matches`, `detInliers`                                                          | the detection's, `null` on a `TRACK` frame                                                                                                                                      |
| `H`                                                                              | the detection's homography on a `DETECT` frame, else `null`                                                                                                                     |
| `proc`                                                                           | the count of processed frames before this one                                                                                                                                   |
| `prev`, `cur`                                                                    | which frames the lock's two poses came from when this frame's step started, as indices `k` on the timeline; `prev` is `null` on a lock's first step; both `null` without a lock |
| `cross`                                                                          | the step is **across the loop**: `prev` or `cur` is before the first frame of this frame's loop                                                                                 |

Appended for this check:

| field          | what it is                                                                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `arm`, `seed`  | the run                                                                                                                                                                                                     |
| `k`, `time`    | the frame's index on the six loops' timeline (`loop` × frames a loop + `frame`) and its time there, seconds                                                                                                 |
| `held`         | `true` for a **held step** (the lock had two poses, `prev` not `null`), `false` for a lock's first step, `null` when no step ran                                                                            |
| `Ht`           | the accepted pose on a `TRACK` frame: the homography from target px (512 × 640) to frame px at the processing size, nine numbers in row order; else `null`                                                  |
| `sh`           | the **shipped start**'s outcome on this frame: `{ ok, loss, inliers, observed, attempted, rms }`; `null` when no step ran                                                                                   |
| `ss`           | the **second start**'s outcome, the same fields and `kept` (its pose is the one the arm used); `null` when it did not run                                                                                   |
| `wi`           | arms `S` and `Sp` only, never applied: what the second start gives from the same state, on a held step that the shipped start refused or accepted with 13 inliers or fewer                                  |
| `H1`           | the shipped start's pose, when a second start (or `wi`) ran and the shipped start was accepted                                                                                                              |
| `H2`           | the second start's pose when it ran and was accepted (in `S` and `Sp`, `wi`'s)                                                                                                                              |
| `pred`, `last` | on a held step that the shipped start refused or accepted with 13 inliers or fewer: the prediction the shipped start began from, and the lock's last pose, which the second start begins from. Homographies |
| `charged`      | how many more steps' time this frame was charged: 1 when a second start ran on `D15` or `D25` (0 in `Z0`), 1 for `Sp`'s extra step, else 0                                                                  |

`out/runs/<tag>.<schedule>.<arm>.s<seed>.steps.jsonl`: one row per accepted `TRACK` step, M17's fields (`index` is `k`, `inliers`, `u`, `H` and the rest) and `arm`, `seed`, `kept` (`shipped` or `second`).

`out/runs/*.summary.json`: one per process: the worktree's head, Node, ffmpeg, the hashes of the target, the clip, `00-fissato.md` and the script, and for each seed the three fatal checks' outcomes and each arm's counts and row hashes.

## The estimates and the reference

- `out/sift/<clip>.json`: `frames[i]` is `{ frame, H, nin, good }`: SIFT's estimate of frame `i`, a homography from target px to frame px at the processing size (`null` with fewer than 12 inliers), its inliers and its ratio-test matches. `processing` is the size.
- `../2026-12-24-316-exit-reading/out/s3-reference.json` (M17's, `exit-board` only): `frames[i].R1` is the reference homography of frame `i`, target px to frame px at 480 × 270, and `frames[i].refErr` the reference's own error `r`, frame px.

## The mirrored frames

`out/mirror/<clip>.every.s1.mirror.jsonl`: one row per held step of arm S (every frame, seed 1): `loop`, `frame`, `k`, `cross`, and three outcomes with the fields of `sh`: `real` (the shipped start on the frame itself), `m1` (the shipped start, from the same state, on the frame mirrored left to right) and `m2` (the second start on the mirrored frame).

## The times

`out/timing/timing-<clip>.every.B.s1.json`: one triple per held step of arm B in a pass run alone: the shipped start's `trackMs`, the second start's, and whether the shipped start was accepted.

## The distances, in formulas

They are `00-fissato.md`'s ("Le distanze"), written out.

- **A homography** `H` is nine numbers in row order, `h0` to `h8`. It maps `(x, y)` to `((h0·x + h1·y + h2) / w, (h3·x + h4·y + h5) / w)`, with `w = h6·x + h7·y + h8`.
- **The grid:** the 64 points `((i + 0.5)·64 − 0.5, (j + 0.5)·80 − 0.5)`, `i` and `j` from 0 to 7, in target px (the target is 512 × 640).
- **`e` of a pose `H` against an estimate `M`:** the square root of the mean, over the 64 points, of the squared distance between where `H` and `M` put the point. Frame px at the processing size.
- **The scale of `M`:** the square root of the absolute determinant of the Jacobian of `M`'s map at the target's centre, `(255.5, 319.5)`. Frame px per target px.
- **`e` in target px:** `e` ÷ the scale of `M`.
- **Far** (against SIFT's estimate of the frame): `e` in target px ≥ 5 / 0.45.
- **On `exit-board`** `M` is `R1`. The limit in frame px is `(5 / 0.45)` × the scale of `R1`. **Large:** `e` ≥ limit and `e` − limit ≥ `refErr`. **Undecided:** |`e` − limit| < `refErr`.
- **In view:** a grid point that `M` puts inside the frame: `w` > 0, −0.5 < x < width − 0.5 and −0.5 < y < height − 0.5.
