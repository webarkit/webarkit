# Tags that are tests, not results

Part B's reading, its recount and the search of the report's figures skip these.

| tag | what it is |
| --- | --- |
| `trial` (tags `pinball-*`) | Part A's trial on the six old clips |
| `retrial` | the trial's rows read again by the reader of note 1 |
| `tableonly` | the reader on `pinball-bench-table` alone, where no second try is kept on F; its audit file is a copy of the trial's |
| `re-fast`, `re-table` | `pinball-fast` and `pinball-bench-table` run again after the loaders' fix |
| `t-static`, `t-sideways` | the committed `pinball-static.mp4` and its copy stored sideways with the tag (`make-sideways.sh`) |
| `t-gaps` | `pinball-bench-table` with two frames shown 1.24 ms early (`test-clips/table-gaps.mp4`); it was read with the table clip's estimates, copied by hand and then removed, since the pictures are the same |
| `try-gate` | `pinball-bench-table` under another tag: the moments' gate and `sift.sh` |
| `try-pictures` | the blind pictures made on the trial's rows, to test the script |
| `clip-facts/t-*` | `clip-facts.mjs` on test clips, some made to be refused |
