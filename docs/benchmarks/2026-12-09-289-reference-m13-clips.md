# #289: the segmented references for the Tab 9 clips of 2026-12-09

[#289](https://github.com/webarkit/webarkit/issues/289) brings three clips the Tab 9 recorded on 2026-12-09 into the bench, as
`examples/videos/pinball-distance.mp4`, `pinball-edge.mp4` and `pinball-fast-locked.mp4`. This record is their segmented
corner references, made by [#277](https://github.com/webarkit/webarkit/issues/277)'s method
([`2026-11-21-277-segmented-reference.md`](2026-11-21-277-segmented-reference.md)) in the form #279 gave the fast clip's
([`2026-11-27-279-reference-fast.md`](2026-11-27-279-reference-fast.md)): artoolkit-nft-bench's `segment.py`, per frame, the
poster's four corners or the reason it was rejected. A reference, not a criterion: it informs (is a lock on the poster?), it
does not judge a few pixels.

**What this record does not hold:** any comparison with the tracker on these clips, or any tracking figure. That is
[#290](https://github.com/webarkit/webarkit/issues/290)'s, after its registration. No tracker ran to make this record.

## Files

For each clip, `<clip>` one of `distance`, `edge` and `fast-locked`:

- `2026-12-09-289-reference-<clip>.json`: one row per frame of the clip, with its media time, its status (`accepted`, or the
  rejection reason) and, when accepted, its corners TL, TR, BR, BL in the bench's processing pixels (480×270). Its SHA-256 is
  recorded in the script as `REFERENCE_SHA256[<clip>]`:

  | Clip          | Frames | SHA-256                                                            |
  | ------------- | ------ | ------------------------------------------------------------------ |
  | `distance`    | 1486   | `dfe8b92ab985cb8af30f53e529cfb73b9261e22b9e1cea1775cb1c27c5bfbfd1` |
  | `edge`        | 1136   | `c19385d3aa2e0fbe5dc990db15b64769c74176a38d61e442b172e2f37a414757` |
  | `fast-locked` | 905    | `098fca7f1a917ee3dcfe5a263786a7a689337df316a9472745a70b61da0d2ce7` |

- `2026-12-09-289-reference-<clip>-figures.txt`: what the run printed.
- The script is #284's, extended as #286 extended it, one entry of `SESSION_CLIPS` per clip:
  `node docs/benchmarks/2026-11-21-277-segmented-reference.mjs segment --clip <clip> --nftbench <artoolkit-nft-bench clone>
  --python <python> --runs <dir> --write docs/benchmarks --figures docs/benchmarks/2026-12-09-289-reference-<clip>-figures.txt`.
  `segment` without `--clip`, and `--clip fast`, run exactly as before; `compare` reads none of the three.

## Method

- **Source and basis.** Each reference is segmented at 1280×720 on the file its bench clip was encoded from:
  artoolkit-nft-bench's `data/videos/tab9-2026-12-09/<clip>.mp4` at the merge commit of its PR #28,
  `70620176c0839867191b61938341d8deb42a23bf`, read from git's object store and refused unless its SHA-256 is the entry's
  (`examples/README.md` lists the three). Its corners are scaled to the processing frame (×0.375, pixel centres kept), as the
  wall's and the fast clip's are. The script refuses each bench clip unless it hashes as recorded and has the same frame times
  as its source. As for the fast clip, the file segmented is not the bench file, a CRF 28 encode, but its source; the two
  files' acceptance by `verify_encode.py` differs on 1 frame of `distance` and none of the others (`examples/README.md`).
- **The check.** Each bench clip itself, decoded and scaled to 480×270 as the replay decodes it, segmented the same way: what
  each size accepts, and how far apart their corners are.
- **The segmenter.** `segment.py` at `d629264` (SHA-256 `b17b43ae…70ff`), as for the wall, table and fast clips; its blob is
  the same at `7062017`. Python 3.12.2, OpenCV 5.0.0, NumPy 2.5.3 (artoolkit-nft-bench's clone's `.venv`); ffmpeg 9.0.2.

## Acceptance

| Clip          | Accepted at 1280×720 (the reference) | Rejected                                                                    | Check at 480×270                                       |
| ------------- | ------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------ |
| `distance`    | 1478 of 1486                         | 8, all `touches-border`: frames 12–17 (0.400–0.566 s), 1484–1485 (49.451–49.485 s) | 1462 (24 `touches-border`)                             |
| `edge`        | 1123 of 1136                         | 13, all `touches-border`: frames 595–607 (19.828–20.228 s), one run         | 1102 (34 `touches-border`)                             |
| `fast-locked` | 905 of 905                           | none                                                                        | 849 (52 `refinement-disagrees`, 4 `touches-border`)    |

Every frame the check accepts is also accepted at 1280×720. On the frames both accept, the mean corner distance between the
two sizes, in processing px: `distance` p50 0.151, p90 0.282, max 5.572; `edge` p50 0.137, p90 0.209, max 0.355;
`fast-locked` p50 0.381, p90 2.340, max 4.995. It is reported, as for the wall and fast clips, not weighed.

`verify_encode.py`'s acceptance counts on the same sources (1478, 1123 and 905, in `examples/README.md`'s encode check) are not
these: it decodes with OpenCV and calls `segment_quad` alone, where this run decodes with ffmpeg to RGB, as the replay does,
and orders the corners as `segment_bank` does. Here they happen to equal.

## `edge` against the frame's edge

On `edge`, the poster touches the frame's edge in one run of the reference: frames 595–607 (19.828–20.228 s), 13 frames, all
rejected `touches-border`, so the reference has no corners there. No accepted frame of any of the three clips has a corner
within 2 processing px of the frame's edge. On `edge`'s accepted frames, the distance from the poster's right side to the
frame's right edge is at least 2.45 processing px, with a median of 18.06. artoolkit-nft-bench's session README at `7062017`, in
its checks on the originals, puts the touches or near-touches at about 14, 17, 19.8–20.2, 32 and 37 s, on frames
sampled at 640×360 by another segmentation; only the run at 19.8–20.2 s is a touch for `segment.py` at 1280×720.

`distance`'s rejections are the clip's two ends, where the poster is closest and touches the frame's top edge (that README's
checks: about 0.3–0.5 s and 49.5 s).

## `fast-locked`: exposure locked, shutter unknown

`fast-locked` was recorded with Open Camera's exposure lock, set after framing the poster in good light, and the exposure is
automatic in the other two. The lock fixes the exposure, not the shutter time, which is not known; the poster blurs on the
fastest frames (artoolkit-nft-bench's session README). The reference at 1280×720 accepts all 905 frames; the check at 480×270
rejects 52 for `refinement-disagrees`, as the fast clip's check rejected 38.

## By eye

**How the sample is drawn:** `segment_bank`'s spot-check draw, 24 frames per clip, NumPy's
`default_rng(0).choice(<frames>, 24, replace=False)`, sorted, drawn by the driver (`--overlay-sample 24,0`):

- `distance`: 4, 24, 60, 110, 257, 395, 411, 451, 742, 748, 804, 829, 895, 932, 935, 956, 996, 1078, 1197, 1210, 1244, 1345,
  1385, 1433;
- `edge`: 3, 18, 45, 84, 196, 301, 314, 343, 566, 569, 614, 633, 683, 709, 713, 729, 761, 822, 912, 925, 946, 1025, 1058,
  1094;
- `fast-locked`: 2, 14, 36, 66, 155, 238, 250, 272, 450, 451, 488, 503, 542, 562, 567, 579, 606, 654, 724, 736, 750, 815, 842,
  869.

The overlays are at 1280×720, in `<runs>/overlay-<clip>/`, `<runs>` being the directory passed to `--runs` (this record's runs passed a directory per clip, `<root>/<clip>`, so they are in `<root>/<clip>/overlay-<clip>/`), not committed. They were looked at whole,
twelve to a sheet, and each one's bottom-left corner was then cropped (100 px square around the reference's corner) and
enlarged ×2, since that is the corner the fast clip's reference got wrong. The verdicts are by eye, and no script checks them.

- **All 72 accepted.** On every one the quad lies on the poster, TL marker on its top-left corner, and TL, TR and BR sit on the
  paper's corners.
- **The bottom-left corner sits on the paper's corner on all 72**, within what the ×2 crops resolve, a few px at 1280×720
  (about 1 to 2 processing px). The fast clip's inward bias (17 of its 24, 4 to 11 processing px) is not seen on these clips. Why
  it differs has not been checked; these clips' backdrop and light are not the fast clip's.
- **Wrong quads:** none.
- **Not checked by eye:** the frames outside the sample, and among them the 52 that `fast-locked`'s check rejects for
  `refinement-disagrees`, where blur is most likely.

## Regeneration

The extension leaves the earlier references untouched: on this machine, `segment` without `--clip` regenerated
`2026-11-21-277-reference-wall.json`, `2026-11-21-277-reference-table.json` and
`2026-11-21-277-segmented-reference-segment-figures.txt`, and `segment --clip fast` regenerated
`2026-11-27-279-reference-fast.json` and `2026-11-27-279-reference-fast-figures.txt`, all byte for byte (`cmp`). A second run of
each new clip gave the same reference file, which its figures file records ("identical to the committed reference"), and
`--self-test` passes with the three new files in its hash checks.
