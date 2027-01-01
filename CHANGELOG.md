# Changelog

All notable changes to this repository are recorded here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the versions are the repository's
release tags, which every package and crate share ([ADR-0002](docs/adr/0002-lockstep-versioning.md)).

The `.wnft` target format has a version of its own, set by
[`docs/specs/nft-target-format.md`](docs/specs/nft-target-format.md) §7 and never aligned with
the release number. Each entry below says which format version that release's two codecs speak.

A pull request that changes behaviour adds its own line under **Unreleased**, in the same pull
request. At release time that section becomes the version's entry, and the same text is the
release pull request's body and the GitHub Release's notes.

## [Unreleased]

### Added

- `@webarkit/nft-tracker` has a `secondTry` option, `{ mode: "last-pose" }` or `{ mode: "off" }`:
  whether a held step that is refused runs once more from the last pose. Every result says what
  became of it, as `secondTry`, and with the option off none carries the key
  ([#320](https://github.com/webarkit/webarkit/issues/320)). It was measured on desktop replays
  ([#319](https://github.com/webarkit/webarkit/issues/319),
  [its record](docs/benchmarks/2026-12-25-319-m18-second-try.md)), and then on the tablet, whose
  session decided its default (below, under Changed).
- `examples/bench-nft.html` takes `?secondTry=last-pose`, which turns that option on in the
  tracking mode, on both detection paths. The export records it in `tracker.options`, and each
  frame of such a run carries `secondTry`; `metricsVersion` stays 2, since no definition changes
  meaning. `scripts/compare-bench.mjs` names each run's arm, and `replay-clips.mjs --transfer`
  refuses an export that ran it. Those two and `--sequence` refuse an export whose frames do not
  bear out the option it records ([#320](https://github.com/webarkit/webarkit/issues/320)).
- One bench clip, `pinball-hand-far.mp4`: 16 seconds of the target filmed by hand from farther away,
  in portrait. Both pages offer it, and `scripts/replay-clips.mjs` reads it through a form of its
  own, `--clips hand-far`, whose device schedules borrow the static clip's acquisition, not
  measured. It is the third clip of the tablet session that decided `secondTry`'s default
  ([#321](https://github.com/webarkit/webarkit/issues/321)).

### Changed

- **`@webarkit/nft-tracker` tries a refused step a second time, by default**
  ([#321](https://github.com/webarkit/webarkit/issues/321)). When the step of a lock with a previous
  pose is refused, it runs once more on the same frame, from the last pose instead of the
  prediction, before the lock drops: `DEFAULT_SECOND_TRY` is `{ mode: "last-pose" }`. **What a user
  sees, without asking for anything:** fewer lost locks, a longer step on a frame that tries twice,
  and a `secondTry` key on every result, `null` when no second try ran. A tracker that only detects
  gets the key and nothing else. **To go back,** pass `secondTry: { mode: "off" }`: the tracker is
  then exactly the one of before, with no key. The maintainer ruled it on 2026-12-29, on
  [the tablet session's record](docs/benchmarks/2026-12-29-321-m18-tablet-session.md): 52% fewer
  interruptions of the tracking a minute over three clips, from 16% to 91% by clip, and no wrong
  pose from a second try that was kept; on a frame that tries twice, the two steps took 23 to 30 ms
  more than one. It was one target, one tablet and recorded video; the gain is large on the two
  clips on which the idea was first seen, and small on the third; a faster device was not measured.
  `examples/bench-nft.html` keeps it off without `?secondTry=last-pose`, and
  `scripts/replay-clips.mjs` unless the export it replays recorded it on, so that their results
  stay comparable with the older ones.

## [0.9.3] - 2026-12-21

A patch with no package change: the records of the two milestones that closed on their Stage 1s
since 0.9.2, M14 and M15, and two benchmark photographs. It is
[#309](https://github.com/webarkit/webarkit/issues/309), an item of no milestone: M14
and M15 closed before it, so this release closes none. Nothing under `packages/` or `crates/`
changed since 0.9.2, so every package and crate moves to 0.9.3 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep alone, as 0.9.2, 0.9.1, 0.6.1 and 0.5.1
did.

The "M14 — a step verdict beyond the residual" milestone
([milestone 16](https://github.com/webarkit/webarkit/milestone/16)) closed on two Stage 1s. The
first, [#300](https://github.com/webarkit/webarkit/issues/300)
([#302](https://github.com/webarkit/webarkit/pull/302)), placed six step-verdict signals beyond the
residual on #90's sweep rendered at the clips' apparent scales (#294), 30,140 steps, with its
registration committed before any counted run
([the record](docs/benchmarks/2026-12-18-300-m14-stage1-signals.md)). None separates right fits
from wrong ones at every scale from 0.10 to 0.45, so #92's reopening condition is not met. The
plausibility of a step's implied motion, #92's second direction, is now measured: beside the
residual it changes almost nothing. The patches' appearance over all the attempted patches, with a
threshold that falls with the scale, came closest, so by the maintainer's ruling of 2026-12-18 it
had one more test, on frames it had not been read on. That second Stage 1,
[#303](https://github.com/webarkit/webarkit/issues/303)
([#304](https://github.com/webarkit/webarkit/pull/304)), fixed its point beforehand and read it on
new frames of two images, pinball and the Alterra ticket, 60,280 steps
([the record](docs/benchmarks/2026-12-18-303-m14-stage1b-aall.md)). **The rule fails:** on pinball
it keeps 13 large wrong fits at 0.15 and above, and on Alterra it refuses 4,440 right fits of 7,583.
A threshold set on one image did not hold on the other. By the maintainer's ruling of 2026-12-19,
M14 closed on its two Stage 1s, `maxFitRms` stays at 0.6 px, and #92 left the milestone, open, with
its reopening condition restated.

The "M15 — the tracker beyond pinball" milestone
([milestone 18](https://github.com/webarkit/webarkit/milestone/18)) closed on
[#306](https://github.com/webarkit/webarkit/issues/306)'s Stage 1
([#308](https://github.com/webarkit/webarkit/pull/308)). It compared five ways to choose the
pyramid levels of a target's tracking patches, from an apparent scale of 0.10 to 1.00, on synthetic
frames of four images, one of them held out, 383,600 steps, with its registration committed before
the held-out image was read
([the record](docs/benchmarks/2026-12-20-306-m15-stage1-levels.md)). **No arm passes.** Cutting
every patch from coarse levels makes the step up to 20 times slower when the target is close. S, a
band of patches chosen by the apparent scale, passed on the three development images and failed on
the held-out one: 28 large wrong fits at 0.10 and 0.15, where 12 were allowed, which the 0.6 px
limit keeps. By the maintainer's ruling of 2026-12-20 nothing is adopted and there is no Stage 2.
The record also gives where today's target starts tracking: from the true pose, every step is right
from 0.15 on pinball, 0.235 on the flower bed, 0.305 on the frozen lake and 0.33 on the Alterra
ticket. M15 also left two photographs in `examples/images/`
([#305](https://github.com/webarkit/webarkit/issues/305), #307), a frozen lake and a flower bed,
both © Walter Perdan under CC BY 4.0 and not under the repository's LGPL. The flower bed was held
out until #306's registration, and is a development image since.

The outcomes are recorded as measurements under "To revisit" in
[ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), in three new entries, M14's
two of 2026-12-18 and M15's of 2026-12-20, none of which changes a decision of the ADR. `.wnft`
format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### What this release did not deliver

- **No default changed, and no package changed behaviour.** `maxFitRms` stays 0.6 px, and
  `compile-target`'s patch defaults and `examples/targets/pinball.wnft` are unchanged.
- **The residual limit's question stays open** in
  [#92](https://github.com/webarkit/webarkit/issues/92), with its reopening condition restated on
  2026-12-19 ([its comment](https://github.com/webarkit/webarkit/issues/92#issuecomment-7869792783)):
  a step verdict that says before its run where its threshold comes from, read on at least two
  images, one of them not used to set it. M15's wrong fits were added to it as evidence, not as a
  reopening ([its comment](https://github.com/webarkit/webarkit/issues/92#issuecomment-7896992108)).
- **The selection of patches per grid cell,
  [#89](https://github.com/webarkit/webarkit/issues/89), is not measured.** It is another lever on
  the same function, and M15 left it to be measured alone, against today's defaults.
- **F, V and TEBLID stay deferred,** each under its condition: F's and V's in the `[0.9.2]` entry,
  TEBLID's of 2026-11-14 in the `[0.9.1]` entry. None is met.
- **No reference yet judges wrong fits of 6–9 px on real footage.**
  [#291](https://github.com/webarkit/webarkit/issues/291) stays open, waiting on
  `artoolkit-nft-bench`.
- **The bench page's `?poseFilter=one-euro` in the detection-only mode
  ([#261](https://github.com/webarkit/webarkit/issues/261)) is still not fixed.**

## [0.9.2] - 2026-12-12

A patch with no package change: the records of the two milestones that closed on their Stage 1
since 0.9.1, M12 and M13, and four Tab 9 clips in the bench. It is
[#297](https://github.com/webarkit/webarkit/issues/297), an item of no milestone: M12
and M13 closed before it, so this release closes none. Nothing under `packages/` or `crates/`
changed since 0.9.1, so every package and crate moves to 0.9.2 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep alone, as 0.9.1, 0.6.1 and 0.5.1 did.

The "M12 — fast footage, and the velocity at a lock's start" milestone
([milestone 14](https://github.com/webarkit/webarkit/milestone/14)) closed on
[#280](https://github.com/webarkit/webarkit/issues/280)'s Stage 1
([#287](https://github.com/webarkit/webarkit/pull/287)): the velocity at a lock's start, V and three
forms of F, on seeded replays of the new fast clip and the existing ones and on M9's recorded device
states, with its registration committed before any counted run
([the probe's record](docs/benchmarks/2026-11-28-280-m12-stage1-probe.md)). By the maintainer's
ruling of 2026-11-28, **neither V nor any form of F goes on to a registration.** F is void on every
fast-clip cell: every lock its discordant events kept was lost within 1 to 11 steps, so none could
last 50. It is deferred until a corpus where a lock decided at its first held step after a fast
move can last 50 steps, with the fast clip's acquisition measured on the Tab 9 if its scaled
form is pursued
([#280's comment](https://github.com/webarkit/webarkit/issues/280#issuecomment-7263792463)). V
moved the fast clip's every-frame cell, 28 paired wins against 0, on one moment of the clip; on the
modelled device schedule it lost, 0 against 8, and its carries held one wrong lock, which excludes
it by the registered conditions. V stays deferred under its condition of 2026-11-14. M12 also left
the corpus a segmented corner reference for the wall and table clips
([#277](https://github.com/webarkit/webarkit/issues/277), #284), its Stage 1 tooling
([#278](https://github.com/webarkit/webarkit/issues/278), #285) and the Tab 9's fast clip with its
segmented reference ([#279](https://github.com/webarkit/webarkit/issues/279), #286); and #283
hardened M10's Stage 1 analysis ([#262](https://github.com/webarkit/webarkit/issues/262)).

The "M13 — the residual limit on real held steps, and a reference that can judge it" milestone
([milestone 15](https://github.com/webarkit/webarkit/milestone/15)) closed on
[#290](https://github.com/webarkit/webarkit/issues/290)'s Stage 1
([#293](https://github.com/webarkit/webarkit/pull/293)) and on #90's sweep rendered at the clips'
scales ([#294](https://github.com/webarkit/webarkit/issues/294),
[#295](https://github.com/webarkit/webarkit/pull/295)). The Stage 1 placed the tracker's residual
limit (`maxFitRms`, 0.6 px), two inlier-scaled forms and a form scaled by the apparent scale on six
clips and on #90's synthetic sweep, with its registration committed before any counted run
([the probe's record](docs/benchmarks/2026-12-10-290-m13-stage1-probe.md)). On the bench clips three
values kept more of the fast clip's locks, each acting as a limit looser than 0.6; on the source
videos every deciding cell was void or inconclusive; and the sweep could judge them only at the
scale it had been rendered at, 0.45. So the sweep was rendered at eleven scales from 0.10 to 0.45,
on both targets, 30,140 steps, reproduced byte for byte on a second machine
([the record](docs/benchmarks/2026-12-11-294-m13-sweep-scales.md)). **No form of the residual
limit alone separates right fits from wrong ones across those scales**, and by the maintainer's
ruling of 2026-12-11 ([#296](https://github.com/webarkit/webarkit/pull/296)) **none goes on to a
registration.** The shipped 0.6 px stays: on the sweep it refuses right fits at 0.10–0.305 and, on
the shipped target, keeps fits 11.11 target px or more off at 0.10–0.38, and no residual-only value
does better on both sides. M13 also left the corpus the Tab 9's three clips of 2026-12-09, distance,
edge and fast-locked, with their segmented references
([#289](https://github.com/webarkit/webarkit/issues/289), #292).

Both outcomes are recorded as measurements under "To revisit" in
[ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), in three new entries, M12's
of 2026-11-28, M13's Stage 1 of 2026-12-10 and the sweep's of 2026-12-11, none of which changes a
decision of the ADR. The release also carries #288's answer to
[#271](https://github.com/webarkit/webarkit/issues/271): the desktop's decoded frames are
byte-identical to `nitro-walt`'s on all four clips, so the per-machine difference is not in
decoding; of the 19 R-replay outputs, 18 are equal and `seq.stdout` differs, a cause the record
does not locate. `.wnft` format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### Added

- The bench page offers `pinball-fast.mp4`, the Tab 9's fast hand-held clip of 2026-11-26 at
  1280×720, after the tilt clips in its clip dropdown, and `?clip=` takes it; the pose demo's
  source list offers it too. `scripts/replay-clips.mjs` reads it through `--clips fast`, a
  form of its own like `--clips tilt`; its device schedules borrow the wall clip's
  acquisition, not measured; the default runs and `--external` read the clips they did.
  `check:page` runs it through `?clip=` to an export
  ([#279](https://github.com/webarkit/webarkit/issues/279)).
- The bench page offers the Tab 9's three clips of 2026-12-09 at 1280×720, after
  `pinball-fast.mp4`: `pinball-distance.mp4`, `pinball-edge.mp4` and `pinball-fast-locked.mp4`,
  and `?clip=` takes them; the pose demo's source list offers them too.
  `scripts/replay-clips.mjs` reads each through a form of its own, `--clips distance`, `--clips
edge` and `--clips fast-locked`; their device schedules borrow the wall clip's acquisition, not
  measured; the default runs and `--external` read the clips they did. `check:page` runs each
  through `?clip=` to an export ([#289](https://github.com/webarkit/webarkit/issues/289)).

### What this release did not deliver

- **No default changed, and no package changed behaviour.** `maxFitRms` stays 0.6 px, the backend
  stays ORB-only, and the tracker's first tracking step is unchanged.
- **F, V and TEBLID stay deferred,** each under its condition: F's and V's above, TEBLID's of
  2026-11-14 in the `[0.9.1]` entry. None is met.
- **The residual limit's question stays open** in
  [#92](https://github.com/webarkit/webarkit/issues/92), with its reopening condition restated on
  2026-12-11 ([its comment](https://github.com/webarkit/webarkit/issues/92#issuecomment-7636727963)):
  a step-verdict signal other than the residual alone, which first separates right fits from wrong
  ones on #294's sweep at every scale. The plausibility of a step's implied motion, #92's second
  direction, has not been measured.
- **No reference yet judges wrong fits of 6–9 px on real footage.**
  [#291](https://github.com/webarkit/webarkit/issues/291) stays open
  ([its comment](https://github.com/webarkit/webarkit/issues/291#issuecomment-7636731566)), waiting
  on `artoolkit-nft-bench`'s calibration and annotations.
- **The new clips' device acquisition is not measured.** Their device schedules borrow the wall
  clip's.
- **The bench page's `?poseFilter=one-euro` in the detection-only mode
  ([#261](https://github.com/webarkit/webarkit/issues/261)) is still not fixed.** The `[0.9.1]`
  entry records why the `[0.9.0]` sentence about it does not describe the shipped behaviour.

## [0.9.1] - 2026-11-15

A documentation-only patch: the records of two milestones that closed on their Stage 1 without a
release of their own, and two documentation fixes. It is
[#276](https://github.com/webarkit/webarkit/issues/276), an item of the "M12 — fast footage, and
the velocity at a lock's start" milestone
([milestone 14](https://github.com/webarkit/webarkit/milestone/14)), which stays open: this release
closes no milestone. No package changed behaviour since 0.9.0. The one change under `packages/` is
[#274](https://github.com/webarkit/webarkit/pull/274)'s, documentation in
`@webarkit/cv-backend-jsfeatnext` and one source comment, which reaches the package's built files
and changes no code. So every package and crate moves to 0.9.1 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep alone, as 0.5.1 ("Documentation only")
and 0.6.1 ("no package changed") did, both patches.

The "M10 — what TEBLID changes at acquisition" milestone
([milestone 12](https://github.com/webarkit/webarkit/milestone/12)) closed on
[#262](https://github.com/webarkit/webarkit/issues/262)'s Stage 1
([#270](https://github.com/webarkit/webarkit/pull/270)): TEBLID-256 against ORB on seeded desktop
replays of the table and wall clips, with its stop conditions committed before any run
([the probe's record](docs/benchmarks/2026-11-13-262-stage1-probe.md)). By the maintainer's ruling
of 2026-11-14, **TEBLID is deferred, not discarded.** At the same ratio it does not move the lock
rate. Its gain at a looser ratio (0.85) is bought with more wrong acceptances on mirrored frames,
and on the device schedules it is small on table and absent on wall. The locks it adds drop at
their first tracking step. Its condition to reopen, read on M11's metric since 2026-11-14
([#262's comment](https://github.com/webarkit/webarkit/issues/262#issuecomment-6875751763)): after a
change that raises the lock rate, or lowers the re-lock latency, on the seeded replays of table and
wall, without confirming wrong detections on synthetic frames, #270's scripts are re-run; if
TEBLID's lock rate then leaves ORB's range at the same ratio, on the device schedules, #264–#268
are reopened, and otherwise TEBLID is dropped for this tracker in a second dated entry. #264–#269
are closed as not planned. **GMS is dropped:** it removes accepted detections, and where the ratio
test refuses a frame it accepts none with ORB, this backend's descriptor, and one frame of 2,136
with TEBLID. The probe also found that the R-replay reference is per machine.

The "M11 — the first step after a detection" milestone
([milestone 13](https://github.com/webarkit/webarkit/milestone/13)) closed on
[#272](https://github.com/webarkit/webarkit/issues/272)'s Stage 1
([#273](https://github.com/webarkit/webarkit/pull/273)), which tried six first-step levers (V, R1,
R2, R3, S and T) as script prototypes, on seeded desktop replays of the table and wall clips and on
synthetic frames, with its stop conditions committed before any counted run
([the probe's record](docs/benchmarks/2026-11-14-272-m11-stage1-probe.md)). By the maintainer's
ruling of 2026-11-14 the step stops on its condition 2, as written. **No first-step lever changed
the count of lasting locks** on these clips: for every lever but the retry (T), every lock a first
step adds is lost again at a held step. **The velocity lever (V) is deferred, not discarded:** on
synthetic frames it removes the zero-velocity fault. Its conditions to reopen
([#272's comment](https://github.com/webarkit/webarkit/issues/272#issuecomment-6879221814)): a
corpus with fast motion and ground truth ([#109](https://github.com/webarkit/webarkit/issues/109)),
or a held-step change that makes added locks last; then #273's scripts are re-run for V, with
"wrong" defined on the confirmed step's output.

Both outcomes are recorded as measurements under "To revisit" in
[ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), in two new entries dated
2026-11-14, M10's and M11's, neither of which changes a decision of the ADR. The release also
carries [#275](https://github.com/webarkit/webarkit/pull/275)
([#271](https://github.com/webarkit/webarkit/issues/271)): the R-replay and R-truth references
are per machine, and the references script refuses a Node other than `.nvmrc`'s; and #274
([#263](https://github.com/webarkit/webarkit/issues/263)): three stale statements in
`@webarkit/cv-backend-jsfeatnext`'s documentation, about the spec pin and GMS, corrected.
`.wnft` format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### What this release did not deliver

- **No default changed, and no package changed behaviour.** The backend stays ORB-only, with no
  `filterMatches`, and the tracker's first tracking step is unchanged.
- **TEBLID and V are deferred, not discarded,** each with its condition to reopen above. Neither is
  wired: TEBLID's issues, #264–#269, are closed as not planned, and V is a script prototype,
  committed with #273 under `docs/benchmarks/`.
- **GMS is dropped,** by #270's probe. `@webarkit/cv-backend-jsfeatnext` still omits
  `filterMatches`, and #274 documents why.
- **The desktop's frame hashes:** #271 stays open for them. #275 ran on `nitro-walt`, and the
  desktop's decoded frames' hashes, to be written beside #270's
  `2026-11-13-262-frame-hashes-nitro-walt.txt`, need the desktop
  ([#271's comment](https://github.com/webarkit/webarkit/issues/271#issuecomment-6892044767)).
- **M12 stays open**: this release is its item #276. Its segmented corner reference
  ([#277](https://github.com/webarkit/webarkit/issues/277)), its Stage 1 tooling
  ([#278](https://github.com/webarkit/webarkit/issues/278)), the fast footage
  ([#279](https://github.com/webarkit/webarkit/issues/279)) and its Stage 1
  ([#280](https://github.com/webarkit/webarkit/issues/280)) are open.
- **The bench page's `?poseFilter=one-euro` in the detection-only mode
  ([#261](https://github.com/webarkit/webarkit/issues/261)) is not fixed in this release.** The
  `[0.9.0]` entry's sentence "The bench page takes `?poseFilter=one-euro`, which runs `NftTracker`
  with its pose filter on at the package's defaults in the tracking and detection-only modes" does
  not describe the shipped behaviour: a detection-only tracker returns every result as
  `"DETECT"`, on which the filter resets and passes the pose through, so a detection-only run with
  `?poseFilter=one-euro` is unfiltered while its export records the filter as on. No committed
  export carries the wrong label: the one recorded with the filter on is a tracking run.

## [0.9.0] - 2026-11-13

The "M9 — the pose campaign on the device" milestone
([milestone 11](https://github.com/webarkit/webarkit/milestone/11)), which ran the first device
campaign on the pose metric, `METRICS_VERSION` 2's `poseJitterPx`, on the Tab_9_WiFi: IPPE against
the closed form and the guard, below 10° and across the cross clip's crossing, and the One Euro
filter on against off, at rest, on the static clip. It was registered through
[`docs/benchmarks/step-protocol.md`](docs/benchmarks/step-protocol.md), and it ran a desktop Stage
1, a registration and two addenda, a pre-flight with a freeze, a committed session driver and 32
counted runs. It closes on [#243](https://github.com/webarkit/webarkit/issues/243), by its
registered plan run to its closing criterion: P1 to P7 were all held by the registered rules, and
the wall clip's reading is descriptive only
([the closing addendum](docs/benchmarks/2026-11-12-243-closing.md)). **No default changed:** the
closed form, the guard (`poseGuard`) and the filter (`poseFilter`) are not adopted, and
`poseGuard` and `poseFilter` stay off. M9's outcomes are recorded as measurements, here and under
"To revisit" in [ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md). Its steps
are jsfeatNext 1.2.0 ([#245](https://github.com/webarkit/webarkit/pull/245)), #239's probe
([#246](https://github.com/webarkit/webarkit/pull/246)), the campaign's instrument
([#247](https://github.com/webarkit/webarkit/pull/247)), the bench page's pose filter
([#248](https://github.com/webarkit/webarkit/pull/248)), the desktop Stage 1
([#249](https://github.com/webarkit/webarkit/pull/249)), the registration
([#250](https://github.com/webarkit/webarkit/pull/250)), the analysis script and the run check,
with the first registration addendum ([#251](https://github.com/webarkit/webarkit/pull/251)), the
pre-flight and the freeze ([#253](https://github.com/webarkit/webarkit/pull/253)), the session
driver, with the second registration addendum
([#254](https://github.com/webarkit/webarkit/pull/254)), session A
([#255](https://github.com/webarkit/webarkit/pull/255)), session B
([#256](https://github.com/webarkit/webarkit/pull/256)) and the closing addendum
([#257](https://github.com/webarkit/webarkit/pull/257)). A package changes, so the version is a
minor: `@webarkit/cv-backend-jsfeatnext`'s manifest raises its dependency floor to
`@webarkit/jsfeat-next` `^1.2.0`, which changes what the package installs, as 0.8.0's entry counted
its own jsfeat-next raise among the package changes; 0.6.1, in which no package changed, was a
patch. Every other package and crate moves to 0.9.0 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep. `.wnft` format: still **0.3**, in
both codecs, so this tag freezes no new corpus.

### Added

- The bench page offers the three tilt clips, `pinball-tilt-cross.mp4`, `pinball-tilt-mid.mp4`
  and `pinball-tilt-sweep.mp4`, after the other three in its clip dropdown, and `?clip=` takes
  them; the default stays `pinball-bench.mp4`. `check:page` runs one of them through `?clip=` to
  an export ([#243](https://github.com/webarkit/webarkit/issues/243)).
- The bench page takes `?poseFilter=one-euro`, which runs `NftTracker` with its pose filter on
  at the package's defaults in the tracking and detection-only modes, and records the option
  it built the tracker with in the export's `tracker.options.poseFilter`: the filter with every
  parameter written out from the bundle's `DEFAULT_POSE_FILTER_*`, or `{ mode: "off" }`. Start
  refuses any other value, and the filter in the stateless mode; `replay-clips.mjs --transfer`
  refuses an export recorded with the filter on, which it would replay unfiltered
  ([#243](https://github.com/webarkit/webarkit/issues/243)).
- `scripts/compare-bench.mjs` prints the pose part beside the corners' rows: each run's
  whole-window `posePosedFrames`, `poseJitterPx` and `poseSpreadPx`, then `compareExports`' pose
  part on the common media times, with `poseCornerDistancePx` labelled descriptive, or one row
  saying why there is none (a version 1 export, or no common posed media time). Nothing it prints
  is computed anew: no definition changes, and `METRICS_VERSION` stays 2
  ([#243](https://github.com/webarkit/webarkit/issues/243)).
- `npm run build` warns on stderr, before it builds or writes anything, when the existing
  `examples/dist/provenance.json` is clean at a commit other than the one being built: an attested
  build is being replaced. The warning names the old commit and the one being built (unknown where
  git is not usable) and whether the tree being built is dirty, and points to
  `npm run check:provenance`. It is a warning, not a refusal: the exit code
  and the files written do not change, and every other case stays silent
  ([#135](https://github.com/webarkit/webarkit/issues/135)).

### Changed

- `@webarkit/cv-backend-jsfeatnext` requires `@webarkit/jsfeat-next` `^1.2.0` (was `^1.1.0`),
  so the bench page's bundle carries 1.2.0. The backend's per-frame output is unchanged on the
  seeded replays, the tilt clips and the ground truth's sequences. It stays ORB-only: 1.2.0's
  TEBLID and FREAK descriptors are not exposed, and `capabilities` is unchanged. The bundle grows
  by about 56 kB (294,648 to 350,665 bytes in the build compared), since the backend imports
  jsfeatNext's namespace, which holds every module
  ([#244](https://github.com/webarkit/webarkit/issues/244)).

### What M9 did not deliver

- **Not measured, by the registration and
  [the closing addendum](docs/benchmarks/2026-11-12-243-closing.md):**
    - Accuracy, at any tilt, for any arm. Every criterion is in jitter, and `poseJitterPx` reads
      jitter, not accuracy, and cannot see a constant offset. Which pose is nearer the truth, at
      any tilt, needs [#92](https://github.com/webarkit/webarkit/issues/92) or
      [#109](https://github.com/webarkit/webarkit/issues/109).
    - The filter's lag. A held P7 says the filtered pose moves less, and nothing of the delay the
      filter adds.
    - A calibrated `K`. Every figure uses an assumed `K`, `intrinsics(w, h)`, so the selection
      below 10° and the guard's switch on the cross clip hold for that `K` only, and no result says
      where IPPE or the closed form is better for a real camera.
    - Generality over seeds on the device: every counted run is `?seed=1`. Generality over seeds
      rests on the desktop Stage 1's replays, seeds 1 to 8.
    - More than one block per clip, in one session: "a held result covers one block in one session.
      It cannot say whether the direction holds in another state of the device".
    - The mid and sweep tilt clips: optional and descriptive only by D4 in
      [the maintainer's comment of 2026-11-10 on #243](https://github.com/webarkit/webarkit/issues/243#issuecomment-6769206883),
      not registered, and not run.
- **Not adopted, by the maintainer's ruling of 2026-11-13:** the closed form, the guard and the
  filter. No default changes in this release, and adoption is decided with #109, in a later ADR.
- **Left outside M9:**
    - #109, real-footage ground truth and calibration, and #92, the residual limit: by D5 and D7,
      and the milestone's description, between this milestone and the next.
    - [#239](https://github.com/webarkit/webarkit/issues/239)'s open half: constructed inputs to
      `estimateHomography`, and other backends. Its probe
      ([#246](https://github.com/webarkit/webarkit/pull/246)) found no non-finite or overflowing `H`
      on the corpus, so M9 added no check, and
      [#239 stays open outside M9](https://github.com/webarkit/webarkit/issues/239#issuecomment-6727729651).
      It becomes pressing when a second backend implements `estimateHomography`.
    - [#116](https://github.com/webarkit/webarkit/issues/116), https for Wi-Fi;
      [#143](https://github.com/webarkit/webarkit/issues/143), the LOST rename;
      [#238](https://github.com/webarkit/webarkit/issues/238), the stateless grid per frame, C0's
      `--only` and no page check of the stateless mode; and
      [#80](https://github.com/webarkit/webarkit/issues/80), each package's version at runtime and
      in the bench exports: out of scope by D7.
- **From the campaign's tooling, in
  [#258](https://github.com/webarkit/webarkit/issues/258), with no milestone:** the session
  driver's follow-ups from M9's rounds (`pronto` after a pause, `stato` and `inizia` in a session's
  own folder, the `node` that runs the at-once checks, and the Tab 9 hard-coded in the link
  monitor and the run check), and the 20 MB rule in `docs/benchmarks/README.md`, whose premise no
  longer holds. [#252](https://github.com/webarkit/webarkit/issues/252), the driver, was done by
  [#254](https://github.com/webarkit/webarkit/pull/254).
- **Opened during the window and not in it:** #258, above. #238 and #239, opened on 2026-11-07,
  are above too. No other issue opened after 2026-11-07T00:00Z is without a milestone.

## [0.8.0] - 2026-11-07

The "M8 — a metric that reads the pose" milestone
([milestone 10](https://github.com/webarkit/webarkit/milestone/10)), which built a metric that
reads the pose, the target's corners through `K · [R | t]`, registered as `METRICS_VERSION` 2
through [`docs/benchmarks/step-protocol.md`](docs/benchmarks/step-protocol.md), with IPPE's guard
near fronto-parallel as an off-by-default option, and made the instrument ready for a campaign:
jsfeatNext 1.1.0, and RANSAC seeded through the contract and per frame. It closes on
[#94](https://github.com/webarkit/webarkit/issues/94),
[#188](https://github.com/webarkit/webarkit/issues/188),
[#133](https://github.com/webarkit/webarkit/issues/133) and
[#228](https://github.com/webarkit/webarkit/issues/228), #228 by the first of the milestone's two
ways: its Stage 1 showed that the metric responds to IPPE and to the filter on seeded replays and
stated what the corpus can express, and it was then registered and implemented. Its steps are
jsfeatNext 1.1.0 ([#223](https://github.com/webarkit/webarkit/pull/223)), the refused pose
([#225](https://github.com/webarkit/webarkit/pull/225)), the injected generator
([#226](https://github.com/webarkit/webarkit/pull/226)), per-frame seeding
([#227](https://github.com/webarkit/webarkit/pull/227)), the test timeout
([#229](https://github.com/webarkit/webarkit/pull/229)), the preflight's two manifests
([#230](https://github.com/webarkit/webarkit/pull/230)), the Stage 1 probe
([#231](https://github.com/webarkit/webarkit/pull/231)), the tilt clips
([#232](https://github.com/webarkit/webarkit/pull/232)), the Stage 1 repeated on them
([#233](https://github.com/webarkit/webarkit/pull/233)), the joint registration
([#234](https://github.com/webarkit/webarkit/pull/234)), the guard
([#235](https://github.com/webarkit/webarkit/pull/235), its doc comments in
[#236](https://github.com/webarkit/webarkit/pull/236)), the metric
([#237](https://github.com/webarkit/webarkit/pull/237)) and two of M7's follow-ups
([#240](https://github.com/webarkit/webarkit/pull/240)). The packages change, so the version is a
minor: `@webarkit/nft-tracker` gains `rngFor`, `detectTarget`'s `rng` and the `poseGuard` option
with its exports, `@webarkit/cv-backend-jsfeatnext` requires `@webarkit/jsfeat-next` `^1.1.0` and
zeroes `R` and `t` on a refused pose, and the bench exports move to `METRICS_VERSION` 2. Every other
package and crate moves to 0.8.0 by [ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep.
`.wnft` format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### Added

- `@webarkit/nft-tracker` can seed RANSAC through the contract's `RansacOptions.rng`:
  `detectTarget` takes an optional `rng` as its fifth argument, and `NftTracker` an optional
  `rngFor`, a factory it calls with the frame's `timestampMs` for each detection it runs itself.
  Without them nothing changes: the options `estimateHomography` receives are exactly as before.
  An `rngFor` that is not a function throws a `RangeError` at construction, and one that
  returns something other than a function or `undefined` throws a `RangeError` from `process`
  ([#188](https://github.com/webarkit/webarkit/issues/188)).
- `scripts/replay-clips.mjs` takes `--seed-policy run|frame` with `--seed`, and every export
  records it as `seedPolicy`, beside `seed` (both null without a seed). `frame` builds a fresh
  generator for each detection from the seed and the detected frame's media time
  (`examples/js/frame-rng.mjs`), so the same frame draws the same RANSAC samples in any run; `run`
  is one generator for the whole run, #188's. A seeded replay refuses a backend that does not
  declare `deterministicRansac` and any read of the global `Math.random`, exit 1
  ([#151](https://github.com/webarkit/webarkit/issues/151)).
- `examples/bench-nft.html` takes `?seed=<n>`, which seeds every detection's RANSAC per frame,
  from the seed and the frame's media time, on the synchronous path, the worker path (whose
  `detect` message gains `seed` and `mediaTimeSeconds`) and the stateless mode. The export
  records `seed` and `seedPolicy` (`frame`), both null without a seed, which draws as before.
  Start refuses a seeded run on a backend that does not declare `deterministicRansac`, and a
  `?seed=` it cannot read; `check:page` gains a check of seeded runs
  ([#151](https://github.com/webarkit/webarkit/issues/151)).
- `@webarkit/nft-tracker` has a `poseGuard` option, off by default: `pose` is the closed form
  on a frame whose tilt reads below `thresholdDeg`, and the selection at it and above it, with
  `poseSelection` untouched. The threshold is a parameter, 10° when omitted, derived under a
  matched `K`: it moves under a focal-length mismatch, no claim is made that 10° suits a real
  camera, and adoption waits for [#109](https://github.com/webarkit/webarkit/issues/109)
  ([#133](https://github.com/webarkit/webarkit/issues/133)).
- `scripts/replay-clips.mjs` takes `--clips tilt`, a form of its own over the three
  `pinball-tilt-*` clips: every frame, 15 and 25 ms, 6 loops with 1 to 4 counted. Its device
  schedules' acquisition is borrowed from the static clip, not measured, and each export's
  `schedule` says so. The default runs and `--external` read the clips they did
  ([#228](https://github.com/webarkit/webarkit/issues/228)).

### Changed

- The bench page's and the replay's exports are `metricsVersion` 2. Each frame gains `H`, at full
  precision, and `poseCorners`, the target's corners through the result's pose under an assumed
  `K`, and the summary gains `posePosedFrames`, `poseJitterWindows`, `poseJitterPx` and
  `poseSpreadPx`: the same formulas as `jitterPx` and `spreadPx`, a stability metric of the pose.
  It reads jitter, not accuracy, and cannot see a constant offset, so a lower figure is not a
  nearer pose. No version 1 key changes meaning. An export grows by about 40%.
  `compareExports` and `--sequence` read versions 1 and 2, so committed exports stay readable, and
  `compareExports` adds a pose part with `poseCornerDistancePx` on two version 2 exports
  ([#228](https://github.com/webarkit/webarkit/issues/228)).

- `scripts/replay-clips.mjs`'s `--seed` seeds RANSAC through the contract's `rng`, never the
  global `Math.random`, and per frame by default (`--seed-policy frame`): two seeded replays now
  detect a frame alike whatever else each processed, and a seeded replay's detections differ
  from the same seed's before. `--seed-policy run` gives back the earlier draws: its
  step-independent outputs are byte for byte those of the global swap, `seedPolicy` aside
  ([#151](https://github.com/webarkit/webarkit/issues/151)).

- `@webarkit/cv-backend-jsfeatnext` requires `@webarkit/jsfeat-next` `^1.1.0` (was `^0.17.0`),
  so the bench page's bundle carries 1.1.0. The backend's per-frame output is unchanged on the
  seeded replays and on the ground truth's sequences
  ([#94](https://github.com/webarkit/webarkit/issues/94)).

### Fixed

- `@webarkit/cv-backend-jsfeatnext`'s `poseFromHomography` returns `good: false` for a `K` whose
  focal length is zero or not finite, as the contract's `Pose` says. Under jsfeat-next 0.17 it
  returned `good: true`, with a NaN pose (or, for an infinite focal length, a finite but
  meaningless one), and 1.1.0 would have thrown. A `K` whose principal point is not finite gives
  `good: false` too, from jsfeat-next 1.1.0's own check; under 0.17 it also returned `good: true`
  with a NaN pose ([#94](https://github.com/webarkit/webarkit/issues/94)).
- `@webarkit/cv-backend-jsfeatnext`'s `poseFromHomography` returns zero `R` and `t` whenever
  `good` is false, as it already did for a `K` it refuses itself. When jsfeat-next refused the
  pose (a degenerate or non-finite `H`, a principal point that is not finite),
  `poseFromHomography` returned the last good call's `R` and `t`, so the same refused input gave a
  different pose depending on what ran before it; a refused pose now depends only on its
  arguments, as the contract's purity says
  ([#224](https://github.com/webarkit/webarkit/issues/224)).

### What M8 did not deliver

- **Not in it, by the milestone's description:**
    - [#92](https://github.com/webarkit/webarkit/issues/92) and
      [#109](https://github.com/webarkit/webarkit/issues/109): ground truth on moving footage, and
      accuracy.
    - [#196](https://github.com/webarkit/webarkit/issues/196) and
      [#135](https://github.com/webarkit/webarkit/issues/135): they are decided in the next
      campaign's plan.
    - [#114](https://github.com/webarkit/webarkit/issues/114)'s per-round reading: it is the
      campaign's.
    - [#116](https://github.com/webarkit/webarkit/issues/116), https for Wi-Fi: optional for the
      campaign.
    - [#143](https://github.com/webarkit/webarkit/issues/143), the LOST rename: it waits for work
      that opens the state machine.
    - No device campaign. The campaign that measures IPPE and the filter with this metric is the
      next milestone's, M9.
- **What the metric and the guard do not settle, by
  [the rulings on #228 of 2026-11-06](https://github.com/webarkit/webarkit/issues/228#issuecomment-6686291128)
  and the registration's scope:**
    - The metric reads jitter, not accuracy. It cannot see a constant offset or lag, so it cannot
      decide between IPPE and the closed form where they differ by an offset, as they do above 10°.
    - `K` is assumed, `intrinsics(w, h)`, the same for every arm.
    - The filter's lag is not measured: it is declared not measurable by this metric.
    - The guard's threshold was derived under a matched `K`, and its crossover moves under a
      focal-length mismatch ([#233](https://github.com/webarkit/webarkit/pull/233)). No claim is
      made that 10° suits a real camera, and the guard's adoption waits for #109.
    - What M9 may conclude with the metric is stability only. A claim about which pose is more
      accurate, at any tilt, needs ground truth (#92) or a calibrated camera (#109), and is outside
      M9 unless its plan brings one of them in.
- **Moved or opened at release gate 4, with no milestone:**
    - [#238](https://github.com/webarkit/webarkit/issues/238): the stateless grid per frame, C0's
      `--only`, no page check of the stateless mode, and
      [the doc comment on `DetectionSetup.grid`](https://github.com/webarkit/webarkit/issues/238#issuecomment-6708761350),
      which says the tracker's pose selection reads it, though the tracker builds its own grid.
    - [#239](https://github.com/webarkit/webarkit/issues/239): `detectTarget` accepts a fit with a
      `+∞` signed determinant, and
      [a finite `H` whose determinant overflows is read as computed](https://github.com/webarkit/webarkit/issues/239#issuecomment-6708755768),
      which can be the wrong side. The comment in `targetSide` documents the behaviour as it is
      ([#240](https://github.com/webarkit/webarkit/pull/240)); whether a real backend produces such
      an `H` is not established, and the decision comes before M9's first counted run. #239 also
      records that a sentence of the #202 addendum holds for `NaN` only.
- **Carried into M9's plan:**
    - whether to measure on the Tab_9_WiFi that a media time does not always pin the page's pixels
      ([#227](https://github.com/webarkit/webarkit/pull/227)'s finding);
    - applying, to every arm comparison, the rule that a figure one frame can move is read with and
      without that frame ([#237](https://github.com/webarkit/webarkit/pull/237)'s addendum: the
      table clip's 203.645 px);
    - offering the tilt clips on the bench page, and what the two sweep scripts read
      ([#232](https://github.com/webarkit/webarkit/pull/232));
    - whether `compare-bench.mjs` prints the pose part (#237);
    - #239, decided before the first counted run.
- **Opened during the window and not in it:** #238 and #239, above. No other issue opened after
  2026-11-02T00:00Z is without a milestone.

## [0.7.0] - 2026-11-01

The "M7 — what detection accepts" milestone
([milestone 9](https://github.com/webarkit/webarkit/milestone/9)), which decided which
homographies the tracker accepts from a detection. It took
[#202](https://github.com/webarkit/webarkit/issues/202) through
[`docs/benchmarks/step-protocol.md`](docs/benchmarks/step-protocol.md) to a rule registered before
its code, and closes on #202 by the first of the milestone's two ways: a rule registered,
implemented and accepted on its registered criteria. Its three steps are the seeded Stage 1 probe
([#218](https://github.com/webarkit/webarkit/pull/218)), the registration
([#219](https://github.com/webarkit/webarkit/pull/219)) and the rule
([#220](https://github.com/webarkit/webarkit/pull/220)). `@webarkit/nft-tracker` changes, so the
version is a minor: it gains a failure reason, an exported function with its type, and a required
field, and it refuses detections it used to accept. Every other package and crate moves to 0.7.0 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep. `.wnft` format: still **0.3**, in
both codecs, so this tag freezes no new corpus.

### Fixed

- **Detection refuses a homography that does not show the target facing the camera**
  ([#202](https://github.com/webarkit/webarkit/issues/202)). A detection whose `H` showed the
  target from behind, or mapped part of it to infinity, was accepted with 5 or more inliers and
  returned a pose with no corners (what [#200](https://github.com/webarkit/webarkit/issues/200)'s
  demo drew). `detectTarget` now classifies an accepted fit with the new exported `targetSide`, on
  the target's 5 × 5 level-0 grid: its `w` all of one sign and none zero, then the sign of
  `s · det H`. It refuses every fit that is not `"facing"` (reversed, mixed-w, or singular) as a
  failed detection with a new reason, `"not-facing"`, carrying the fit's own count, after G5's
  refusal; the tracker makes the frame LOST with no lock, and the detection worker runs the same
  code. `DetectionFailure` and `TrackFailure` gain the value, the index gains `targetSide` and its
  type `TargetSide`, and `DetectionSetup` gains a required field, `grid`, which `prepareDetection`
  fills (a setup built by hand needs it). The bench page's stateless mode applies the same function
  through its `deps` ([#191](https://github.com/webarkit/webarkit/issues/191)'s precedent), so a
  stateless export from before this change and one from after are not comparable on the hand-held
  clips.
  On the ground truth's leave-and-return sequence, frames 67 and 69 (5 and 8 inliers, both wrong)
  are now refused, and three pinned state strings change by them. The rule is GWM of the seeded
  probe ([#218](https://github.com/webarkit/webarkit/pull/218),
  [the record](docs/benchmarks/2026-11-01-202-stage1-probe.md)); its criteria were registered
  before the code ([#219](https://github.com/webarkit/webarkit/pull/219),
  [the registration](docs/benchmarks/2026-11-01-202-stage3-registration.md)), and
  [its addendum](docs/benchmarks/2026-11-01-202-stage3-addendum.md) records them run against this
  code: C0 to C4 held (no result field changes outside the refused frames, on every clip, seed and
  sequence; the refused frames are the probe's GWM refusals, frame for frame, 60 to 74 a run on
  the wall clip and 81 to 95 on the table clip; the sequences' frames 67 and 69 are refused and no
  other). Of the prediction on the device's scaled-step schedule, the half on fits whose `w` are
  of both signs, and every posed frame having corners, held on both hand-held clips and are void
  on the static clip; the half on reversed fits is void on every clip, since the control showed no
  reversed detection there. It does not reach detections that face the camera and are wrong (the
  sequence's frames 70 to 72, [#92](https://github.com/webarkit/webarkit/issues/92)), and its half
  on reversed fits has no must-fire set on the corpus: it rests on geometry and on a constructed
  unit case.

### What M7 did not deliver

- **Not in it, by the milestone's description:**
    - [#92](https://github.com/webarkit/webarkit/issues/92), the residual limit: it waits for a
      corpus with ground truth on moving sequences.
    - [#133](https://github.com/webarkit/webarkit/issues/133), IPPE's guard near
      fronto-parallel: it waits for the next campaign's plan.
    - [#143](https://github.com/webarkit/webarkit/issues/143), the LOST rename: it waits for work
      that opens the state machine. A refusal adds a failure reason, not a state, as G5 did.
    - [#109](https://github.com/webarkit/webarkit/issues/109), real-footage ground truth: it waits
      for webarkit/artoolkit-nft-bench's own real-footage milestone.
    - No device campaign. `METRICS_VERSION` stays at 1: the rule is a refusal, which changes which
      frames are posed, not a definition.
- **Left by the rule, from
  [#202's closing comment](https://github.com/webarkit/webarkit/issues/202#issuecomment-6562649361):**
    - Detections that face the camera and are wrong (the leave-and-return sequence's frames
      70 to 72) are not reached. That is #92.
    - GM's half, on reversed fits, has no must-fire set on the corpus. It rests on geometry and on
      a constructed unit case.
    - [#42](https://github.com/webarkit/webarkit/issues/42)'s promotion condition: the probe
      measured the spatial distribution of the inliers on the wrong frames, and whether the
      condition is met is decided on #42.
      [The ruling of 2026-11-01 on #202](https://github.com/webarkit/webarkit/issues/202#issuecomment-6559359479)
      records it as not triggered on the probe's hull figures, and not decided there. #42 has had
      no comment since 2026-10-02, so the condition is open.
- **Follow-ups that #202's closing comment lists, not applied**, because each would change a file
  after the measurements:
    - building the bench page's stateless grid once per run, instead of per frame;
    - a comment in `targetSide` on a non-finite determinant;
    - `--only` in `docs/benchmarks/2026-11-01-202-stage3-c0.mjs`: a selection that matches no
      clip-and-seed pair, and is not `sequences`, compares nothing and exits 0. The registered run
      used no `--only`.
- **One issue opened during the window is not in it:**
  [#217](https://github.com/webarkit/webarkit/issues/217), two manifests that no build writes
  passing the provenance preflight (a source outside the repository, a bundled input left out),
  and its CLI test assuming SHA-1.

## [0.6.1] - 2026-11-01

The "M6 — the instrument's guards, tested" milestone
([milestone 8](https://github.com/webarkit/webarkit/milestone/8)), which tested the evidence
guards that M7's probe of [#202](https://github.com/webarkit/webarkit/issues/202) will read
through, before it reads. It closes on [#205](https://github.com/webarkit/webarkit/issues/205),
[#136](https://github.com/webarkit/webarkit/issues/136) and
[#207](https://github.com/webarkit/webarkit/issues/207);
[#206](https://github.com/webarkit/webarkit/issues/206) and
[#209](https://github.com/webarkit/webarkit/issues/209) were fixed in it and closed. Instrument
and tests only: no package changed, so every package and crate moves to 0.6.1 by
[ADR-0002](docs/adr/0002-lockstep-versioning.md)'s lockstep alone. `.wnft` format: still **0.3**,
in both codecs, so this tag freezes no new corpus.

### Added

- **A provenance preflight, which CI runs after the build**
  ([#136](https://github.com/webarkit/webarkit/issues/136)): `npm run check:provenance`
  (`scripts/provenance-preflight.mjs`) exits 0 when `examples/dist/provenance.json` describes the
  checkout (its head is `HEAD`, the tree is clean over the paths the build's `clean` covers, and
  every file it hashes hashes the same on disk, the bundle's inputs (`bundledInputs`) among them,
  `served` listing what `SERVED` names), 1 when it does not, one line per finding and the remedy,
  and 2, naming the field, on a manifest it cannot read or whose fields have the wrong shape. It
  asks git three times per run, however many files the manifest lists. `npm test` no longer asks
  whether the manifest describes the tree, which failed after every edit until the next build: it
  asserts the manifest's agreement with itself and with the bundle beside it, with no git call.
- **`npm run check:replay`, the desktop replay's refusals against real decoding**
  ([#207](https://github.com/webarkit/webarkit/issues/207)): `scripts/replay-decoding-check.mjs`
  runs `scripts/replay-clips.mjs` on a `--sequence` export recorded at another resolution, and on
  an `--external` arm that falls short of its counted loops, and checks that each is refused with
  its line and exit 1, and that the passing case beside it is not. It needs ffmpeg and ffprobe on
  the `PATH`, exits 2 without them, and is not run in CI, which has no ffmpeg.

### Fixed

- **The bench page's Start can be pressed again after a provenance check that throws**
  ([#205](https://github.com/webarkit/webarkit/issues/205)). Such a start ended with Start
  disabled until the page was reloaded. It now ends as a failed start, with Start and the probe set
  as after a refusal. The check threw, for example, on a manifest that parses but whose `served`
  held a null entry, which is now refused by name (#209, below); a manifest that cannot be fetched
  or parsed never threw, and a session run already refused it.
- **`scripts/stall-check.mjs` answers input it cannot check with a verdict or a refusal, never a
  stack trace** ([#206](https://github.com/webarkit/webarkit/issues/206)). JSON that is not an
  object (`null`, a number, a string, a boolean, an array) exits 2 with one line naming the file:
  `null` threw, the others failed. An export whose `frames` is not a list, or holds a frame that is
  not an object, fails with one line naming it, exit 1, where it threw or read a string's characters
  as frames. Its output and exit code on every committed export are unchanged.
- **The bench page's Start refuses a manifest whose `served` is malformed, naming the field**
  ([#209](https://github.com/webarkit/webarkit/issues/209)). A null entry, a `served` that is not
  an object, or a key that `new URL` cannot resolve made Start's provenance check throw, so the page
  showed a `TypeError`'s message. Those, a missing `served`, a key that is not a
  repository-relative path, and an entry without a SHA-256 or a side `SERVED` uses now refuse a
  session run with a line that names the field, as a malformed `head`, `clean` or `dirtyPaths`
  already did.

### What M6 did not deliver

- **Two issues were moved out of milestone 8, with no milestone**, each with its reason in a
  comment of 2026-11-01:
    - [#196](https://github.com/webarkit/webarkit/issues/196), the loop-wrap rule's "at most
      0.5 s" against µs-rounded media times, and `bench-locks.mjs`'s untested epsilon: tolerating
      the rounding would change the definition of a counted rule rather than add a guard, and M7's
      probe of #202 does not read that edge. It is decided by the work that next changes the rule,
      or before the next device campaign's first counted run.
    - [#135](https://github.com/webarkit/webarkit/issues/135), the root build overwriting
      `examples/dist` silently: `npm run check:provenance` shows the overwrite when it is run, but
      the build still gives no warning. The remedy, a warning or a refusal with an override flag,
      changes every round's build workflow, and belongs in the next device campaign's plan.
- **Left inside closed issues, from their closing comments:**
    - [#136](https://github.com/webarkit/webarkit/issues/136): a mutant of the preflight's
      `dirtyPaths` reader that always returns nothing survives; it passes a tree whose only change
      is an untracked file. No test dirties a real repository, so only manual runs cover it.
    - [#207](https://github.com/webarkit/webarkit/issues/207): RE1's script branch is untested,
      because no input unbalances the accounting: the tracker asks for a detection only when it
      has no lock, so `ignored` stays 0.
    - [#207](https://github.com/webarkit/webarkit/issues/207): four of TPR1's nine sites compare
      the probe with its own `trackFrame` call, and only a data accessor that changes between
      reads reaches them; no real frame does.
- **One issue opened during the window is not in it:**
  [#212](https://github.com/webarkit/webarkit/issues/212), three tests that time out at Vitest's
  5 s default under the full suite on Windows, and pass alone.
- **No device session** was run, as the milestone's description planned.

## [0.6.0] - 2026-10-30

The "M5 — the post-campaign window" milestone
([milestone 6](https://github.com/webarkit/webarkit/milestone/6)), which restored what M4's
campaign froze. It closes on [#120](https://github.com/webarkit/webarkit/issues/120),
[#127](https://github.com/webarkit/webarkit/issues/127),
[#130](https://github.com/webarkit/webarkit/issues/130) and
[#137](https://github.com/webarkit/webarkit/issues/137). `.wnft` format: still **0.3**, in both
codecs, so this tag freezes no new corpus.

### Added

- **`RansacOptions.rng` and the `deterministicRansac` capability**
  ([#24](https://github.com/webarkit/webarkit/issues/24)), additive: an optional uniform source in
  [0, 1) for `estimateHomography`'s RANSAC sampling, honoured by `cv-backend-jsfeatnext`, which
  declares `deterministicRansac: true`; without it, behaviour is unchanged.
- **The stall check is a tested module, with its command**
  ([#117](https://github.com/webarkit/webarkit/issues/117)): `stallCheck` in
  `examples/js/bench-stall.mjs`, and `node scripts/stall-check.mjs <export.json>`. Its logic is
  moved in unchanged from the copy embedded in M3's record (SHA-256 `cccb475b…`), and reproduces
  that copy's result, field for field, on every committed export. The command reproduces that
  copy's output and exit code on every committed export, and differs only on input it cannot
  read, where the record's copy threw: with no path, a file it cannot read or one that is not
  JSON, it exits 2 with one line and no verdict, since 1 is a check that ran and failed. Each arm
  is tested passing and failing, and the verdict over every committed export with frames is
  pinned. The record's copy stays as the record of what ran.
- **The provenance manifest hashes the script that writes it and the root `package.json`**
  ([#127](https://github.com/webarkit/webarkit/issues/127)), additive: `examples/dist/provenance.json`
  gains `build`, the SHA-256 and git blob id of `scripts/build-provenance.mjs` and of the root
  `package.json` whose `build` runs it (`blob` null without git), so two exports'
  `provenance.manifest.build` show by themselves whether one producer wrote both manifests. It
  attests an accidental change only, and refuses nothing: neither file is served, so Start does
  not check them. The schema stays `webarkit-bench-provenance/1`.
- **One Euro filtering of the pose, the rotation in its tangent space, off by default**
  ([#106](https://github.com/webarkit/webarkit/issues/106)): `NftTrackerOptions` gains
  `poseFilter`, `{ mode: "off" }` by default (`DEFAULT_POSE_FILTER`), or
  `{ mode: "one-euro", rotation: { minCutOff, beta }, translation: { minCutOff, beta }, dCutOff }`,
  where an omitted parameter takes the registered derived value: rotation 1 Hz and `beta` 10,
  translation 1 Hz and `beta` 0.1, `dCutOff` 1 Hz, exported as `DEFAULT_POSE_FILTER_` constants.
  When on, `pose` is filtered and `poseSelection.pose` stays the unfiltered pose; nothing else
  changes. Cutoffs are in Hz and `timestampMs` is read as milliseconds. The filter resets, passing
  the frame's pose through, on a result that is not `"TRACK"`, on `pose.good === false` and on a
  timestamp that does not exceed the previous frame's; the next frame seeds it. Derived on #197's
  probe
  ([`2026-10-29-106-stage1-pose-filter-probe.md`](./docs/benchmarks/2026-10-29-106-stage1-pose-filter-probe.md))
  and registered before the implementation
  ([`2026-10-29-106-stage3-registration.md`](./docs/benchmarks/2026-10-29-106-stage3-registration.md),
  #198). The registered criteria, run on the implementation
  ([`2026-10-29-106-stage3-addendum.md`](./docs/benchmarks/2026-10-29-106-stage3-addendum.md)):
  C0 to C4 held, and the prediction P held in its three parts, none void (steadiness ratio
  0.1568 with the bias −0.0004 px, last-frame errors within `B(v)` at 2, 3 and 4 px/frame,
  settling in 1 frame); its fourth part, the rotation layer 0.4789 px above `wander`'s floor,
  confirms the probe's row and is not a prediction. No device claim, and no rotation lag bound:
  no committed sequence has a rigid path with rotation. With the filter on, a `timestampMs` that
  is not finite is a `RangeError` from `process`, before the frame is processed, and a key the
  option does not read, in it or in `rotation` or `translation`, is refused by name; a cutoff that
  overflows makes the filter follow its input on that frame; two increasing finite timestamps
  whose period underflows to 0 are not guarded, and give a `NaN` pose on that frame. Additive,
  pre-1.0 and private: `NftTrackerOptions` gains a key, and the index gains the
  `DEFAULT_POSE_FILTER*` constants and the `PoseFilterOptions` and `PoseFilterLayerOptions` types;
  the ground-truth module gains the rest and settle paths.
- **A demo page that draws the tracker's pose, with the pose filter on and off**
  ([#200](https://github.com/webarkit/webarkit/issues/200)):
  `examples/pinball-pose-jsfeatnext-backend.html` draws `result.pose` through `K · [R | t]` (the
  target's outline, a box standing on it and its axes) beside the corners under `H`, optionally
  with the unfiltered `poseSelection.pose`, on `targets/pinball.wnft`, the bundled clips or the
  webcam. It is the first place the `poseFilter` option shows; it measures and exports nothing.

### Fixed

- **`@webarkit/cv-backend-spec`'s `description` reads its em dash again**
  ([#171](https://github.com/webarkit/webarkit/pull/171)): the manifest shipped at 0.5.1 carried
  it double-encoded, as `â€”`.
- **`validate-target --decode-only` and `--help` load no backend**
  ([#75](https://github.com/webarkit/webarkit/issues/75)). The tool imported
  `@webarkit/cv-backend-jsfeatnext` statically, so both failed with `ERR_MODULE_NOT_FOUND`
  where the backend was not built, against what `--help` and the READMEs promise. The backend is
  now imported only by the full mode, which, when it cannot load it, exits 2 with a message naming
  the backend and `--decode-only`, instead of failing at startup. A test runs the tool with the
  backend made unresolvable by a resolution hook.
- **The bench page refuses a second run while one is pending or live, and keeps the first failure
  cause on its error line** ([#166](https://github.com/webarkit/webarkit/issues/166), found on
  review of [#165](https://github.com/webarkit/webarkit/pull/165); the code is now in
  `examples/js/run-lifecycle.mjs`, [#179](https://github.com/webarkit/webarkit/pull/179)). Two
  defects. A second run could start while the first was in its provenance check: the probe stayed
  enabled, and its end enabled Start with that start still pending. Now Start and the probe are off
  from Start's click until its run is live, or the start is refused or fails. A later failure
  replaced the first cause on the error line. Now the line keeps the first cause until Start clears
  it, and each later failure is recorded on its own run. This makes true the `[0.5.0]` sentence "A
  later failure no longer replaces the first on the error line", which `[0.5.1]` records as not
  describing the shipped behaviour.
- **The bench page and the replay refuse a manifest whose flags no build writes, and a session run
  is one that did not fail** ([#119](https://github.com/webarkit/webarkit/issues/119)). Two
  conditions no guard read. Start and `replay-clips --packages bundle` read the manifest's `head`
  only for null, so `head: ""` passed, and neither compared `clean` with `dirtyPaths`. Both now
  refuse a `head` that is not a full commit hash, a `clean` that is not a boolean, a `dirtyPaths`
  that is not a list, and a `clean` that disagrees with `dirtyPaths`, as a manifest hand-edited or
  written by a broken build; a manifest built without git keeps its own refusal. `sessionRunGaps`, and so `--transfer`'s recompute, read `run.endedBy` alone, so
  only `failRun`'s `endedBy = "failed"` kept a failed run from counting. A run whose `run.failure`
  is set, or not recorded, is now a gap, whatever `endedBy` says. Neither changes what the
  committed exports say. The two stale comments beside `WRAP_BOUND_S` now point at
  [#114](https://github.com/webarkit/webarkit/issues/114); its value is unchanged.
- **Detection refuses a homography fitted on fewer than 5 inliers, a fit whose residual is zero
  by construction** ([#137](https://github.com/webarkit/webarkit/issues/137)). A fit on four
  correspondences reproduces them exactly, so RANSAC's threshold could not refuse it, and the
  detection path accepted such fits whether right or not. `detectTarget` now refuses an accepted
  fit with fewer than `MIN_DETECTION_INLIERS` (5, exported) inliers as a failed detection with a
  new reason, `"too-few-inliers"`, carrying the fit's own count; the tracker makes the frame LOST
  with no lock, and the detection worker runs the same gate. `DetectionFailure` and
  `TrackFailure` gain the value: a type change, though the package is pre-1.0 and private. The
  gate is G5 of #137's pipeline probe ([#189](https://github.com/webarkit/webarkit/pull/189),
  [the record](docs/benchmarks/2026-10-28-137-stage1-pipeline-probe.md)): every frame processed,
  seeds 1 to 8, the static clip unchanged on every seed, the seed ratio of `jitterPx` from 4.77 to
  1.15 on the wall clip and from 103 to 2.21 on the table clip, `trackTimeShare` equal to the
  ungated pipeline's except +0.09 points on one seed. Its criteria were registered before the code
  ([#190](https://github.com/webarkit/webarkit/pull/190),
  [the registration](docs/benchmarks/2026-10-28-137-stage3-g5-registration.md)), and
  [its addendum](docs/benchmarks/2026-10-28-137-stage3-g5-registration.md#addendum-2026-10-29-the-criteria-run-against-g5s-implementation)
  records them run: C1 and C2 held, the implementation reproducing the probe's G5 rows frame for
  frame on all three clips and eight seeds; on the device's scaled-step schedule, P-G5 (a) held on
  the table clip (seed ratio 1.21, bound 1.50) and was refuted on the wall clip (1.55, bound 1.5,
  from the control's 3.41), and (c) was refuted on both, `trackTimeShare` moving by −4.18 to
  +2.51 points per seed on the wall clip and −3.37 to +2.67 on the table clip, against ±0.5. On #90's ground-truth sequences every fit the gate refuses
  is a 4-inlier fit 193.7 to 511.9 px RMS from the true homography, and no TRACK frame changes;
  an 8-inlier fit 61,615 px wrong on the same path is not caught. The bench page's stateless
  pipeline, an inline copy of the detection steps, was left accepting the 4-inlier fits the
  tracker refuses; the next entry brings it to the same gate
  ([#191](https://github.com/webarkit/webarkit/issues/191)).
- **The bench page's stateless mode refuses a detection with fewer than `MIN_DETECTION_INLIERS`
  inliers, as the tracker does** ([#191](https://github.com/webarkit/webarkit/issues/191)). The
  mode is a copy of the detection steps, not a call to `detectTarget`, so #137's gate left it
  behind: on a 4-inlier fit it read DETECT, with a pose, where the detection-only tracker read
  LOST, and three sentences claiming parity between the two were false on such a frame. The mode,
  moved unchanged into `examples/js/bench-stateless.mjs`, now applies the same gate through the
  exported constant, refusing the fit as a LOST frame with reason `"too-few-inliers"` and the
  fit's own count; it still does not call `detectTarget`, so that it times the pipeline's calls
  stage by stage as before. A parity test feeds it and `detectTarget` the same frame through one
  stub backend, and the two must agree on an accepted fit of 4 inliers and of 5, a RANSAC failure
  and too few matches. Stateless exports from before `7d3b914`, the commit that adds the gate,
  and from after it are not comparable on the hand-held clips; `provenance.manifest.served` tells
  them apart. `METRICS_VERSION` is unchanged: no definition changes, only which frames the mode
  poses. The static demo is left as the contract's raw pipeline, which does not apply the gate,
  and says so.

### What M5 did not deliver

- **Four issues were moved out of milestone 6, with no milestone**, each with its reason in a
  comment of 2026-10-30:
    - [#92](https://github.com/webarkit/webarkit/issues/92), the residual limit: #186's
      weighing found that the sweep does not choose between the candidates, and that the
      committed exports, which carry no ground truth, cannot say what a limit would refuse
      wrongly on real motion.
    - [#116](https://github.com/webarkit/webarkit/issues/116), serving the bench page over
      https: not started; every item it lists to settle first needs the tablet and the PC's
      network, and M5 had no device sessions.
    - [#133](https://github.com/webarkit/webarkit/issues/133), IPPE's guard near
      fronto-parallel: with M4's campaign closed under its condition 2, the guard's
      registration in #107 was never made, and the guard passes, open, to the next campaign.
    - [#143](https://github.com/webarkit/webarkit/issues/143), the LOST rename: it was to
      travel with other work only if the state machine was opened for another reason, and M5
      did not open it.
- **[#114](https://github.com/webarkit/webarkit/issues/114)'s per-round reading of the loop-wrap
  bound was never made.** Round 0 had no counted run and round 1 will not run, so the reading, and
  the registration of its figures with their headroom, pass open to the next campaign (#114's
  comment of 2026-10-23). The bound's re-derivation shipped
  ([#195](https://github.com/webarkit/webarkit/pull/195)).
- **[#106](https://github.com/webarkit/webarkit/issues/106)'s device claim was withdrawn**, on
  2026-10-15, as unmeasurable on this instrument, not refuted: every exported value is computed
  from `H` and the result's flags, and none reads the pose. No rotation lag bound is claimed: no
  committed sequence has a rigid path with rotation.
- **Two issues opened during the window are not in it:**
  [#196](https://github.com/webarkit/webarkit/issues/196), the loop-wrap rule's "at most 0.5 s"
  against µs-rounded media times, and `bench-locks.mjs`'s untested epsilon; and
  [#202](https://github.com/webarkit/webarkit/issues/202), detections with 5 or 6 inliers that
  pose the target from behind on the wall clip, found by #200's demo.

<!-- prettier-ignore-start -->

## [0.5.1] - 2026-10-23

The "M4 campaign" milestone ([milestone 7](https://github.com/webarkit/webarkit/milestone/7)),
the device measurement of [#104](https://github.com/webarkit/webarkit/issues/104)'s conditioning
signal. Documentation only: no package code changes. `.wnft` format: still **0.3**, in both
codecs, so this tag freezes no new corpus.

### Changed

- **M4's plan registers the campaign's closing entry**, "The campaign closes under its condition
  2: round 1 of #104 is ruled unreadable (2026-10-23)", in
  [`docs/benchmarks/README.md`](docs/benchmarks/README.md).

### What the M4 campaign did not deliver

- **M4's device steadiness claim was not obtained.** The campaign closed on 2026-10-23 under its
  condition 2. Round 1's comparison needs the conditioning signal to refuse frames, and no
  threshold for it can be registered before [#92](https://github.com/webarkit/webarkit/issues/92)'s
  weighing, which follows the campaign. Round 0's exports, committed 2026-10-14, are the
  campaign's last.
- **The bench page's run-lifecycle defects
  ([#166](https://github.com/webarkit/webarkit/issues/166)) are not fixed in this release.** The
  `[0.5.0]` entry's sentence "A later failure no longer replaces the first on the error line" does
  not describe the shipped behaviour: in worker mode, a failure that fails a second ended run
  replaces the first cause on the error line. The defects are to be fixed before the next
  campaign's first device run.

## [0.5.0] - 2026-10-22

M4 of [ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), pose correctness and
homography steadiness: the code and its synthetic acceptance, with the device campaign on its own
milestone. `.wnft` format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### Added

- **`NftTracker` can read how far a fit is from one a plane can produce, and is off by default**
  ([#161](https://github.com/webarkit/webarkit/pull/161), M4's step 2,
  [#104](https://github.com/webarkit/webarkit/issues/104)). Two quantities are read on a fit's
  homography before the pose step, `d_scale` and `d_orth`; both are 0 for a plane seen by a
  pinhole camera. The new `conditioning` option has three states.
  - **Off, the default.** Nothing is computed and the pose path is unchanged. Every result now
    carries two fields, `conditioning` and `trackLossConditioning`, both `null` in this state.
  - **Reporting, `{ mode: "report" }`.** Every result with a pose carries `conditioning`, the two
    numbers kept apart, never combined into one. Nothing is refused.
  - **Refusing, `{ mode: "refuse", maxDScale, maxDOrth }`.** A fit past either threshold, or one
    whose reading cannot be taken, gets no pose. A detection ends `"LOST"` with the new reason
    `"conditioning"`. A tracking step drops its lock with the new `trackLoss: "conditioning"`,
    its reading in `trackLossConditioning`, and the frame is detected again.

  **No threshold is registered, and none is built in.** The derivation on #90's sweep
  (`docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md`) found no single value that
  separates right fits from gross wrong ones pooled across the sweep's two views. So both thresholds
  are the caller's: numbers ≥ 0, `Infinity` for no bound. The constructor throws a `RangeError` on a
  refusing state without them, on a threshold given in another state, and on an unknown mode. What
  is claimed: on that synthetic sweep, read per view at each view's own floors, no right fit of
  either target is refused and each of the eight gross wrong fits of M2's 64 patches is
  (`test/pose/conditioning_sweep.test.ts`). No device claim and no campaign claim. The reading and
  the refusing rule are also exported, as `conditioning` and `conditioningRefuses`, with
  `DEFAULT_CONDITIONING`.

### Changed

- **`NftTracker` takes its pose from IPPE, above the contract** (M4's step 3,
  [#105](https://github.com/webarkit/webarkit/issues/105)). The two poses a planar homography
  allows are computed in `packages/nft-tracker/src/pose/`; one is chosen per frame by depth,
  by reprojection error over the frame's correspondences, and by a declared margin under which
  the frame is ambiguous and takes a tracker-local copy of the closed form; no earlier frame
  enters. The backend's `poseFromHomography` is no longer called by the tracker; the contract is
  unchanged. Results carry `poseSelection`, and the tracker counts `fallbackFrames` per run. A
  `Detection` and a tracking step's result now carry their `correspondences`. What is claimed
  for it, and no more: an **accuracy result on rigid synthetic ground truth**, from criteria
  registered before the implementation (`docs/benchmarks/2026-10-15-m4-step3-ippe-acceptance.md`):
  deterministic (bit-identical on repeat, unchanged under 60 random correspondence orders, 0 reads
  of `Math.random`), less accurate than the closed form below 7° of tilt (per-step medians of the
  error ratio 2.2 to 3.0), a tie at 10° (median 0.968, quartiles straddling 1), and clearly more
  accurate from 15° to 50° (2.4× to 3.5× on the per-step medians), the crossover lying between 7°
  and 10°. No steadiness (`jitterPx`)
  claim: that metric reads `H`, which the change does not touch, and so cannot respond to it. No
  campaign claim.
- **`examples/bench-nft.html` attests the code a session run executes**
  ([#111](https://github.com/webarkit/webarkit/pull/111), designed in
  [#110](https://github.com/webarkit/webarkit/issues/110)).
  - **One bundle for both arms.** Both detection arms now load one bundle of the three
    packages, `examples/dist/webarkit-packages.mjs`: the page through its import map, the worker
    by URL. The separately bundled worker, `examples/dist/detection-worker.mjs`, is gone.
  - **`npm run build` is `scripts/build-provenance.mjs`.** It builds the packages, then the bundle,
    then `examples/dist/provenance.json`: the commit, whether the tree was clean, and the hash of
    every input. Without git it still builds, and the manifest says the commit is unknown.
  - **What Start checks.** A session run (`?loops=` or `?run=`) is checked at Start against that
    manifest, and refused, with its reason and remedy, on:
    - a mismatch with the build;
    - a dirty tree, or a manifest built without git;
    - a module the check cannot see, or one run from the HTTP cache;
    - a response without `Cache-Control: no-store`.

    The check attests the bytes the server serves at Start, not the bytes the page loaded. Other
    runs refuse nothing and record the findings.
  - **What exports carry.** Exports carry `provenance` beside `protocol`, and
    `run.lostVisibility`. They no longer carry `detection.workerBundleSha256`.
  - **Parameters and server.** `?loops=` and `?run=` take whole numbers only, never floored. Serve
    the repository with `npx http-server -c-1`. The demos still load each package's own `dist/`.
  - **Replay.** `scripts/replay-clips.mjs` takes `--packages <dist|bundle>`.

### Fixed

- **The bench's guarded paths, before M4's measurements open**
  ([#96](https://github.com/webarkit/webarkit/issues/96) and
  [#95](https://github.com/webarkit/webarkit/issues/95)'s `[guarded]` items, the guarded-items
  half of M4's step 0).
  - **A loop wrap is the clip restarting.** Any step back in media time used to count as a loop
    wrap, so a stutter or a seek could fabricate a loop in every metric read per loop, and end a
    `?loops=` run a loop early. A step back is now a wrap only near the clip's start, with at most
    0.5 s skipped across the wrap; any other step back refuses the run, naming the frame. No
    committed export's figures change.
    - **Where the 0.5 s bound comes from, and its status, are
      [#114](https://github.com/webarkit/webarkit/issues/114)'s.**
    - **The fallback is chosen.** Without a clip duration, the rule asks for a step back of more
      than 0.5 s; that reuses the value, and was not derived.
    - **Its revisiting is [#114](https://github.com/webarkit/webarkit/issues/114)'s:** when, and
      by what rule.
    - **A refused run is a rejected sample.** M4's runbook re-runs it and does not record it.
  - **`replay-clips --transfer` recomputes each export's protocol** with the tracker's own
    defaults, and refuses a record the rule does not bear out, rather than trust
    `protocol.sessionRun`. M3's committed exports all pass, and their transfer is unchanged.
  - **A worker failure after a run ended fails that run**, and the run a Download exports, so
    that Download is refused; it used to be dropped, and the run exported as clean. A later
    failure no longer replaces the first on the error line.
  - **Smaller corrections.**
    - The worker passes on the decoder's warnings.
    - Start names why a `.wnft` did not load, on both detection paths, where it had pointed at
      an error line it had just cleared.
    - A replay arm with external detection exports `detection.path: "worker"` and a new
      `detection.latencyOf`.
    - `replay-clips` refuses `--tracking-only` where it does nothing. It also refuses
      `--packages bundle` on a manifest built without git, where it had thrown a `TypeError`.
    - `firstStepLatency` keeps a sample detected up to 1 ms past the clip's end.
    - Refusals number frames alike, and a count recorded as text is quoted.
  - **`packages/nft-tracker`'s README and `src/tracker.ts`** say what M3's tuning pass did to
    each default, where they had called the defaults provisional until a pass that has since
    run. The README also documents the four detection options and their domains.

### What M4 did not deliver

- **No threshold for the conditioning signal, and so no refusal the campaign can read.**
  [#104](https://github.com/webarkit/webarkit/issues/104)'s body requires the threshold recorded,
  with its derivation, before the campaign reads it. The derivation
  (`docs/benchmarks/2026-10-21-104-stage1-threshold-derivation.md`) found no single value: pooled
  across [#90](https://github.com/webarkit/webarkit/pull/90)'s sweep's two views, nothing separates
  right fits from gross wrong ones, in either form, at any of three focal lengths. Per view both
  forms separate, by 4.44 on the first view and 1.28 on the second, and on the second that
  separation is gone by fov 90°. The cause is measured and reproduced as a fatal check: the sweep's
  second view is not a plane homography for the camera, so its *correct* fits read 0.0084 and 0.031
  and sit above the first view's gross wrong ones. What is registered instead is the two per-view
  intervals and that reason. The signal therefore ships off by default, and its refusing state takes
  both thresholds from the caller or throws.
- **The three candidates were not weighed against each other.** #104's body asks that its signal be
  weighed against the two directions of [#92](https://github.com/webarkit/webarkit/issues/92) — a
  limit scaled by the inlier count, and a bound on the scale change one step may imply — on #90's
  sweep, by evidence. One of the three is weighed. #92 is on M5 and carries the comparison; the
  instrument it needs is the derivation's script, which reproduces the frozen sweep under a fatal
  step 0 and reads a criterion over every fit it produces.
- **Nothing here was read on a device.** Every claim in this entry is synthetic: #90's sweep and the
  acceptance files. The campaign that reads the tracker on the reference device is the "M4 campaign"
  milestone, whose eight registered preconditions for round 1 are all open, so this milestone ships
  with its measurement arm unstarted — which is what splitting it was for.
- **The contract question of [#43](https://github.com/webarkit/webarkit/issues/43) is unanswered**,
  and cannot be answered while there is one implementation: whether `cv-backend-spec` must say which
  root `poseFromHomography` returns, and whether a second implementation must match the first. #43's
  other question, whether pose disambiguation stays above the contract, is answered in code and by
  measurement. It was examined for gate 4 and left open with no milestone, named on
  [#9](https://github.com/webarkit/webarkit/issues/9) so that neither lands without the other being
  looked at.

## [0.4.0] - 2026-10-01

M3 of [ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), detection off the
frame. `.wnft` format: still **0.3**, in both codecs, so this tag freezes no new corpus.

### Added

- **External detection in `NftTracker`** ([#78](https://github.com/webarkit/webarkit/pull/78)):
  re-detection can now run off the frame, in a worker the application owns. The detection
  pipeline is exported as two pure functions, `prepareDetection` (once per target) and
  `detectTarget` (once per frame), whose result is a fixed-shape `Detection` that survives
  `structuredClone`. `process` takes it as an optional third argument: on a frame that ends
  without a lock the tracker locks on its homography and confirms it with a tracking step on that
  same frame, `"TRACK"` if it holds and `"LOST"` with the new reason `"unconfirmed"` if not. The
  option `externalDetection: true` makes the tracker never detect itself: a frame without a lock
  and without a handed-in detection is `"LOST"` with the new reason `"no-detection"`, makes no
  backend call, and says `needsDetection: true`. Every result carries three new fields,
  `needsDetection`, `detectionUse` and `detectionLatencyMs`. With the option off and no detection
  handed in, the tracker behaves exactly as in 0.3.0; a parity test pins it. The package still
  owns no worker; `examples/bench-nft.html` brings its own (below).
- **Detection in a worker, in `examples/bench-nft.html`**
  ([#97](https://github.com/webarkit/webarkit/pull/97)): `?detection=worker` runs the detection
  pipeline in a module worker the page owns and hands its results to `NftTracker` under
  `externalDetection`, on demand: a frame that ends without a lock asks for a detection, and its
  grey pixels go to the worker if no detection is in flight or held. `?detection=sync`, the
  tracker's own detection on the frame loop, stays the default. `npm run build` now also bundles
  the worker into `examples/dist/`, with esbuild, a new root devDependency. For device sessions
  the page gained a run protocol — `?loops=` and `?run=`, `trackTimeShare` (the share of video
  time with a confirmed lock), the worker's job accounting, and a `protocol` record of whether an
  export is a session run — and `scripts/replay-clips.mjs` gained `--external`, which replays the
  clips with detection handed in at a given latency, and `--transfer`, which replays them at the
  latencies a session's exports measured. M3's measurement on the reference device is in
  `docs/benchmarks/`.
- For the tuning pass, `examples/bench-nft.html` takes `?targetFile=`, a candidate target under
  the git-ignored `examples/targets/tuning/`, and `?tracker=`, tracker option overrides, each
  refusing Start when it cannot be read; `scripts/replay-clips.mjs` takes the same as `--target`
  and `--options`, with `--seed` to repeat RANSAC's draws, and `scripts/tuning-probe.mjs` reports
  the per-patch figures no export carries ([#86](https://github.com/webarkit/webarkit/pull/86)).
- This changelog, and the release procedure in `CONTRIBUTING.md` ("Releasing"), which now also
  creates a GitHub Release per tag
  ([#77](https://github.com/webarkit/webarkit/pull/77), [#81](https://github.com/webarkit/webarkit/pull/81),
  [#72](https://github.com/webarkit/webarkit/issues/72)).
- **Release gates**, in the same section: six conditions a release pull request states before
  the tag — `dev` green, the changelog closed, every package at the release version, the
  milestone's open issues examined, a new `.wnft` format minor's corpus frozen, and notes that
  say what the milestone did not deliver — and, in `CONTRIBUTING.md`, how an amendment to the
  `@webarkit/cv-backend-spec` contract is decided between its two owners
  ([#99](https://github.com/webarkit/webarkit/pull/99), [#72](https://github.com/webarkit/webarkit/issues/72)).

### Changed

- **Every package and the crate now carry the release version**, in lockstep with the
  repository's tag: `0.4.0` here, where 0.3.0's manifests read `0.1.0`
  ([ADR-0002](docs/adr/0002-lockstep-versioning.md), [#77](https://github.com/webarkit/webarkit/pull/77),
  [#79](https://github.com/webarkit/webarkit/pull/79)): `@webarkit/cv-backend-spec`,
  `@webarkit/cv-backend-jsfeatnext`, `@webarkit/nft-tracker` and `wnft-format`, with the exact
  pins between the packages. `npm run check:contract` now fails when a version, a pin or a
  lockfile disagrees. The `.wnft` format version is not part of this and stays 0.3.
- `NftTracker` and `prepareDetection` refuse a detection option out of its domain with a
  `RangeError` naming it — `sceneLevels` and `maxSceneKeypoints` not an integer of at least 1,
  `ratio` outside `(0, 1]`, `ransacThreshold` not finite and positive — where 0.3.0 passed the
  value to the backend and, for `maxSceneKeypoints: NaN`, silently detected nothing
  ([#78](https://github.com/webarkit/webarkit/pull/78)).
- **`compile-target` selects 48 tracking patches by default (was 64)**, and so spaces them 62 px
  apart on pinball (was 54), by its unchanged spacing rule; `examples/targets/pinball.wnft` is
  recompiled with them and now carries one level-1 patch among 47 of level 0. On the reference
  device this cut the tracking step 21–29% at p50 and 24–29% at p95 on every bundled clip,
  without losing lock or steadiness on those clips; the step's p95 is still 15–20 ms, about
  twice ADR-0001 point 5's 8 ms. **It costs accuracy where no clip could show it:** on the
  tracker's synthetic ground truth, as a target leaves the frame, the poses fitted to the few
  patches still in view are up to 3.4 px RMS off over the whole target (8.2 px at its far point),
  where 64 patches were 1.2 (2.5); the part in view stays within 0.36 px. On the same ground
  truth's single steps it accepts no wrong fit, where 64 patches accepted 24 of 1,370. Both are
  now pinned by tests on the committed target (round 4 of the tuning pass). A target compiled
  with the old default keeps working: the patch count is data, not format. Measurements before
  and after this change ran on different targets and are not directly comparable
  ([#88](https://github.com/webarkit/webarkit/pull/88), [#90](https://github.com/webarkit/webarkit/pull/90);
  [`docs/benchmarks/README.md`](docs/benchmarks/README.md), "M3: the tuning pass", rounds 2
  and 4).

### What M3 did not deliver

- The wall clip's lock verdict was inconclusive: step 10's spread rule tripped, the clip's
  per-loop spread exceeding what the bound can resolve, so asynchronous worker detection was
  neither adopted nor refused. What it did buy is frame time — detection's share of the loop fell
  from 39.8% to 0.51% on the wall clip (its two blocks pooled) and 21.4% to 0.20% on the table
  clip, and unlocked frames from 90.4 to 26.8 ms and 139.6 to 46.3 ms at the median.
- Patch alignment below the contract, which M3's own milestone description names, is deferred:
  [#84](https://github.com/webarkit/webarkit/issues/84) is on M5 and waits on a backend that runs
  alignment outside JavaScript.

## [0.3.0] - 2026-09-26

M2 of [ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), patch tracking,
complete ([#74](https://github.com/webarkit/webarkit/pull/74), [#48](https://github.com/webarkit/webarkit/issues/48)).
`.wnft` format: **0.3**, in both codecs. The package manifests still read `0.1.0` at this tag;
ADR-0002 point 3 records why they are aligned only after it.

### Added

- **Patch tracking.** `NftTracker` is a `LOST → DETECT → TRACK` state machine. It still finds the
  target by detection; once it has a lock it follows the target frame to frame without running
  `detect`, `describe` or `match`: a constant-velocity prediction of the homography, the stored
  patches aligned on a pyramid of the live frame by inverse-compositional Lucas–Kanade, and a
  robust homography fitted to them. A step that fails drops the lock, says why in `trackLoss`, and
  detects again on the same frame. Every result now carries `state`, `quality`, `trackLoss`, the
  step's patch counts in `tracking`, and `timings` when a `clock` is injected; `detectionOnly:
  true` keeps 0.2.0's behaviour. Everything runs inside `process()`, on the caller's frame loop.
- The tracking building blocks, exported for use on their own: `selectPatches`,
  `buildFramePyramid`, `alignPatch`, `robustHomography`, `predictHomography`, with their types in
  `src/tracking/types.ts`.
- `compile-target` selects tracking patches and writes them into the `.wnft` (spec §5.7);
  `examples/targets/pinball.wnft` is recompiled with 64 of them. A target without patches, such
  as one from `buildTargetFromImage`, is tracked in detection-only mode.
- `validate-target` (`npm run validate-target -w @webarkit/nft-tracker`), which answers two
  questions about a `.wnft` file: is it valid, and can a backend actually use it.
- `@webarkit/cv-backend-spec/purity`, an opt-in conformance check that a backend's `detect`,
  `describe`, `match` and `poseFromHomography` are pure functions of their arguments. The contract
  now states that guarantee, with `estimateHomography`, which samples randomly, as the one
  exception ([#54](https://github.com/webarkit/webarkit/pull/54)).
- `examples/bench-nft.html`: a tracking mode beside the stateless and detection-only ones, a
  `maxKeypoints` parameter, a processing-box size, a rear or front camera choice, and a static
  bundled clip for jitter. The on-device results on the reference tablet and a second phone are in
  `docs/benchmarks/`, with the measurement plans they answer.

### Changed

- **`.wnft` format 0.3 — breaking for target files.** An explicit `null` on `extensionsUsed` or
  `extensionsRequired` is now `BAD_MANIFEST`, like every other optional key, where 0.2 read it as
  an empty list. That narrowing makes 0.3 a new minor, and under the exact-minor rule of spec §7.1
  a 0.3 reader rejects **every** 0.2 file with `UNSUPPORTED_FORMAT_VERSION`, not only the ones
  with such a `null`. **Targets written by 0.2.0's tooling must be recompiled** with
  `compile-target`. Also in 0.3: a reader preserves a file's `descriptorSets` order instead of
  sorting it, and bounds the accessor bytes it materialises by the `BIN` chunk's length.
  `fixtures/nft-target/0.3/` is frozen by this tag, as `0.2/` was by 0.2.0; both codecs keep
  rejecting the frozen 0.2 corpus ([#47](https://github.com/webarkit/webarkit/pull/47)).
- `@webarkit/cv-backend-spec` gained an `exports` map: the package root and the `./purity`
  subpath are the only importable entry points, so a deep import into its `dist/` no longer
  resolves ([#54](https://github.com/webarkit/webarkit/pull/54)).
- For contributors: prettier formats every TypeScript file under `packages/*/src`,
  `packages/*/test`, `packages/*/bin` and `scripts/`, checked in CI by `npm run format:check`
  ([#52](https://github.com/webarkit/webarkit/pull/52)); every package carries its own
  `AGENTS.md` ([#49](https://github.com/webarkit/webarkit/pull/49)).
- Measured, not changed: on the reference device a tracking-state frame still misses the 33 ms
  budget, and the tracking step alone exceeds ADR-0001 point 5's 8 ms at p95, which the ADR
  records under "To revisit". The tracking thresholds are provisional defaults until the tuning
  pass, and re-detection still runs on the frame.

## [0.2.0] - 2026-09-19

M1 of [ADR-0001](docs/adr/0001-nft-tracker-ts-reference-above-cvbackend.md), the NFT tracker as a
TypeScript reference above the contract, complete ([#45](https://github.com/webarkit/webarkit/pull/45)).
`.wnft` format: **0.2**, in both codecs, the first format version released. The `CvBackend`
contract surface is unchanged since 0.1.0, and the package manifests were left at `0.1.0`.

### Added

- **`@webarkit/nft-tracker`** (private, not published): `NftTracker`, a stateless-per-frame
  tracker that runs `detect → describe → match → estimateHomography → poseFromHomography` against
  any backend, matching the target one pyramid level at a time, at exact parity with the demo
  pages' own pipeline; `buildTargetFromImage`, which trains a target in memory; and the
  TypeScript codec for the `.wnft` target format, `decode` and `encode`, with a generated fixture
  corpus under `fixtures/nft-target/0.2/` that this tag freezes.
- `compile-target` (`npm run compile-target -w @webarkit/nft-tracker`), which writes a `.wnft`
  from an image; `examples/targets/pinball.wnft` is its committed output, and the static demo can
  load it instead of building the target in the page.
- **`crates/wnft-format`**, a Rust codec for the same format, written from the specification as
  a second, independent implementation rather than a port, with fuzz targets and a `no_std`
  build, checked in CI alongside the npm workspaces.
- The target format's specification, [`docs/specs/nft-target-format.md`](docs/specs/nft-target-format.md),
  and ADR-0001, which places the tracker above the contract and sets the measured criterion for a
  Rust port.
- `examples/bench-nft.html`, a per-frame pipeline benchmark: the stateless pipeline against
  `NftTracker`, p50/p95/max per stage, bundled reference clips, a JSON export. The first on-device
  baselines, on the reference tablet and a second phone, are in `docs/benchmarks/`, read against
  ADR-0001's real-time budget.

### Changed

- The per-level matching helpers moved out of `examples/js/pinball-shared.mjs` into the package
  as `buildLevelIndex` and `matchPerLevel`; the demos import them from `@webarkit/nft-tracker`.
- `@webarkit/cv-backend-jsfeatnext` requires `@webarkit/jsfeat-next` `^0.17.0` (was `^0.16.0`).

### Fixed

- Under jsfeat-next 0.16, `detect` was not a pure function of its input: FAST read one
  uninitialised scratch cell per image row, so results drifted with call history. Fixed upstream
  in 0.17, which the backend now requires; the tracker's tests pin detection counts on the
  committed fixtures to catch a regression of that class.

## [0.1.0] - 2026-09-06

The first release, tagged "First cv-backend version". No release notes were written for it:
[#19](https://github.com/webarkit/webarkit/pull/19) is a `dev` to `master` promotion note, so
this entry is reconstructed from what the tag contains. No `.wnft` format existed yet.

### Added

- **`@webarkit/cv-backend-spec`**, the `CvBackend` contract: `detect`, `describe`, `match`,
  `estimateHomography`, `poseFromHomography`, the optional `filterMatches` and
  `detectAndCompute`, over neutral types (typed arrays and plain structs, Float64 geometry).
  Backends declare what they implement in `capabilities`, callers select a descriptor family with
  `DescribeOptions.kind`, an unsupported explicit request throws `UnsupportedCapabilityError`
  rather than substituting, and `match` rejects mismatched descriptor sets with
  `DescriptorMismatchError`.
- **`@webarkit/cv-backend-jsfeatnext`**, the jsfeatNext implementation of that contract and the
  organisation's numeric oracle: FAST detection over a pyramid with a keypoint cap, ORB
  descriptors, ratio and cross-check matching, and a RANSAC homography that restarts
  `find_homography` internally and keeps the best model. Depends on `@webarkit/jsfeat-next`
  `^0.16.0`.
- Two demo pages, `examples/pinball-static-jsfeatnext-backend.html` and
  `examples/pinball-webcam-jsfeatnext-backend.html`, exercising the whole pipeline on still images
  and on a live camera, with the shared glue in `examples/js/pinball-shared.mjs`.
- The npm-workspaces monorepo, CI (build, typecheck, test), the LGPL-3.0-or-later licence with
  per-file headers, `CONTRIBUTING.md`, a Code of Conduct, and agent instructions.

### Removed

- The original single-page jsartoolkitNFT demo the repository started as. It is kept at the tag
  `archive/original-nft-demo`.

[Unreleased]: https://github.com/webarkit/webarkit/compare/v0.9.3...dev
[0.9.3]: https://github.com/webarkit/webarkit/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/webarkit/webarkit/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/webarkit/webarkit/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/webarkit/webarkit/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/webarkit/webarkit/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/webarkit/webarkit/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/webarkit/webarkit/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/webarkit/webarkit/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/webarkit/webarkit/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/webarkit/webarkit/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/webarkit/webarkit/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/webarkit/webarkit/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/webarkit/webarkit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/webarkit/webarkit/releases/tag/v0.1.0

<!-- prettier-ignore-end -->
