/*
 *  2026-12-27-321-session.test.mjs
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
 * M18's one-command driver (#321) on a tablet that is not there: a fake adb, a fake Chrome with the
 * bench page in it and a clock that jumps. The run check, the link monitor and the files are the
 * real ones: `npm run test:benchmarks`.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { monitorBegin, monitorEnd } from "./2026-11-11-243-link-monitor.mjs";
import { checksOnly } from "./2026-12-27-321-analysis.mjs";
import { FREEZE, TABLE, exportOf } from "./2026-12-27-321-fixtures.mjs";
import { CLIP_SHA256 } from "./2026-12-27-321-run-check.mjs";
import { makeDriver, minutesOf, pageNames } from "./2026-12-27-321-session.mjs";
import { Refused } from "./2026-12-27-321-tablet.mjs";

const root = mkdtempSync(join(tmpdir(), "m18-session-"));
after(() => rmSync(root, { recursive: true, force: true }));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const MANIFEST = Buffer.from(JSON.stringify(FREEZE));
const DAY = Date.UTC(2027, 0, 3, 9, 0, 0);
const URLS = Object.fromEntries(["counted", "preflight", "trial"].flatMap((form) => TABLE[form].map((r) => [r.url, r])));
const made = new Map();
/** A row's export as text, the same each time it is asked for. */
const bytesOf = (row) => {
    if (!made.has(row.exportName)) made.set(row.exportName, JSON.stringify(exportOf(row, { plan: (k) => (k === 20 ? "K" : "T") })));
    return made.get(row.exportName);
};

