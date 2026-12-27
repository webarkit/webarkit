/*
 *  2026-12-27-321-tablet.test.mjs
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
 * The driver's hands (#321): adb and Chrome's DevTools, on a fake adb and a fake DevTools endpoint
 * that speaks the real protocol: `npm run test:benchmarks`.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import { Refused, benchTabs, idleSinceMs, makeAdb, makeDevTools, sleepsAfterS, socketState } from "./2026-12-27-321-tablet.mjs";

const HEAD = "Num       RefCount Protocol Flags    Type St Inode Path\n";
const LISTENS = "0000: 00000002 00000000 00010000 0001 01 1001 @chrome_devtools_remote\n";
const CLIENT = "0000: 00000003 00000000 00000000 0001 03 1002 @chrome_devtools_remote\n";
const PAGE = "http://localhost:8093/examples/bench-nft.html";

test("socketState reads the listener and its clients, and nothing from a table it cannot read", () => {
    assert.deepEqual(socketState(HEAD + LISTENS), { listens: true, clients: 0 });
    assert.deepEqual(socketState(HEAD + LISTENS + CLIENT + CLIENT), { listens: true, clients: 2 });
    assert.deepEqual(socketState(HEAD), { listens: false, clients: 0 });
    assert.equal(socketState("cat: /proc/net/unix: Permission denied"), null);
    assert.equal(socketState(""), null);
});

test("benchTabs tells the driver's own tabs from another bench page, and says nothing of the others", () => {
    const list = [
        { id: "A", type: "page", url: `${PAGE}?run=1` },
        { id: "B", type: "page", url: `${PAGE}?run=77` },
        { id: "C", type: "page", url: "https://example.com/private" },
        { id: "D", type: "service_worker", url: `${PAGE}?run=1` },
    ];
    const got = benchTabs(list, [`${PAGE}?run=1`]);
    assert.deepEqual(got, { own: [list[0]], other: 1 });
    assert.doesNotMatch(JSON.stringify(got), /private/);
});

test("idleSinceMs is the last drop naming the device, or the adb server's start, whichever is later", () => {
    const log = (...lines) => `--- adb starting (pid 1) ---\n12-27 10:00:00.000  1  1 I adb     : main.cpp:66 Android Debug Bridge\n${lines.join("\n")}\n`;
    const at = (h, m) => new Date(2026, 11, 27, h, m).getTime();
    const now = at(12, 0);
    assert.equal(idleSinceMs(log(), "TAB", now), at(10, 0));
    assert.equal(idleSinceMs(log("12-27 11:30:00.000  1  1 I adb     : transport.cpp:1170 TAB: connection terminated: read failed"), "TAB", now), at(11, 30));
    assert.equal(idleSinceMs(log("12-27 11:30:00.000  1  1 I adb     : transport.cpp:1170 OTHER: connection terminated: read failed"), "TAB", now), at(10, 0));
    // A log of the year before: 31 December read on 1 January.
    assert.equal(idleSinceMs("12-31 23:59:00.000  1  1 I adb     : TAB: connection terminated\n", "TAB", new Date(2027, 0, 1, 0, 5).getTime()), new Date(2026, 11, 31, 23, 59).getTime());
    assert.equal(idleSinceMs("nothing to read", "TAB", now), null);
});

test("sleepsAfterS reads the PC's own sleep timeout on mains, whatever the language", () => {
    const it = (ca) => `    Incremento impostazioni possibile: 0x00000001\n    Indice impostazione alimentazione CA corrente: ${ca}\n    Indice impostazione alimentazione CC corrente: 0x00000384\n`;
    assert.equal(sleepsAfterS(it("0x00000000")), 0);
    assert.equal(sleepsAfterS(it("0x00000708")), 1800);
    assert.equal(sleepsAfterS("access denied"), null);
});

test("makeAdb names the device in every call, drops the CRs, and says when a call fails", () => {
    const calls = [];
    const adb = makeAdb({ serial: "TAB", bin: "adb", spawn: (bin, args) => (calls.push([bin, ...args]), { status: args.includes("bad") ? 1 : 0, stdout: "a\r\nb\r\n", stderr: "" }) });
    assert.deepEqual(adb(["shell", "x"]), { ok: true, out: "a\nb\n" });
    assert.equal(adb(["bad"]).ok, false);
    adb.any(["devices", "-l"]);
    assert.deepEqual(calls, [["adb", "-s", "TAB", "shell", "x"], ["adb", "-s", "TAB", "bad"], ["adb", "devices", "-l"]]);
    const missing = makeAdb({ serial: "TAB", spawn: () => ({ status: null, error: new Error("ENOENT") }) });
    assert.deepEqual(missing(["shell", "x"]), { ok: false, out: "ENOENT" });
    // A file's bytes come as they are, CRs and all; null when the call fails.
    const bytes = Buffer.from([0x7b, 0x0d, 0x0a, 0xc3, 0x28]);
    const raw = makeAdb({ serial: "TAB", bin: "adb", spawn: (bin, args, o) => (assert.equal(o.encoding, "buffer"), { status: args.includes("bad") ? 1 : 0, stdout: bytes, stderr: Buffer.alloc(0) }) }).raw;
    assert.deepEqual(raw(["exec-out", "cat x"]), bytes);
    assert.equal(raw(["bad"]), null);
    assert.equal(missing.raw(["exec-out", "cat x"]), null);
});

// ---------------------------------------------------------------------------------------------
// A DevTools endpoint: /json over HTTP, and a page's socket with the WebSocket protocol by hand.
// ---------------------------------------------------------------------------------------------

function endpoint() {
    const s = { requests: [], messages: [], tabs: [], reply: (m) => ({ result: { result: { type: "number", value: m.id } } }), sockets: new Set() };
    const srv = http.createServer((req, res) => {
        s.requests.push(req.url);
        if (s.hangsUp) return req.socket.destroy();
        const close = /^\/json\/close\/(.+)$/.exec(req.url);
        if (close) s.tabs = s.tabs.filter((t) => t.id !== close[1]);
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(req.url === "/json/list" ? s.tabs : { Browser: "Chrome/156" }) ?? "<html>");
    });
    srv.on("upgrade", (req, socket) => {
        s.requests.push(`WS ${req.url}`);
        s.sockets.add(socket);
        socket.on("close", () => s.sockets.delete(socket)).on("error", () => {});
        const key = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
        let buf = Buffer.alloc(0);
        socket.on("data", (d) => {
            buf = Buffer.concat([buf, d]);
            for (;;) {
                if (buf.length < 2) return;
                let [n, at] = [buf[1] & 127, 2];
                if (n === 126) [n, at] = [buf.readUInt16BE(2), 4];
                if (buf.length < at + 4 + n) return;
                const mask = buf.subarray(at, at + 4);
                const data = Buffer.from(buf.subarray(at + 4, at + 4 + n).map((b, i) => b ^ mask[i % 4]));
                const op = buf[0] & 15;
                buf = buf.subarray(at + 4 + n);
                if (op === 8) return socket.end(Buffer.from([0x88, 0]));
                if (op !== 1) continue;
                const m = JSON.parse(data);
                s.messages.push(m);
                const answer = s.reply(m);
                if (answer === null) continue;
                const text = Buffer.from(JSON.stringify({ id: m.id, ...answer }));
                socket.write(Buffer.concat([text.length < 126 ? Buffer.from([0x81, text.length]) : Buffer.from([0x81, 126, text.length >> 8, text.length & 255]), text]));
            }
        });
    });
    return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(Object.assign(s, { srv, port: srv.address().port }))));
}
const open = [];
after(() => open.forEach((s) => (s.sockets.forEach((k) => k.destroy()), s.srv.closeAllConnections(), s.srv.close())));

/** A fake adb whose forward is the endpoint above. */
async function setup({ forwards = "", unix = HEAD + LISTENS } = {}) {
    const s = await endpoint();
    open.push(s);
    s.tabs = [{ id: "T1", type: "page", url: `${PAGE}?run=1`, webSocketDebuggerUrl: `ws://127.0.0.1:${s.port}/devtools/page/T1` }];
    const state = { forwards, unix, calls: [], made: false };
    const adb = (args) => {
        state.calls.push(args.join(" "));
        if (args[0] === "forward" && args[1] === "--no-rebind") state.made = true;
        if (args[0] === "forward" && args[1] === "--remove") state.made = false;
        if (args[0] === "shell") return { ok: state.unix !== null, out: state.unix ?? "Permission denied" };
        return { ok: true, out: "" };
    };
    adb.any = (args) => (state.calls.push(args.join(" ")), { ok: true, out: state.forwards });
    return { s, state, dt: makeDevTools({ adb, port: s.port, timeoutMs: 500, leavesMs: 600, busy: async () => state.busy ?? false }) };
}

