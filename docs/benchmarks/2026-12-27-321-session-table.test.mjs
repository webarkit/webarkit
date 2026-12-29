/*
 *  2026-12-27-321-session-table.test.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */

/** M18's session table (#321): the 48 runs, their order, arms and URLs, as the registration fixes them. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEVICE, PAGE_URL } from "./2026-11-11-243-run-check.mjs";
import { OFF_FIRST } from "./2026-12-27-321-error-rates.mjs";
import { CLIPS, PAIRS } from "./2026-12-27-321-rule.mjs";

const table = JSON.parse(readFileSync(new URL("2026-12-27-321-session-table.json", import.meta.url), "utf8"));
const FILES = { table: "pinball-bench-table.mp4", wall: "pinball-bench.mp4", handfar: "pinball-hand-far.mp4", static: "pinball-static.mp4" };
const url = ({ clip, arm, run }) => `${PAGE_URL}?mode=tracking&target=wnft&detection=sync&clip=${FILES[clip]}&loops=4&window=2000&seed=1${arm === "on" ? "&secondTry=last-pose" : ""}&run=${run}`;

test("48 counted runs: a block a clip, eight pairs a block, an off and an on run in each, in the registered order", () => {
    assert.deepEqual(table.counted.map((r) => r.run), Array.from({ length: 48 }, (_, i) => i + 1));
    table.counted.forEach((r, i) => {
        const pair = Math.floor((i % 16) / 2);
        assert.equal(r.clip, CLIPS[Math.floor(i / 16)]);
        assert.equal(r.pair, pair + 1);
        assert.equal(r.arm, OFF_FIRST[pair] === (i % 2 === 0) ? "off" : "on", `run ${r.run}`);
        assert.equal(r.url, url(r));
        assert.equal(r.exportName, `2026-12-27-321-${r.clip}-${r.run}-${r.arm}`);
    });
    assert.equal(PAIRS, 8);
});

test("the pre-flight: one on run of the wall clip and one run of the new clip; the trial: two off runs of the static clip, a block each", () => {
    assert.deepEqual(table.preflight.map((r) => [r.run, r.clip, r.arm]), [[1, "wall", "on"], [2, "handfar", "off"]]);
    assert.deepEqual(table.trial.map((r) => [r.run, r.clip, r.arm, r.block]), [[1, "static", "off", "trial-1"], [2, "static", "off", "trial-2"]]);
    for (const r of [...table.preflight, ...table.trial]) assert.equal(r.url, url(r));
    const names = [...table.counted, ...table.preflight, ...table.trial].map((r) => r.exportName);
    assert.equal(new Set(names).size, names.length);
});

test("the device, the ports and the waits are M9's, and no freeze is in the table", () => {
    assert.deepEqual(table.device, { serial: DEVICE, model: "Tab_9_WiFi", label: "Tab_9_WiFi" });
    assert.deepEqual([table.port, table.devtoolsPort, table.idleSeconds, table.quietMinutes], [8093, 9222, 120, 5]);
    assert.equal("freeze" in table, false, "the driver reads it from its output folder, and refuses a counted run without one");
    for (const [clip, c] of Object.entries(table.clips)) assert.equal(c.file, FILES[clip]);
});