let serial = 0;
/** A tablet, a PC and the driver's hands on them. Every fault of a test is a field changed. */
class World {
    constructor() {
        this.t = DAY;
        this.out = join(root, `out-${++serial}`);
        this.adbLog = join(root, `adb-${serial}.log`);
        this.device = "device";
        this.transport = 3;
        this.reverse = true;
        this.awake = true;
        this.locked = false;
        this.stayOn = "3";
        this.lowPower = "0";
        this.battery = 90;
        this.chrome = "156.0.8078.81";
        this.chromeOpen = true;
        this.tabs = [];
        this.downloads = new Map();
        this.moved = new Map();
        this.said = [];
        this.noted = [];
        this.log = [];
        /** Every command that reached adb, as text. */
        this.commands = [];
        this.server = { up: true, noStore: true, manifest: sha(MANIFEST) };
        this.checkoutIs = { head: FREEZE.head, clean: true, bundle: FREEZE.bundle.sha256, manifest: MANIFEST, preflight: { ok: true, text: "" } };
        this.attached = 0;
        this.attachedAt = [];
        this.clients = 0;
        this.quietFrom = DAY - 3600e3;
        this.exportFor = bytesOf;
        this.sleepAfter = 0;
        this.scripts = { "2026-12-27-321-session.mjs": "x" };
        this.on = {};
        writeFileSync(this.adbLog, "");
        const self = this;
        this.io = {
            node: "v24.21.0",
            now: () => self.t,
            sleep: async (ms) => {
                self.t += ms;
                self.on.sleep?.(self.t);
            },
            say: (s) => self.said.push(s),
            note: (s) => {
                self.noted.push(s);
                self.on.note?.(s);
            },
            running: async () => self.taken === true,
            hold: async () => (self.taken ? null : () => {}),
            pcSleepsAfterS: () => self.sleepAfter,
            scripts: () => self.scripts,
            checkout: () => self.checkoutIs,
            clipHash: (file) => self.clipHash ?? CLIP_SHA256[file],
            quietSince: () => self.quietFrom,
            server: { probe: async () => self.server, start: async () => ((self.started = (self.started ?? 0) + 1), (self.server = { up: true, noStore: true, manifest: sha(MANIFEST) })), stop: () => (self.stopped = (self.stopped ?? 0) + 1) },
            monitor: {
                begin: (p) => monitorBegin(p, { adb: (a) => self.any(a).out, adbLog: self.adbLog, now: () => new Date(self.t).toISOString() }),
                end: (p) => monitorEnd(p, { adb: (a) => self.any(a).out, adbLog: self.adbLog, now: () => new Date(self.t).toISOString() }),
            },
            adb: Object.assign((a) => self.adb(a), { any: (a) => self.any(a), raw: (a) => self.raw(a) }),
            dt: {
                clients: () => self.clients + self.attached,
                sockets: () => ({ listens: self.chromeOpen, clients: self.clients + self.attached }),
                open: async () => {
                    if (self.device !== "device") throw new Refused("il tablet non risponde");
                    if (self.t < (self.busyUntil ?? 0)) throw new Refused("la porta 9222 del PC è già usata");
                    if (self.clients > 0) throw new Refused("1 programma già collegato a Chrome sul tablet");
                    if (!self.chromeOpen) throw new Refused("Chrome non è aperto sul tablet");
                    self.log.push("dt open");
                    self.opened = true;
                },
                release: async () => {
                    if (self.opened) self.log.push("dt release");
                    self.opened = false;
                },
                list: async () => (self.deaf?.() ? Promise.reject(new Refused("Chrome sul tablet non risponde (timeout)")) : self.opened ? self.tabs.map(({ id, url }) => ({ id, type: "page", url })) : assert.fail("list without a forward")),
                closeTab: async (id) => {
                    self.log.push(`close ${id}`);
                    self.tabs = self.tabs.filter((x) => x.id !== id);
                },
                attach: async ({ id }) => {
                    const tab = self.tabs.find((x) => x.id === id);
                    self.attached++;
                    self.attachedAt.push(self.t);
                    return {
                        evaluate: async (expression, { gesture = false } = {}) => {
                            self.t += self.lag ?? 20;
                            // Chrome swaps the page's context when the address is committed.
                            if (self.t - tab.page.origin < 300) throw new Refused("Cannot find context with specified id");
                            return JSON.parse(JSON.stringify(vm.runInNewContext(expression, tab.page.globals(gesture)) ?? null));
                        },
                        close: () => self.attached--,
                    };
                },
            },
        };
    }
    any(args) {
        this.commands.push(args.join(" "));
        this.sent?.push(this.t);
        if (args[0] === "-s") args = args.slice(2);
        if (args[0] === "--version") return { ok: true, out: "Android Debug Bridge version 1.0.41\n" };
        if (args[0] === "devices") return { ok: true, out: `List of devices attached\n${this.device ? `${TABLE.device.serial} ${this.device} product:x model:Tab_9_WiFi device:x transport_id:${this.transport}\n` : ""}` };
        return this.adb(args);
    }
    /** A file's bytes. A garbled copy is one the cable spoiled. */
    raw(args) {
        this.commands.push(args.join(" "));
        this.t += 30;
        assert.equal(args[0], "exec-out");
        const text = this.downloads.get(/([^/]+)'$/.exec(args[1])[1]);
        const spoiled = this.garble > 0;
        if (spoiled) this.garble--;
        return this.device === "device" ? Buffer.from(spoiled ? "garbled" : text) : null;
    }
    /** Chrome killed: its tabs come back, their pages loaded anew, when it is started again. */
    killChrome() {
        this.chromeOpen = false;
        this.restores = this.tabs.map((x) => x.url);
        this.tabs = [];
    }
    adb(args) {
        this.commands.push(args.join(" "));
        this.t += 30;
        this.sent?.push(this.t);
        const no = { ok: false, out: "error: device not found" };
        if (this.device !== "device") return no;
        const ok = (out = "") => ({ ok: true, out });
        if (args[0] === "reverse" && args[1] === "--list") return ok(this.reverse ? "UsbFfs tcp:8093 tcp:8093\n" : "");
        if (args[0] === "reverse") return (this.reverse = true), ok();
        assert.equal(args[0], "shell", args.join(" "));
        const c = args[1];
        if (c.startsWith("am start ")) {
            this.chromeOpen = true;
            for (const url of this.restores ?? []) this.tabs.push({ id: `R${this.log.push(`restored ${url.split("run=")[1]}`)}`, url, page: URLS[url] && new Page(this, url) });
            this.restores = [];
            const url = /-d '([^']+)'/.exec(c)?.[1];
            if (!url) return this.log.push("front"), ok("Starting: Intent\n");
            this.tabs.push({ id: `T${this.log.push(`open ${url.split("run=")[1]}`)}`, url, page: new Page(this, url) });
            return ok("Starting: Intent\n");
        }
        if (c.startsWith("ls ")) return ok([...this.downloads.keys()].map((f) => `/sdcard/Download/${f}\n`).join(""));
        if (c.startsWith("sha256sum ") && this.noHash) return { ok: false, out: "" };
        if (c.startsWith("sha256sum ")) {
            const at = c.split(" ")[1].replace(/'/g, "");
            const from = at.includes("webarkit-m18") ? this.moved : this.downloads;
            return ok(`${sha(from.get(at.split("/").pop()) ?? "")}  ${at}\n`);
        }
        if (c.startsWith("mkdir -p ")) {
            const f = [...this.downloads.keys()].find((x) => c.includes(x));
            if (!this.keeps) this.moved.set(f, this.downloads.get(f)), this.downloads.delete(f);
            return ok();
        }
        if (c.includes("stay_on_while_plugged_in"))
            return ok(`stay=${this.stayOn}\nlow=${this.lowPower}\nlevel=${this.battery}\nusb=true\ntemperature=280\nmWakefulness=${this.awake ? "Awake" : "Asleep"}\nisKeyguardShowing=${this.locked}\n`);
        if (c.includes("dumpsys package com.android.chrome")) return ok(`    versionName=${this.chrome}\n    versionName=131.0\n`);
        if (c.includes("getprop")) return this.noProp ? { ok: false, out: "error: closed" } : ok(`${this.android ?? "TCL/Tab_9/10"}\n`);
        return assert.fail(`fake adb: ${c}`);
    }
    driver(form = "counted", extra = {}) {
        return makeDriver({ table: TABLE, form, out: this.out, io: this.io, ...extra });
    }
    /** What the driver said, as one text. */
    get text() {
        return this.said.join("\n");
    }
    journal(row, again = false, form = "counted") {
        return readFileSync(join(this.out, form, `${row.exportName}${again ? "-again" : ""}.steps.txt`), "utf8");
    }
    files(form = "counted") {
        return existsSync(join(this.out, form)) ? readdirSync(join(this.out, form)).sort() : [];
    }
}