test("DevTools: one forward of its own, the page's own socket, Runtime.evaluate alone, and all of it gone after", async () => {
    const { s, state, dt } = await setup();
    await dt.open();
    assert.ok(state.made);
    const [tab] = await dt.list();
    const page = await dt.attach(tab);
    assert.equal(await page.evaluate("1 + 1", { gesture: true }), 1);
    assert.equal(await page.evaluate("2"), 2);
    page.close();
    await dt.release();
    assert.equal(state.made, false);
    assert.deepEqual(s.messages.map((m) => m.method), ["Runtime.evaluate", "Runtime.evaluate"]);
    assert.deepEqual(s.messages.map((m) => m.params.userGesture), [true, false]);
    assert.deepEqual(s.requests, ["/json/list", "WS /devtools/page/T1"]);
});

test("DevTools: an error in the page, and a page that does not answer, are refusals and not hangs", async () => {
    const { s, dt } = await setup();
    await dt.open();
    const page = await dt.attach((await dt.list())[0]);
    s.reply = () => ({ result: { result: {}, exceptionDetails: { text: "Uncaught", exception: { description: "TypeError: x" } } } });
    await assert.rejects(page.evaluate("x"), /TypeError: x/);
    s.reply = () => null;
    await assert.rejects(page.evaluate("x"), (e) => e instanceof Refused && /non risponde/.test(e.message));
    page.close();
    await assert.rejects(page.evaluate("x"), /chiuso/);
    await dt.release();
});

