/*
 *  2026-12-27-321-error-rates.test.mjs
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

/**
 * The error test's output is the script's (#321): its M9 rows, every assignment of which is counted,
 * are recomputed here. The seeded sessions take about twenty seconds and are not.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EFFECTS, OFF_FIRST, besideItself, carried, everyAssignment, m9Couples, m9Exports, sessions, smallest } from "./2026-12-27-321-error-rates.mjs";

const EXPORTS = m9Exports();
const NONE = Object.fromEntries(Object.keys(EFFECTS.T).map((c) => [c, { interruptions: 0, wait: 0, share: 0 }]));

test("the committed output holds the rows M9's own pairs give", () => {
    const text = readFileSync(new URL("2026-12-27-321-error-rates.txt", import.meta.url), "utf8");
    const couples = m9Couples(EXPORTS);
    const rows = text.split("\n").filter((l) => l.startsWith("  M9's own pairs"));
    const cells = (l) => l.trim().split(/ {2,}/).slice(1).map(Number);
    const want = [NONE, EFFECTS.T, null, EFFECTS.F].flatMap((e) => (e === null ? [null, null] : [true, false].map((balanced) => everyAssignment(couples, e, { balanced }))));
    assert.equal(rows.length, 8);
    want.forEach((t, i) => t && assert.deepEqual(cells(rows[i]), [t.n, ...[t.on, t.removed, t.R1, t.R2, t.R3, t.R4].map((x) => Number(x.toFixed(1)))], rows[i]));
});

test("a run of M9's beside itself, with a lock carried across every wrap: the rule's three figures do not move", () => {
    for (const how of ["held", "lost"]) assert.deepEqual(besideItself(EXPORTS, how, false), { interruptions: 0, wait: 0, share: 0 }, how);
    const alone = besideItself(EXPORTS, "held", true);
    assert.ok(alone.interruptions > 5 && alone.wait > 5, "read alone, from its own first detection, the run that carried it gains");
    const [e] = EXPORTS.table;
    assert.notDeepEqual(carried(e, "held").frames, e.frames, "and the change is there");
});

test("a couple read with the arms exchanged gives the figures exchanged", () => {
    for (const cs of Object.values(m9Couples(EXPORTS)))
        for (const { first, second } of cs) assert.deepEqual([second.off, second.on], [first.on, first.off]);
});

test("the order inside the pairs is balanced, and the same twice over", () => {
    assert.equal(OFF_FIRST.filter(Boolean).length, 4);
    assert.deepEqual(OFF_FIRST.slice(0, 4), OFF_FIRST.slice(4));
});

test("smallest: the fall at which the condition holds in eight sessions of ten, though a wait cannot go below 0", () => {
    const couples = m9Couples(EXPORTS);
    const o = { third: "table", spread: 1.5 };
    const x = smallest(couples, "wait", "R2", o);
    const fall = Object.fromEntries(["table", "wall", "handfar"].map((c) => [c, { interruptions: 0, wait: -x, share: 0 }]));
    // Other sessions than those it was searched on.
    const seen = sessions(couples, fall, { ...o, n: 4000, seed: 5 });
    const share = (100 * seen.filter((r) => r.clauses.R2).length) / seen.length;
    assert.ok(Math.abs(share - 80) < 3, `${share}% at ${x}`);
});