/** The bench page: it plays from Start to five loops on, and an export leaves on Download. */
class Page {
    constructor(world, url) {
        this.w = world;
        this.url = url;
        this.origin = world.t;
        this.startedAt = null;
        this.label = { value: "" };
        this.row = URLS[url];
        this.D = TABLE.clips[this.row.clip].durationS;
    }
    get status() {
        const { w } = this;
        if (w.t - this.origin < 1500 || w.neverReady) return "idle";
        if (this.startedAt === null) return "ready";
        if (w.refuses) return "failed";
        return w.t - this.startedAt < 800 ? "ready" : w.t < this.endsAt ? "tracking" : (w.endsAs ?? "done");
    }
    get endsAt() {
        return this.startedAt + 800 + 5000 * this.D + (this.w.slow ?? 0);
    }
    globals(gesture) {
        const { w } = this;
        const played = this.startedAt === null ? 0 : Math.max(0, w.t - this.startedAt - 800) / 1000;
        const els = {
            video: { currentTime: played % this.D, duration: this.D, paused: !(played > 0 && w.t < this.endsAt) },
            status: { textContent: this.status },
            error: { textContent: w.refuses ?? "" },
            deviceLabel: this.label,
            start: {
                disabled: this.status !== "ready",
                click: () => {
                    assert.ok(gesture, "Start without a gesture");
                    assert.equal(this.startedAt, null, "Start twice");
                    this.startedAt = w.t;
                    w.log.push(`start ${this.row.run}`);
                    w.on.start?.(this);
                },
            },
            download: {
                disabled: false,
                click: () => {
                    assert.ok(gesture, "Download without a gesture");
                    w.log.push(`download ${this.row.run}`);
                    if (!w.noDownload && !(w.asks && w.asks--)) w.downloads.set(`bench-nft-tracking-Tab-9-WiFi-${Math.floor(w.t)}.json`, w.exportFor(this.row));
                },
            },
        };
        return {
            // While it loads the document is there, and its elements are not.
            document: { getElementById: (id) => (w.t - this.origin < 700 ? null : (els[id] ?? null)), visibilityState: w.hidden ? "hidden" : "visible", hasFocus: () => true },
            performance: { now: () => w.t - this.origin, timeOrigin: this.origin + (this.reloaded ?? 0) },
            location: { href: this.url },
        };
    }
}

const COUNTED = TABLE.counted;
const starts = (w) => w.log.filter((l) => l.startsWith("start"));
let passed = null;
/** A world whose pre-flight has passed, so that the counted session may start: one pre-flight, its folder copied. */
async function ready() {
    if (passed === null) {
        passed = new World();
        assert.equal(await passed.driver("preflight").run(), 0, passed.text);
    }
    const w = new World();
    cpSync(passed.out, w.out, { recursive: true });
    w.t = passed.t + 600e3;
    return w;
}
/** The tablet locks once the n-th run from here has started: that run ends, and the driver stops before the next. */
const lockAfter = (w, n, also = () => {}) => {
    let k = 0;
    w.on.start = (page) => {
        k++;
        also(k, page);
        if (k === n) w.locked = true;
    };
};
const stopped = async (w, re, form) => {
    const n = w.said.length;
    assert.equal(await w.driver(form).run(), 1, w.text);
    const lines = w.said.slice(n).filter((s) => s.startsWith("STOP"));
    assert.equal(lines.length, 1, w.text);
    assert.doesNotMatch(lines[0], /\n/);
    assert.match(lines[0], re);
    assert.equal(w.opened ?? false, false, "the forward is removed");
    assert.equal(w.attached, 0, "nothing stays attached");
};

test("one command does a block's sixteen runs in the table's order, idle between them, and stops by itself", async () => {
    const w = await ready();
    assert.equal(await w.driver().run(), 0, w.text);
    assert.deepEqual(w.log.filter((l) => l.startsWith("start")), Array.from({ length: 16 }, (_, i) => `start ${i + 1}`));
    for (const row of COUNTED.slice(0, 16)) {
        assert.deepEqual(w.files().filter((f) => f.startsWith(`${row.exportName}.`)), ["check.txt", "clip.txt", "json", "link.txt", "steps.txt", "url.txt"].map((x) => `${row.exportName}.${x}`));
        assert.match(w.journal(row), /\n\S+ valid\n$/);
    }
    assert.equal(w.files().length, 16 * 6);
    assert.equal(w.downloads.size, 0);
    assert.equal(w.moved.size, 16, "its own exports, put aside on the tablet");
    assert.deepEqual(w.tabs, []);
    assert.match(w.said.at(-1), /Blocco table finito: 16 run validi/);
    // At least two minutes between a run's end and the next one's Start.
    const at = (row, word) => Date.parse(new RegExp(`(\\S+) ${word}`).exec(w.journal(row))[1]);
    for (let i = 1; i < 16; i++) assert.ok(at(COUNTED[i], "start") - at(COUNTED[i - 1], "valid") >= 120e3);
});

test("the next command goes on with the next block, and after the last says that all is done", async () => {
    const w = await ready();
    for (const block of ["table", "wall", "handfar"]) {
        assert.equal(await w.driver().run(), 0, w.text);
        assert.match(w.said.at(-1), new RegExp(`Blocco ${block} finito`));
    }
    assert.equal(starts(w).length, 48);
    assert.equal(await w.driver().run(), 0);
    assert.match(w.said.at(-1), /Tutti i 48 run sono fatti/);
    assert.equal(w.log.filter((l) => l.startsWith("start")).length, 48);
});

test("nothing is attached while the counted loops play", async () => {
    const w = await ready();
    const playing = [];
    w.on.start = (p) => playing.push([p.startedAt + 800 + 1000 * p.D, p.endsAt]);
    const looks = [];
    w.on.sleep = (t) => w.attached > 0 && looks.push(t);
    assert.equal(await w.driver().run(), 0, w.text);
    assert.equal(playing.length, 16);
    for (const [from, to] of playing) for (const t of [...w.attachedAt, ...looks]) assert.ok(t < from || t > to, `attached at ${t}, inside ${from}–${to}`);
});

test("the trial: a block each, so that the second command goes on from where the first stopped", async () => {
    const w = new World();
    assert.equal(await w.driver("trial").run(), 0, w.text);
    assert.deepEqual(w.log.filter((l) => l.startsWith("start")), ["start 1"]);
    assert.equal(await w.driver("trial").run(), 0, w.text);
    assert.deepEqual(w.log.filter((l) => l.startsWith("start")), ["start 1", "start 2"]);
    assert.match(w.said.at(-1), /Tutti i 2 run sono fatti|Blocco trial-2 finito/);
    const [a, b] = TABLE.trial.map((r) => w.journal(r, false, "trial"));
    assert.ok(Date.parse(/(\S+) start/.exec(b)[1]) - Date.parse(/(\S+) valid/.exec(a)[1]) >= 120e3, "the idle is waited across the two commands");
});

