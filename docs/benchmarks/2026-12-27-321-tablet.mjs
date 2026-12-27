/*
 *  2026-12-27-321-tablet.mjs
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
 * What M18's session driver (#321, 2026-12-27-321-session.mjs) touches: adb, Chrome's DevTools on
 * the tablet, the page server and the PC's own state. No rule of the session is here.
 *
 * DevTools is reached through one `adb forward` that this program makes and removes. It talks to
 * one page's own socket and sends `Runtime.evaluate` alone: no domain is enabled, so nothing in the
 * page is instrumented, and nothing is attached once the socket is closed. The refusals are M9's
 * (2026-11-12-243-session.sh): a forward or a client that is someone else's is left as it is.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { dirname, join } from "node:path";

/** Something the driver will not go past; its message is for the operator. */
export class Refused extends Error {}
const SOCKET = "chrome_devtools_remote";

/** The tablet's DevTools socket in /proc/net/unix: whether Chrome listens on it, and its clients. Null when the table is not one. */
export function socketState(text) {
    const [head, ...lines] = text.split("\n");
    if (!/^Num +RefCount +Protocol +Flags +Type +St +Inode +Path/.test(head)) return null;
    const states = lines.map((l) => l.trim().split(/\s+/)).filter((c) => c[7] === `@${SOCKET}`).map((c) => c[5]);
    return { listens: states.includes("01"), clients: states.filter((s) => s === "03").length };
}

/** The bench page's tabs: those whose address is one of `urls`, and how many others show the page. */
export function benchTabs(list, urls) {
    const bench = list.filter((t) => t.type === "page" && /\/examples\/bench-nft\.html(\?|$)/.test(t.url ?? ""));
    const own = bench.filter((t) => urls.includes(t.url));
    return { own, other: bench.length - own.length };
}

/** When the link was last not quiet by the adb server's log: the last drop of the device, or the server's start. Null when neither is there. */
export function idleSinceMs(log, serial, nowMs) {
    const at = (line) => {
        const m = /^(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(line);
        if (!m) return null;
        const [mo, d, h, mi, s] = m.slice(1).map(Number);
        const year = new Date(nowMs).getFullYear();
        const t = new Date(year, mo - 1, d, h, mi, s).getTime();
        return t > nowMs + 86400000 ? new Date(year - 1, mo - 1, d, h, mi, s).getTime() : t;
    };
    const lines = log.split(/\r?\n/);
    const times = [];
    lines.forEach((l, i) => {
        if (/^--- adb starting/.test(l)) times.push(at(lines[i + 1] ?? ""));
        else if (/connection terminated/i.test(l) && l.includes(serial)) times.push(at(l));
    });
    const read = times.filter((t) => t !== null);
    return read.length === 0 ? null : Math.max(...read);
}

/** The PC's sleep timeout on mains, seconds, 0 for never, from `powercfg /q … STANDBYIDLE`: its last two values are mains and battery. */
export function sleepsAfterS(text) {
    const values = [...text.matchAll(/0x([0-9a-f]{8})/gi)].map((m) => parseInt(m[1], 16));
    return values.length < 2 ? null : values[values.length - 2];
}

/**
 * `adb(args)` on the named device, and `adb.any(args)` with no device: `{ ok, out }`, never a throw.
 * `adb.raw(args)`, on the device: what it prints, byte for byte, or null.
 */
export function makeAdb({ serial, bin = "adb", spawn: run = spawnSync }) {
    const any = (args, { timeout = 30000 } = {}) => {
        const r = run(bin, args, { encoding: "utf8", timeout, windowsHide: true, maxBuffer: 1 << 26 });
        return r.error ? { ok: false, out: r.error.message } : { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\r\n/g, "\n") };
    };
    const adb = (args, options) => any(["-s", serial, ...args], options);
    const raw = (args, { timeout = 60000 } = {}) => {
        const r = run(bin, ["-s", serial, ...args], { encoding: "buffer", timeout, windowsHide: true, maxBuffer: 1 << 26 });
        return r.error || r.status !== 0 ? null : r.stdout;
    };
    return Object.assign(adb, { any, raw });
}