test("DevTools: a tab list that Chrome cuts off, or sends broken, is a refusal and not an error of the program", async () => {
    const { s, dt } = await setup();
    await dt.open();
    s.hangsUp = true;
    await assert.rejects(dt.list(), (e) => e instanceof Refused && /non risponde.*hang up|non risponde.*ECONNRESET/.test(e.message));
    await assert.rejects(dt.closeTab("T1"), Refused);
    s.hangsUp = false;
    s.tabs = { toJSON: () => undefined };
    await assert.rejects(dt.list(), (e) => e instanceof Refused && /non si leggono/.test(e.message));
    await dt.release();
});

test("DevTools refuses a forward or a client that is not its own, and leaves it as it is", async () => {
    for (const [how, re] of [
        [{ forwards: "TAB tcp:9229 localabstract:chrome_devtools_remote\n" }, /inoltro/],
        [{ unix: HEAD + LISTENS + CLIENT }, /1 programma/],
        [{ unix: HEAD }, /Chrome non è aperto/],
        [{ unix: null }, /non si legge/],
    ]) {
        const { state, dt } = await setup(how);
        await assert.rejects(dt.open(), (e) => e instanceof Refused && re.test(e.message));
        await dt.release();
        assert.ok(!state.calls.some((c) => c.startsWith("forward --no-rebind") || c.startsWith("forward --remove")), state.calls.join("; "));
    }
    const { state, dt } = await setup();
    state.busy = true;
    await assert.rejects(dt.open(), /porta 9222|porta \d+/);
});

test("DevTools takes away its own forward that a killed run left, and no other", async () => {
    const line = (port) => `TAB tcp:${port} localabstract:chrome_devtools_remote\n`;
    const { s, state, dt } = await setup();
    const told = [];
    const again = (forwards) => {
        state.forwards = forwards;
        return makeDevTools({ adb: dt.adb, port: s.port, busy: async () => false, forwarded: (v) => told.push(v), left: () => true });
    };
    dt.adb = Object.assign((args) => (state.calls.push(args.join(" ")), { ok: true, out: args[0] === "shell" ? state.unix : "" }), { any: () => ({ ok: true, out: state.forwards }) });
    const mine = again(line(s.port));
    await mine.open();
    await mine.release();
    assert.deepEqual(told, [false, true, false]);
    // A forward that adb would not remove is still said to be there, so that the next command takes it away.
    const stuck = makeDevTools({ adb: Object.assign((args) => (args.includes("--remove") && told.length > 4 ? { ok: false, out: "" } : dt.adb(args)), { any: dt.adb.any }), port: s.port, busy: async () => false, forwarded: (v) => told.push(v), left: () => true });
    await stuck.open();
    await stuck.release();
    assert.deepEqual(told.slice(3), [false, true]);
    await assert.rejects(again(line(9999)).open(), /inoltro/);
});

test("a connection that is closing on the tablet is waited for, and one that stays is another program's", async () => {
    // As on the Tab 9: this program's own last connection stays in the table for a moment after it is closed.
    const { state, dt } = await setup({ unix: HEAD + LISTENS + CLIENT });
    setTimeout(() => (state.unix = HEAD + LISTENS), 300);
    await dt.open();
    assert.ok(state.made);
    await dt.release();
    state.unix = HEAD + LISTENS + CLIENT;
    await assert.rejects(dt.open(), /1 programma già collegato/);
    assert.equal(state.made, false);
});

test("DevTools closes a tab by its id and says how many clients are left on the tablet", async () => {
    const { s, state, dt } = await setup();
    await dt.open();
    await dt.closeTab("T1");
    assert.deepEqual(await dt.list(), []);
    await dt.release();
    assert.equal(dt.clients(), 0);
    state.unix = HEAD + LISTENS + CLIENT;
    assert.equal(dt.clients(), 1);
    assert.ok(s.requests.includes("/json/close/T1"));
});