// What is refused before Start: no run is spent, and the same command goes on once it is mended.

const REFUSALS = [
    ["the tablet not connected", (w) => (w.device = null), (w) => (w.device = "device"), /non è collegato/],
    ["the tablet not authorised", (w) => (w.device = "unauthorized"), (w) => (w.device = "device"), /non è autorizzato/],
    ["the tablet locked", (w) => (w.locked = true), (w) => (w.locked = false), /bloccato.*[Ss]bloccalo/],
    ["the screen off", (w) => (w.awake = false), (w) => (w.awake = true), /schermo.*spento/],
    ["the screen that turns off while charging", (w) => (w.stayOn = "0"), (w) => (w.stayOn = "7"), /Opzioni sviluppatore/],
    ["the battery saver", (w) => (w.lowPower = "1"), (w) => (w.lowPower = "0"), /risparmio/],
    ["a battery almost empty", (w) => (w.battery = 12), (w) => (w.battery = 50), /batteria.*12/],
    ["a server that lets the page be cached", (w) => (w.server = { ...w.server, noStore: false }), (w) => (w.server = { ...w.server, noStore: true }), /no-store/],
    ["a server of another checkout", (w) => (w.server = { ...w.server, manifest: "0" }), (w) => (w.server = { ...w.server, manifest: sha(MANIFEST) }), /un'altra cartella/],
    ["another clip on the PC", (w) => (w.clipHash = "0".repeat(64)), (w) => (w.clipHash = null), /pinball-bench-table\.mp4/],
    ["another program on Chrome's DevTools", (w) => (w.clients = 1), (w) => (w.clients = 0), /già collegato/],
    ["another bench page left open", (w) => w.tabs.push({ id: "X", url: "http://localhost:8093/examples/bench-nft.html?run=99" }), (w) => (w.tabs = []), /pagina del banco.*aperta/],
    ["the page hidden", (w) => (w.hidden = true), (w) => (w.hidden = false), /primo piano/],
    ["a page that never gets ready", (w) => (w.neverReady = true), (w) => (w.neverReady = false), /non è pronta/],
    ["a PC that goes to sleep", (w) => (w.sleepAfter = 900), (w) => (w.sleepAfter = 0), /sospensione dopo 15 min/],
    ["another driver at work", (w) => (w.taken = true), (w) => (w.taken = false), /già in corso/],
    ["a checkout that is not clean", (w) => (w.checkoutIs = { ...w.checkoutIs, preflight: { ok: false, text: "the tree is dirty" } }), (w) => (w.checkoutIs = { ...w.checkoutIs, preflight: { ok: true, text: "" } }), /check:provenance.*the tree is dirty/],
    ["a checkout that is not the freeze's", (w) => (w.checkoutIs = { ...w.checkoutIs, head: "b".repeat(40) }), (w) => (w.checkoutIs = { ...w.checkoutIs, head: FREEZE.head }), /freeze.*head/],
    ["a Chrome updated since the freeze", (w) => (w.chrome = "157.0"), (w) => (w.chrome = "156.0.8078.81"), /freeze.*chrome.*157\.0/],
    ["an Android updated since the freeze", (w) => (w.android = "TCL/Tab_9/11"), (w) => (w.android = null), /freeze.*android.*Tab_9\/11/],
    ["another node than the freeze's", (w) => (w.io.node = "v24.22.0"), (w) => (w.io.node = "v24.21.0"), /freeze.*node.*v24\.22\.0/],
    ["a bundle that is not the freeze's", (w) => (w.checkoutIs = { ...w.checkoutIs, bundle: "0".repeat(64) }), (w) => (w.checkoutIs = { ...w.checkoutIs, bundle: FREEZE.bundle.sha256 }), /freeze.*bundle/],
    ["a build that is not the freeze's", (w) => ((w.checkoutIs = { ...w.checkoutIs, manifest: Buffer.from("{}") }), (w.server = { ...w.server, manifest: sha("{}") })), (w) => ((w.checkoutIs = { ...w.checkoutIs, manifest: MANIFEST }), (w.server = { ...w.server, manifest: sha(MANIFEST) })), /freeze.*manifest/],
    ["a script changed since the freeze", (w) => (w.scripts = { a: "y" }), (w) => (w.scripts = { "2026-12-27-321-session.mjs": "x" }), /freeze.*scripts/],
];
for (const [what, fault, mend, re] of REFUSALS)
    test(`refused before Start, and gone on with after: ${what}`, async () => {
        const w = await ready();
        fault(w);
        await stopped(w, re);
        assert.deepEqual(w.log.filter((l) => l.startsWith("start")), []);
        assert.deepEqual(w.files(), [], "no run is spent");
        mend(w);
        w.on.start = () => (w.locked = true);
        await stopped(w, /bloccato/);
        assert.match(w.journal(COUNTED[0]), / valid\n$/);
    });

test("the counted session asks for the freeze and for the pre-flight's two runs", async () => {
    const w = new World();
    await stopped(w, /pre-flight/);
    assert.equal(existsSync(join(w.out, "freeze.json")), false, "a counted run writes no freeze");
    const half = new World();
    half.on.start = () => (half.locked = true);
    await stopped(half, /bloccato/, "preflight");
    half.locked = false;
    await stopped(half, /pre-flight/);
});

test("the freeze is written once, by the pre-flight, with what may not change", async () => {
    const w = await ready();
    const f = JSON.parse(readFileSync(join(w.out, "freeze.json"), "utf8"));
    assert.equal(f.head, FREEZE.head);
    assert.equal(f.bundle, FREEZE.bundle.sha256);
    assert.equal(f.chrome, "156.0.8078.81");
    assert.equal(f.node, "v24.21.0");
    assert.deepEqual(f.scripts, w.scripts);
    assert.deepEqual(readFileSync(join(w.out, "provenance.json")), MANIFEST);
});

test("a missing tunnel is made; a missing server is started, and stopped at the end", async () => {
    const w = await ready();
    w.reverse = false;
    w.server = { up: false };
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.equal(w.reverse, true);
    assert.equal(w.started, 1);
    assert.equal(w.stopped, 1);
    const kept = await ready();
    kept.on.start = () => (kept.locked = true);
    await stopped(kept, /bloccato/);
    assert.equal(kept.stopped, undefined, "a server it did not start is left alone");
});

test("a link that was not quiet is waited for, before the command's first run alone", async () => {
    const w = await ready();
    w.quietFrom = w.t - 60e3;
    const t = w.t;
    lockAfter(w, 2);
    await stopped(w, /bloccato/);
    assert.ok(Date.parse(/(\S+) start/.exec(w.journal(COUNTED[0]))[1]) - t >= 240e3);
    assert.match(w.text, /attendo 4 min/i);
});

test("a link that drops while it is waited for is waited for again, and the tunnel it took is made after", async () => {
    const w = await ready();
    w.quietFrom = w.t - 60e3;
    let drops = 1;
    w.on.sleep = (t) => {
        if (drops > 0 && t - w.quietFrom > 200e3) {
            drops--;
            w.quietFrom = t - 5e3;
            w.reverse = false;
        }
    };
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.ok(Date.parse(/(\S+) start/.exec(w.journal(COUNTED[0]))[1]) - w.quietFrom >= 299e3);
    assert.equal(w.reverse, true);
    const flaps = await ready();
    flaps.quietFrom = flaps.t;
    flaps.on.sleep = (t) => (flaps.quietFrom = t - 5e3);
    await stopped(flaps, /continua a cadere.*cavo/);
    assert.deepEqual(flaps.files(), []);
});

test("a pre-flight killed while it wrote the freeze goes on; another build's manifest left there does not", async () => {
    for (const [left, re] of [[MANIFEST, /bloccato/], [Buffer.from("{}"), /provenance\.json.*agente/]]) {
        const w = new World();
        mkdirSync(w.out, { recursive: true });
        writeFileSync(join(w.out, "provenance.json"), left);
        w.on.start = () => (w.locked = true);
        await stopped(w, re, "preflight");
        assert.deepEqual(readFileSync(join(w.out, "provenance.json")), left);
    }
});

test("an Android version that cannot be read is not frozen", async () => {
    const w = new World();
    w.noProp = true;
    await stopped(w, /versione di Android/, "preflight");
    assert.equal(existsSync(join(w.out, "freeze.json")), false);
});

test("the driver's own leftover tab is closed, and a personal one is neither closed nor named", async () => {
    const w = await ready();
    w.tabs = [{ id: "P", url: "https://bank.example/private" }, { id: "L", url: COUNTED[4].url }];
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.ok(w.log.includes("close L"));
    assert.deepEqual(w.tabs.map((x) => x.id), ["P"]);
    assert.doesNotMatch(w.text + w.noted.join("\n"), /private|bank/);
});

test("a page that sticks while it loads is opened a second time before the driver gives up", async () => {
    const w = await ready();
    w.neverReady = true;
    w.on.sleep = () => w.log.filter((l) => l.startsWith("open")).length === 2 && (w.neverReady = false);
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
});

// What goes wrong after Start: the run is spent, once.

const FAILURES = [
    ["the page refuses to start", (w) => (w.refuses = "the manifest is dirty"), /la pagina.*the manifest is dirty/],
    ["the page is reloaded under the run", (w, page) => (page.reloaded = 1), /ricaricata/],
    ["the run is not over when it should be", (w) => (w.slow = 60000), /non è finito/],
    ["the run ends as failed", (w) => (w.endsAs = "failed"), /non è finito.*failed/],
    ["the link drops while it plays", (w) => (w.transport += 1), /V7/],
    ["the export breaks a rule", (w) => (w.exportFor = (row) => bytesOf(row).replace('"seedPolicy":"frame"', '"seedPolicy":"run"')), /V3, V6/],
    ["Chrome is killed, and brings its tabs back when it is started again", (w) => (w.dieAt = w.t + 20e3), /ricaricata|non c'è più/],
];
for (const [what, fault, re] of FAILURES)
    test(`after Start, ${what}: the run is made again once at its place, then the session goes on`, async () => {
        const w = await ready();
        lockAfter(w, 4, (n, page) => {
            if (n === 2) fault(w, page);
            if (n === 3) Object.assign(w, { refuses: undefined, slow: 0, endsAs: undefined, exportFor: bytesOf });
        });
        w.on.sleep = (t) => w.dieAt && t >= w.dieAt && ((w.dieAt = null), w.killChrome());
        await stopped(w, /bloccato/);
        assert.deepEqual(w.log.filter((l) => l.startsWith("start")), ["start 1", "start 2", "start 2", "start 3"]);
        assert.match(w.journal(COUNTED[1]), / failed: .+\n$/);
        assert.match(w.journal(COUNTED[1], true), / valid\n$/);
        assert.match(w.text, re);
        assert.deepEqual(w.tabs, []);
        // The analysis reads what the driver left: the second attempt stands, and why the first does not.
        const { ok, lines } = checksOnly(join(w.out, "counted"), COUNTED.slice(0, 3), FREEZE, "counted");
        assert.ok(ok, lines.join("\n"));
        assert.match(lines.join("\n"), new RegExp(`${COUNTED[1].exportName}: .*second attempt, the first: `));
    });

test("a second failure of the same run stops the session, and the command does not go past it", async () => {
    const w = await ready();
    w.on.start = () => w.log.filter((l) => l.startsWith("start")).length >= 2 && (w.refuses = "no");
    await stopped(w, /run 2.*due volte.*agente/);
    w.refuses = undefined;
    w.on.start = null;
    const before = w.log.length;
    await stopped(w, /run 2.*due volte/);
    assert.equal(w.log.length, before);
});

test("the tablet unplugged while a run plays: one line says so, V7 spends the run once it is back, and the command goes on", async () => {
    const w = await ready();
    w.on.start = () => w.log.filter((l) => l.startsWith("start")).length === 2 && (w.unplugAt = w.t + 20e3);
    w.on.sleep = (t) => w.unplugAt && t >= w.unplugAt && ((w.device = null), (w.unplugAt = null));
    await stopped(w, /non è collegato/);
    assert.match(w.journal(COUNTED[1]), / detached \S+\n$/, "no verdict yet");
    w.device = "device";
    w.transport++;
    lockAfter(w, 2);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[1]), / failed: .*V7/);
    assert.match(w.journal(COUNTED[1], true), / valid\n$/);
    assert.deepEqual(w.log.filter((l) => l.startsWith("start")), ["start 1", "start 2", "start 2", "start 3"]);
});