/** GET or HEAD on this PC: `{ status, headers, body }`. */
export function request(url, { method = "GET", timeoutMs = 5000 } = {}) {
    return new Promise((ok, no) => {
        const req = http.request(url, { method, timeout: timeoutMs, agent: false }, (res) => {
            const parts = [];
            res.on("data", (d) => parts.push(d)).on("error", no).on("end", () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
        });
        req.on("timeout", () => req.destroy(new Error("timeout"))).on("error", no).end();
    });
}

/** Whether something on this PC listens on a port. */
export const listens = (port) =>
    new Promise((ok) => {
        const s = net.connect({ port, host: "127.0.0.1" });
        const end = (v) => (s.destroy(), ok(v));
        s.setTimeout(2000, () => end(false)).on("connect", () => end(true)).on("error", () => end(false));
    });

/**
 * Chrome's DevTools on the tablet. `open` before anything else, `release` after; `clients` needs neither.
 * `forwarded(true|false)` is told each time the forward is made or removed, and `left()` says whether an
 * earlier run of this program made it and never removed it: only then is one that is there taken away.
 * A closed connection of this program's own stays in the tablet's table for a quarter of a second to one
 * (seen in the trial): `leavesMs` is how long one is waited for before it is another program's.
 */
export function makeDevTools({ adb, port, timeoutMs = 10000, leavesMs = 5000, busy = () => listens(port), forwarded = () => {}, left = () => false }) {
    let ours = false;
    const sockets = () => {
        const r = adb(["shell", "cat /proc/net/unix"]);
        const s = r.ok ? socketState(r.out) : null;
        if (s === null) throw new Refused("la tabella dei collegamenti del tablet (/proc/net/unix) non si legge");
        return s;
    };
    /** Chrome may be busy, or the link may go, in the middle of an answer: a refusal, which the driver knows how to take. */
    const get = async (path) => {
        try {
            return await request(`http://127.0.0.1:${port}${path}`, { timeoutMs });
        } catch (err) {
            throw new Refused(`Chrome sul tablet non risponde (${err.message})`);
        }
    };
    return {
        sockets,
        clients: () => sockets().clients,
        async open() {
            const held = adb.any(["forward", "--list"]);
            if (!held.ok) throw new Refused("adb forward --list non riesce");
            const other = held.out.split("\n").find((l) => l.includes(` tcp:${port} `) || l.trim().endsWith(`localabstract:${SOCKET}`));
            if (other && left() && new RegExp(`^\\S+ tcp:${port} localabstract:${SOCKET}$`).test(other.trim())) {
                adb(["forward", "--remove", `tcp:${port}`]);
                forwarded(false);
            } else if (other) throw new Refused(`un altro programma tiene un inoltro verso Chrome (${other.trim()})`);
            let s = sockets();
            for (const end = Date.now() + leavesMs; s.clients > 0 && Date.now() < end; s = sockets()) await new Promise((ok) => setTimeout(ok, 200));
            if (!s.listens) throw new Refused("Chrome non è aperto sul tablet");
            if (s.clients > 0) throw new Refused(`${s.clients} programma già collegato a Chrome sul tablet: chiudi chrome://inspect sul PC`);
            if (await busy()) throw new Refused(`la porta ${port} del PC è già usata`);
            if (!adb(["forward", "--no-rebind", `tcp:${port}`, `localabstract:${SOCKET}`]).ok) throw new Refused("adb forward non riesce");
            ours = true;
            forwarded(true);
        },
        async release() {
            if (!ours) return;
            ours = false;
            if (adb(["forward", "--remove", `tcp:${port}`]).ok) forwarded(false);
        },
        async list() {
            const { status, body } = await get("/json/list");
            if (status !== 200) throw new Refused(`le schede di Chrome non si leggono (HTTP ${status})`);
            try {
                return JSON.parse(body);
            } catch {
                throw new Refused("le schede di Chrome non si leggono (la risposta è rotta)");
            }
        },
        closeTab: (id) => get(`/json/close/${id}`),
        async attach(tab) {
            const ws = new WebSocket(tab.webSocketDebuggerUrl);
            await new Promise((ok, no) => {
                const late = setTimeout(() => no(new Refused("la pagina sul tablet non risponde")), timeoutMs);
                ws.onopen = () => (clearTimeout(late), ok());
                ws.onerror = () => (clearTimeout(late), no(new Refused("la pagina sul tablet non accetta il collegamento")));
            });
            let id = 0;
            let shut = false;
            const waiting = new Map();
            ws.onmessage = ({ data }) => {
                const m = JSON.parse(data);
                waiting.get(m.id)?.(m);
                waiting.delete(m.id);
            };
            ws.onclose = () => {
                shut = true;
                for (const done of waiting.values()) done({ error: { message: "chiuso" } });
            };
            return {
                async evaluate(expression, { gesture = false } = {}) {
                    if (shut) throw new Refused("il collegamento con la pagina è chiuso");
                    const mine = ++id;
                    let late;
                    const m = await new Promise((ok) => {
                        waiting.set(mine, ok);
                        late = setTimeout(() => ok({ error: { message: "la pagina sul tablet non risponde" } }), timeoutMs);
                        ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, returnByValue: true, userGesture: gesture } }));
                    });
                    clearTimeout(late);
                    if (m.error) throw new Refused(m.error.message);
                    const thrown = m.result.exceptionDetails;
                    if (thrown) throw new Error(`nella pagina: ${thrown.exception?.description ?? thrown.text}`);
                    return m.result.result.value;
                },
                close() {
                    shut = true;
                    ws.close();
                },
            };
        },
    };
}

/** The page server M9 used, on this PC alone, serving `dir`; `stop` ends it and what it started. */
export function startServer({ dir, port }) {
    // npm's own npx beside the node that runs this, so that no shell stands in between.
    const npx = ["node_modules", "../lib/node_modules"].map((d) => join(dirname(process.execPath), d, "npm/bin/npx-cli.js")).find((f) => existsSync(f));
    if (!npx) throw new Refused("npx non si trova accanto a node");
    const child = spawn(process.execPath, [npx, "--yes", "http-server@14.1.1", "-a", "127.0.0.1", "-p", String(port), "-s", "-c-1"], { cwd: dir, stdio: "ignore", windowsHide: true, detached: process.platform !== "win32" });
    return {
        stop() {
            if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
            else process.kill(-child.pid);
        },
    };
}

/** Holds a port for as long as this program runs, so that a second driver finds it taken. */
export const holdPort = (port) =>
    new Promise((ok) => {
        const s = net.createServer();
        s.on("error", () => ok(null)).listen(port, "127.0.0.1", () => ok(() => s.close()));
    });
