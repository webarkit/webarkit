# Benchmark target images, with their licence

`pinball.jpg` and `pinball-demo.jpg` are the images the demos use. This file covers the two images that M15 adds beside them ([#305](https://github.com/webarkit/webarkit/issues/305)).

## Licence

**These two photographs are not under the repository's LGPL.** They are the maintainer's own, © Walter Perdan, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Whoever reuses one names the author and the licence, and says what was changed.

| file                       | author        | original file           | licence   | role in M15  |
| -------------------------- | ------------- | ----------------------- | --------- | ------------ |
| `fusine-frozen-lake.jpg`   | Walter Perdan | `IMG20260212121104.jpg` | CC BY 4.0 | development  |
| `bluebells-flower-bed.jpg` | Walter Perdan | `IMG20260412145331.jpg` | CC BY 4.0 | **held out** |

**What was changed:** both were resized to 1600 × 1200 and saved again as JPEG. Their metadata was removed.

## The bytes

| file                       | dimensions  | bytes   | SHA-256                                                            |
| -------------------------- | ----------- | ------- | ------------------------------------------------------------------ |
| `fusine-frozen-lake.jpg`   | 1600 × 1200 | 504,170 | `a47ace2d878b5a781462ea836fc058fa6047f8cbdde27fa2dca9eac485c9f5ac` |
| `bluebells-flower-bed.jpg` | 1600 × 1200 | 942,321 | `f6147e485783185d5d2369eb6a934624c61b16befbcccaa73078a3aff540b7c6` |

A benchmark that reads one of them must check its SHA-256 first. Nothing enforces this yet, because no tool reads them: #306's tool will refuse a file with another hash, as #303's did with its second image. The files are not replaced: another version gets another name.

## `bluebells-flower-bed.jpg` is held out

**Nobody compiles it, renders it or tracks it before the registration of [#306](https://github.com/webarkit/webarkit/issues/306)'s Stage 1 is committed,** not even in a trial. It was chosen by eye. Until now it has only been looked at, resized and hashed.

The reason: the Stage 1's options are set on the other images, and this one tells whether they hold on an image nobody has tuned on. Once #306's registration is committed, that document says how it is used.

**The hold-out is a rule, not a secret.** The file is public from the day it is committed, and nothing here can stop someone from compiling it. Its hash, committed before the registration, shows that the image was chosen beforehand. #306's record states whether the rule was kept.

`fusine-frozen-lake.jpg` is a development image. It was compiled and tracked on synthetic frames, outside the repository, before it was added.