/** Runs the driver until it notes something that matches, and kills it there; `then` mends the world for the next command. */
async function killedAt(w, re, form) {
    w.on.note = (s) => {
        if (re.test(s)) throw new Error("killed");
    };
    await assert.rejects(w.driver(form).run(), /killed/);
    Object.assign(w, { on: {}, attached: 0, opened: false });
}

test("killed before DevTools was detached: that run is spent, and the next command makes it again", async () => {
    const w = await ready();
    await killedAt(w, /: start$/);
    lockAfter(w, 1);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / failed: interrupted after "start"\n$/);
    assert.match(w.journal(COUNTED[0], true), / valid\n$/);
    assert.deepEqual(w.tabs, [], "the page it left is closed");
});

test("killed while the counted loops play: the next command sends nothing until they are over, then collects the run", async () => {
    const w = await ready();
    let ends = null;
    w.on.start = (p) => (ends = p.endsAt);
    await killedAt(w, /: detached /);
    w.sent = [];
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.ok(Math.min(...w.sent) > ends, "no adb command while they play");
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2"]);
    assert.match(w.text, /run 1 .*sta ancora girando/);
});

for (const [what, re, cut] of [
    ["once the page said done", /: done$/, false],
    ["once Download was asked for", /: asked /, false],
    ["with the export on the PC and no word of it", /: pulled /, true],
    ["once the export was pulled", /: pulled /, false],
    ["with the run checked and no verdict", /: valid$/, true],
])
    test(`killed ${what}: the next command finishes that run, and does not make it again`, async () => {
        const w = await ready();
        await killedAt(w, re);
        const journal = join(w.out, "counted", `${COUNTED[0].exportName}.steps.txt`);
        if (cut) writeFileSync(journal, readFileSync(journal, "utf8").replace(/[^\n]*\n$/, ""));
        w.on.start = () => (w.locked = true);
        await stopped(w, /bloccato/);
        assert.match(w.journal(COUNTED[0]), / valid\n$/);
        assert.deepEqual(starts(w), ["start 1", "start 2"]);
        assert.equal(w.files().filter((f) => f.includes("-again")).length, 0);
        assert.equal(readFileSync(join(w.out, "counted", `${COUNTED[0].exportName}.clip.txt`), "utf8").trim().split("\n").length, 2);
        assert.deepEqual(w.tabs.map((x) => x.url), [], "no page is left behind");
        assert.equal(w.downloads.size, 0);
        assert.ok(checksOnly(join(w.out, "counted"), COUNTED.slice(0, 2), FREEZE, "counted").ok);
    });

