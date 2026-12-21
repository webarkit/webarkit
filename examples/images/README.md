# Benchmark target images, with their licence

`pinball.jpg` and `pinball-demo.jpg` are the images the demos use. This file covers the photographs that M15 and M16 add beside them ([#305](https://github.com/webarkit/webarkit/issues/305), [#312](https://github.com/webarkit/webarkit/issues/312)).

## Licence

**These four photographs are not under the repository's LGPL.** They are the maintainer's own, © Walter Perdan, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Whoever reuses one names the author and the licence, and says what was changed.

| file                       | author        | original file           | licence   | role                                                  |
| -------------------------- | ------------- | ----------------------- | --------- | ----------------------------------------------------- |
| `fusine-frozen-lake.jpg`   | Walter Perdan | `IMG20260212121104.jpg` | CC BY 4.0 | development (M15)                                     |
| `bluebells-flower-bed.jpg` | Walter Perdan | `IMG20260412145331.jpg` | CC BY 4.0 | held out until #306's registration, development since |
| `stone-bell-tower.jpg`     | Walter Perdan | `IMG20251015160806.jpg` | CC BY 4.0 | development (M16)                                     |
| `harbour-lighthouse.jpg`   | Walter Perdan | `IMG20251017154731.jpg` | CC BY 4.0 | **held out** (M16), by #312's rule                    |

**What was changed:** #305's two were resized to 1600 × 1200. #312's two were resized to 1200 × 1600, from copies that the maintainer's photo app had already reduced to 1932 × 2576. All four were saved again as JPEG, with their metadata removed.

## The bytes

| file                       | dimensions  | bytes   | SHA-256                                                            |
| -------------------------- | ----------- | ------- | ------------------------------------------------------------------ |
| `fusine-frozen-lake.jpg`   | 1600 × 1200 | 504,170 | `a47ace2d878b5a781462ea836fc058fa6047f8cbdde27fa2dca9eac485c9f5ac` |
| `bluebells-flower-bed.jpg` | 1600 × 1200 | 942,321 | `f6147e485783185d5d2369eb6a934624c61b16befbcccaa73078a3aff540b7c6` |
| `stone-bell-tower.jpg`     | 1200 × 1600 | 291,193 | `a08bac6d9f8e1a42d14e2c5a51388433b4372e512320791ccf5f102f0ecd8964` |
| `harbour-lighthouse.jpg`   | 1200 × 1600 | 606,515 | `45f4a75a9fd2ad5338d4c6b80ea9b8710d01cc36c2dffd43a404c10e1b583feb` |

A benchmark that reads one of them must check its SHA-256 first. #306's tool does: it refuses a file with another hash, as #303's did with its second image. The files are not replaced: another version gets another name.

## `harbour-lighthouse.jpg` is held out

**It was chosen by [#312](https://github.com/webarkit/webarkit/issues/312)'s rule,** fixed before either file existed: of M16's two processed files, the one whose SHA-256, as a lowercase hex string, sorts first is held out. `45f4…` sorts before `a08b…`.

**Nobody decodes it, compiles it, renders it or tracks it before the registration of the Stage 1 that uses it is committed,** in this repository or outside it, not even in a trial. The same holds for any agent or subagent. Until now it has only been looked at, resized and hashed. [#313](https://github.com/webarkit/webarkit/issues/313)'s Stage 1 stopped before its registration ([its record](../../docs/benchmarks/2026-12-21-313-m16-development.md)), so it did not read it.

The reason: a Stage 1's options are set on the other images, and this one tells whether they hold on an image nobody has tuned on. The registration that first uses it says how.

`stone-bell-tower.jpg` is a development image. [#313](https://github.com/webarkit/webarkit/issues/313)'s development run compiled and tracked it on synthetic frames.

## `bluebells-flower-bed.jpg` was held out until #306

It was held out until the registration of [#306](https://github.com/webarkit/webarkit/issues/306)'s Stage 1 was committed (`637d54a`). Before that commit it was only looked at, resized and hashed, and [the record](../../docs/benchmarks/2026-12-20-306-m15-stage1-levels.md) says the rule was kept. #306's counted run read it first, and it changed that Stage 1's verdict: the arm that passed on the three development images failed on this one.

**It is held out no longer.** A later Stage 1 that needs an image nobody has tuned on commits a new one, named and hashed before its registration, as this one was.

`fusine-frozen-lake.jpg` is a development image. It was compiled and tracked on synthetic frames, outside the repository, before it was added.