test("another word of the command does not touch a run left to collect: it says which command to give first", async () => {
    const w = await ready();
    await killedAt(w, /: detached /);
    w.sent = [];
    await stopped(w, /run 1 \(table, off\).*da raccogliere.*senza altre parole/, "trial");
    assert.deepEqual(w.sent, [], "nothing is sent to the tablet");
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2"]);
    const p = new World();
    await killedAt(p, /: done$/, "preflight");
    await stopped(p, /da raccogliere.*«preflight»/);
});

test("an export that has landed is taken even when its page is gone", async () => {
    const w = await ready();
    w.garble = 99;
    await stopped(w, /non si copia/);
    Object.assign(w, { garble: 0, tabs: [] });
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2"]);
});

test("the tablet's hash of the export not read, with the export on the PC and no word of it: the run is kept", async () => {
    const w = await ready();
    await killedAt(w, /: pulled /);
    const journal = join(w.out, "counted", `${COUNTED[0].exportName}.steps.txt`);
    writeFileSync(journal, readFileSync(journal, "utf8").replace(/[^\n]*\n$/, ""));
    w.noHash = true;
    await stopped(w, /non si copia/);
    assert.doesNotMatch(w.journal(COUNTED[0]), /failed/);
    w.noHash = false;
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
});

test("DevTools still attached after it was closed, or closed too late: the run is made again", async () => {
    for (const [fault, mend, re] of [
        [(w) => (w.clients = 1), (w) => (w.clients = 0), /failed: DevTools was still attached/],
        [(w) => (w.lag = 12e3), (w) => (w.lag = undefined), /failed: DevTools was detached too late/],
    ]) {
        const w = await ready();
        w.on.note = (s) => /: failed: /.test(s) && mend(w);
        lockAfter(w, 2, (n) => n === 1 && fault(w));
        await stopped(w, /bloccato/);
        assert.match(w.journal(COUNTED[0]), re);
        assert.match(w.journal(COUNTED[0], true), / valid\n$/);
    }
});

test("Chrome that does not answer is brought to the front and asked again; after a minute it is a stop", async () => {
    const w = await ready();
    w.deaf = () => !w.log.includes("front");
    lockAfter(w, 1);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.equal(w.log.filter((l) => l === "front").length, 1);
    const d = await ready();
    const from = d.t;
    d.deaf = () => true;
    await stopped(d, /non si raggiunge.*non risponde/);
    assert.ok(d.t - from > 60e3 && d.t - from < 600e3, `${d.t - from} ms`);
    assert.deepEqual(starts(d), []);
    assert.equal(d.opened, false, "the forward is not left behind");
});

test("DevTools refused for a moment after the loops: the driver tries again, and the run stands", async () => {
    const w = await ready();
    w.on.start = (p) => {
        if (starts(w).length === 1) w.busyUntil = p.endsAt + 40e3;
        else w.locked = true;
    };
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2"]);
});

test("DevTools refused for long after the loops: the driver stops with the page open, and the next command collects the run", async () => {
    const w = await ready();
    w.on.start = (p) => (w.busyUntil = p.endsAt + 3600e3);
    await stopped(w, /porta 9222.*[Nn]on chiudere la pagina/);
    assert.equal(w.tabs.length, 1);
    assert.doesNotMatch(w.journal(COUNTED[0]), /failed/);
    w.busyUntil = 0;
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2"]);
});

test("a copy of the export that is not the tablet's is taken again; when none is right, the run is kept for the next command", async () => {
    const w = await ready();
    w.garble = 1;
    w.on.start = () => starts(w).length === 2 && (w.garble = 99);
    await stopped(w, /non si copia/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.equal(existsSync(join(w.out, "counted", `${COUNTED[1].exportName}.json`)), false, "a wrong copy is never written");
    w.garble = 0;
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[1]), / valid\n$/);
    assert.deepEqual(starts(w), ["start 1", "start 2", "start 3"]);
});

test("an export that lands after the driver has stopped is taken as it is, with no second Download", async () => {
    const w = await ready();
    w.asks = 2;
    await stopped(w, /esportazione.*Scarica/);
    const asked = w.log.filter((l) => l.startsWith("download")).length;
    w.downloads.set("bench-nft-tracking-Tab-9-WiFi-7.json", bytesOf(COUNTED[0]));
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / pulled bench-nft-tracking-Tab-9-WiFi-7\.json /);
    assert.equal(w.log.filter((l) => l === "download 1").length, asked);
});

/** Names in the tablet's shared folder that this session's page cannot have written. */
const NOT_THE_PAGES = [
    "bench-nft-tracking-Tab-9-WiFi-1'; touch evil; '.json",
    "bench-nft-tracking-Tab-9-WiFi-'evil'-1.json",
    "bench-nft-tracking-Tab-9-WiFi-$(evil)1.json",
    "bench-nft-tracking-Tab-9-WiFi-1 (evil).json",
    "bench-nft-tracking-evil-1.json",
    "bench-nft-tracking-evil\nbench-nft-tracking-Tab-9-WiFi-1.json",
];

test("the names the page can write for the session's label, and no other", () => {
    const own = pageNames(TABLE.device.label);
    // The trial's two, as the tablet had them.
    for (const f of ["bench-nft-tracking-Tab-9-WiFi-1798410785722.json", "bench-nft-tracking-Tab-9-WiFi-1798410988871.json"]) assert.ok(own.test(f), f);
    for (const f of [...NOT_THE_PAGES, "bench-nft-tracking-Tab_9_WiFi-1.json", "bench-nft-tracking-Tab-9-WiFi-1.json.crdownload", "bench-nft-tracking-Tab-9-WiFi-.json", "x-bench-nft-tracking-Tab-9-WiFi-1.json"]) assert.ok(!own.test(f), f);
    // The page's own two lines: were they to change, no export would be found.
    const page = readFileSync(new URL("../../examples/bench-nft.html", import.meta.url), "utf8");
    assert.ok(page.includes('return ($("deviceLabel").value || "device").replace(/[^a-z0-9-]+/gi, "-");'));
    assert.ok(page.includes("saveJson(payload, `bench-nft-${payload.mode}-${deviceSlug()}-${Date.now()}.json`);"));
});

test("a file that is not the page's, new in the tablet's downloads: ignored, and its name never reaches adb", async () => {
    for (const when of [/: start$/, /: asked /]) {
        const w = await ready();
        // There before the page's own export, so that it would be the first one found.
        w.on.note = (s) => when.test(s) && NOT_THE_PAGES.forEach((f) => w.downloads.set(f, "{}"));
        w.on.start = () => starts(w).length === 2 && (w.locked = true);
        await stopped(w, /bloccato/);
        assert.match(w.journal(COUNTED[0]), / pulled bench-nft-tracking-Tab-9-WiFi-\d+\.json [0-9a-f]{64}\n\S+ valid\n$/);
        assert.doesNotMatch(w.journal(COUNTED[0]), /evil/);
        assert.deepEqual(w.commands.filter((c) => c.includes("evil")), []);
        assert.ok(NOT_THE_PAGES.every((f) => w.downloads.has(f)), "and it is left where it is");
    }
});

test("a file name in a journal that is not one of the page's: a stop, and it never reaches adb", async () => {
    for (const f of NOT_THE_PAGES.slice(0, 5)) {
        const w = await ready();
        await killedAt(w, /: pulled /);
        const journal = join(w.out, "counted", `${COUNTED[0].exportName}.steps.txt`);
        writeFileSync(journal, readFileSync(journal, "utf8").replace(/ pulled \S+ /, () => ` pulled ${f} `));
        w.commands.length = 0;
        await stopped(w, /nome di file che la pagina non scrive.*[Dd]illo all'agente/);
        assert.deepEqual(w.commands.filter((c) => c.includes("evil")), [], f);
        assert.doesNotMatch(w.journal(COUNTED[0]), /failed|valid/, "the run is not spent");
    }
});

test("a run that was over, then Chrome closed: the next command starts Chrome, finds the page anew and makes the run again", async () => {
    const w = await ready();
    w.noDownload = true;
    await stopped(w, /esportazione/);
    w.noDownload = false;
    w.killChrome();
    lockAfter(w, 1);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / failed: the page was reloaded/);
    assert.match(w.journal(COUNTED[0], true), / valid\n$/);
});

test("Chrome closed before the command: it is started, and the tabs it brings back are looked at before the run's own is opened", async () => {
    const w = await ready();
    w.tabs = [{ id: "L", url: COUNTED[0].url }];
    w.killChrome();
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    const other = await ready();
    other.chromeOpen = false;
    other.restores = ["http://localhost:8093/examples/bench-nft.html?clip=pinball-static.mp4&run=99"];
    await stopped(other, /pagina del banco.*aperta/);
    assert.deepEqual(other.files(), []);
});

test("an export that does not arrive: the run is kept, the operator told what to touch, and the next command collects it", async () => {
    const w = await ready();
    w.noDownload = true;
    await stopped(w, /esportazione.*Scarica/);
    assert.match(w.journal(COUNTED[0]), / done\n\S+ asked \[\]\n$/);
    assert.equal(w.tabs.length, 1, "the page is left open: the run is in it");
    w.noDownload = false;
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.deepEqual(w.log.filter((l) => l.startsWith("start")), ["start 1", "start 2"]);
});

test("an export that does not arrive and whose page is gone: the run is spent", async () => {
    const w = await ready();
    w.noDownload = true;
    await stopped(w, /esportazione/);
    Object.assign(w, { noDownload: false, tabs: [] });
    lockAfter(w, 1);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / failed: .*page is gone/);
    assert.match(w.journal(COUNTED[0], true), / valid\n$/);
});

test("nothing on the PC is ever overwritten, and an export the tablet will not move is only noted", async () => {
    const w = await ready();
    w.keeps = true;
    w.on.start = () => (w.locked = true);
    await stopped(w, /bloccato/);
    assert.match(w.journal(COUNTED[0]), / valid\n$/);
    assert.match(w.noted.join("\n"), /still in Download/);
});

test("stato says what is done, what is next and how long it takes, and touches nothing", async () => {
    const w = await ready();
    w.on.start = () => w.log.filter((l) => l.startsWith("start")).length === 3 && (w.locked = true);
    await stopped(w, /bloccato/);
    const log = [...w.log];
    const { said } = w;
    said.length = 0;
    await w.driver().status();
    assert.match(w.text, /table: 3 di 16/);
    assert.match(w.text, /wall: 0 di 16/);
    assert.match(w.text, /[Pp]rossimo: run 4 \(table, off\)/);
    assert.match(w.text, /circa \d+ min/);
    assert.match(w.text, /ridai il comando/);
    assert.deepEqual(w.log, log);
    said.length = 0;
    w.taken = true;
    await w.driver().status();
    assert.match(w.text, /in corso in un'altra finestra/);
    assert.doesNotMatch(w.text, /ridai il comando/);
});

test("--dry-run prints the block's runs to do, and touches nothing", async () => {
    const w = new World();
    w.adb = w.any = () => assert.fail("adb called");
    await w.driver().dry();
    assert.equal(w.said.filter((s) => /^ {2}run \d+/.test(s)).length, 16);
    assert.match(w.text, /run 2 \(table, on\).*secondTry=last-pose/);
    assert.equal(existsSync(w.out), false);
});

test("a block's length: five loops, the idle and what is done around them, sixteen times", () => {
    assert.deepEqual(["table", "wall", "handfar"].map((c) => Math.round(minutesOf(TABLE, COUNTED.filter((r) => r.clip === c)))), [51, 55, 60]);
});

// The entry.

const SH = fileURLToPath(new URL("2026-12-27-321-session.sh", import.meta.url));
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const BASH = process.platform === "win32" && existsSync(GIT_BASH) ? GIT_BASH : "bash";
const sh = (args, env = {}) => spawnSync(BASH, [SH, ...args], { encoding: "utf8", env: { ...process.env, ...env } });

test("the entry runs on the pinned node, says so, and refuses a use it does not know", () => {
    const out = join(root, "entry").replaceAll("\\", "/");
    const pinned = process.version === `v${readFileSync(new URL("../../.nvmrc", import.meta.url), "utf8").trim().replace(/^v/, "")}`;
    const r = sh([out, "stato"], pinned ? { M18_NODE: process.execPath.replaceAll("\\", "/") } : {});
    if (pinned) {
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(r.stdout, /table: 0 di 16/);
        assert.equal(existsSync(out), false, "stato writes nothing");
        assert.equal(sh([out, "altro"]).status, 2);
        assert.equal(sh([]).status, 2);
    } else assert.match(r.stdout + r.stderr, /STOP/);
});

test("the entry refuses a node that is not the pinned one", () => {
    const fake = join(root, "node-fake");
    mkdirSync(fake);
    writeFileSync(join(fake, "node"), "#!/usr/bin/env bash\necho v18.0.0\n", { mode: 0o755 });
    // The pinned node may be on the PATH, where the entry would find it: only the fake one is, here.
    const r = sh([join(root, "x").replaceAll("\\", "/"), "stato"], { M18_NODE: join(fake, "node").replaceAll("\\", "/"), NVM_HOME: "", NVM_DIR: "", PATH: `${fake}${delimiter}${process.platform === "win32" ? "C:/Program Files/Git/usr/bin" : "/usr/bin:/bin"}` });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /STOP: .*node v\d+\.\d+\.\d+/);
});
