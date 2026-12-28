/*
 *  2026-12-27-321-session.mjs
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
 * M18's session driver (#321): one command, and nobody at the tablet. The rules it applies are
 * those of docs/benchmarks/2026-12-27-321-registration.md, "The session"; the runs, their order and
 * their addresses are 2026-12-27-321-session-table.json's. It is started by
 * 2026-12-27-321-session.sh, which finds the pinned node:
 *
 *     bash docs/benchmarks/2026-12-27-321-session.sh <output folder> [preflight|prova|stato] [--dry-run] [--serve <checkout>]
 *
 * With no word it makes the counted runs that are left in the current block, one after the other,
 * and stops by itself at the block's end or at the first thing it cannot go past, with one line in
 * Italian. The same command goes on from there.
 *
 * One attempt at a run:
 *   1. the checks, the page opened and ready: whatever is refused here spends no run;
 *   2. `opened` in the attempt's journal, the link monitor begun, the clip's hash, the address;
 *   3. Start through DevTools (`start`), and DevTools detached while the warm-up loop plays
 *      (`detached`): nothing is attached during the counted loops;
 *   4. five loops and ten seconds later DevTools again: the page says `done` (`done`), and the
 *      monitor ends;
 *   5. Download (`asked`, with what was already in the tablet's folder), the export copied and its
 *      hash compared (`pulled`), the clip's hash again, the run check: `valid`, or `failed` and why.
 *
 * The journal, `<export>.steps.txt`, is what the next command reads. An attempt interrupted before
 * `detached` is spent. **From `detached` on it never is for a trouble of the cable, of Chrome or of
 * this PC**, a link that dropped before `done` apart, which V7 fails: the driver tries again for a minute, then stops with the page open, and the next
 * command takes the attempt up where its journal ends. Only its page spends it (gone, reloaded, not
 * over) or the run check. A run has two attempts, the second one's files named `-again`. Nothing on
 * the PC is moved, renamed, overwritten or deleted.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { monitorBegin, monitorEnd } from "./2026-11-11-243-link-monitor.mjs";
import { AGAIN, CLIP_SHA256, checkRun, report } from "./2026-12-27-321-run-check.mjs";
import { Refused, benchTabs, holdPort, idleSinceMs, listens, makeAdb, makeDevTools, request, sleepsAfterS, startServer } from "./2026-12-27-321-tablet.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FORMS = { counted: "counted", preflight: "preflight", prova: "trial" };
/** After the last loop's end by the clip's duration, before DevTools is attached again. */
const MARGIN_S = 10;
/** Around a run: the page's loading, the checks, the export. The trial's two runs took 15 and about 6 before. */
const AROUND_S = 25;
const LEAST_BATTERY = 20;
/** Where the driver puts its own exports on the tablet once they are pulled and their hashes agree. */
const ASIDE = "/sdcard/Download/webarkit-m18";
const DOWNLOADS = "/sdcard/Download";
/**
 * The names the bench page can give a tracking export made under `label`: its own `deviceSlug()` and
 * the time in milliseconds. The tablet's download folder is shared, and these names go into commands
 * for its shell: with letters, digits and hyphens alone, none can say anything to it.
 */
export const pageNames = (label) => new RegExp(`^bench-nft-tracking-${label.replace(/[^a-z0-9-]+/gi, "-")}-\\d+\\.json$`);
/** What is held from the pre-flight to the last export, besides the serving checkout's head. */
const FROZEN_SCRIPTS = [
    ...["analysis.mjs", "judge.json", "readings.mjs", "rule.mjs", "run-check.mjs", "session-table.json", "session.mjs", "session.sh", "tablet.mjs"].map((f) => `2026-12-27-321-${f}`),
    "2026-11-11-243-link-monitor.mjs",
    "2026-11-11-243-run-check.mjs",
];
const ON = "Poi ridai lo stesso comando.";
const KEPT = `Il run è salvo: non chiudere la pagina sul tablet. ${ON}`;
/** The journal's words after which an attempt is taken up again, and not made again. */
const KEEPS = ["detached", "done", "asked", "pulled"];
/** How long the page is looked for once its run is over, seconds, and how often. */
const REACH_S = 60;
const REACH_EVERY_S = 5;
/** How many times in a row the link may drop while the driver waits for it to be quiet. */
const DROPS = 3;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/** The session cannot go on: what happened and what to do, in one line for the operator. */
export class Stop extends Error {
    constructor(what, todo = ON) {
        super(`STOP: ${what}. ${todo}`.replace(/\s*\n\s*/g, " "));
    }
}
/** The attempt is spent, after its Start. */
class Failed extends Error {}

/** What the driver runs in the page, each a function of the page's own globals. */
const PAGE = {
    look() {
        const $ = (id) => document.getElementById(id);
        const v = $("video");
        // While the page loads, its elements are not there yet.
        if (!v) return { url: location.href, status: null, error: "", playing: false };
        return {
            url: location.href,
            origin: performance.timeOrigin,
            status: $("status") ? $("status").textContent : null,
            error: $("error") ? $("error").textContent : "",
            visible: document.visibilityState === "visible",
            focus: document.hasFocus(),
            playing: !v.paused && v.currentTime > 0,
            at: v.currentTime,
            now: performance.now(),
        };
    },
    start(label) {
        document.getElementById("deviceLabel").value = label;
        document.getElementById("start").click();
        return performance.now();
    },
    download() {
        document.getElementById("download").click();
        return null;
    },
};
const call = (page, name, args = [], options) => page.evaluate(`({ ${PAGE[name].toString()} }).${name}(...${JSON.stringify(args)})`, options);

/** The minutes a list of runs takes: five loops, the idle and what is done around them. */
export const minutesOf = (table, rows) => rows.reduce((s, r) => s + 5 * table.clips[r.clip].durationS + table.idleSeconds + AROUND_S, 0) / 60;

/**
 * The driver of one form's runs (`counted`, `preflight` or `trial`), its hands given in `io`: see
 * `realIo` below for each. `run` does what is left of a block, `status` and `dry` only print.
 */
export function makeDriver({ table, form, out, io }) {
    const rows = table[form];
    const urls = [...table.counted, ...table.preflight, ...table.trial].map((r) => r.url);
    const { adb, dt } = io;
    const dirOf = (f) => join(out, f);
    const stemOf = (r, attempt, f = form) => join(dirOf(f), r.exportName + (attempt === 2 ? AGAIN : ""));
    const name = (r) => `run ${r.run} (${r.clip}, ${r.arm})`;
    const shell = (command) => adb(["shell", command]);
    const about = (rs) => `circa ${Math.round(minutesOf(table, rs))} min`;

    // The journals.
    const write = (stem, word) => {
        appendFileSync(`${stem}.steps.txt`, `${iso(io.now())} ${word.replace(/\s*\n\s*/g, " ")}\n`);
        io.note(`${basename(stem)}: ${word}`);
    };
    const journal = (stem) =>
        !existsSync(`${stem}.steps.txt`)
            ? []
            : readFileSync(`${stem}.steps.txt`, "utf8")
                  .trimEnd()
                  .split("\n")
                  .map((l) => {
                      const text = l.slice(l.indexOf(" ") + 1);
                      return { at: Date.parse(l.slice(0, l.indexOf(" "))), text, word: text.split(/[ :]/)[0] };
                  });
    const read = (stem) => journal(stem).at(-1) ?? null;
    /** What the journal says after one of its words. */
    const told = (stem, word) => journal(stem).find((l) => l.word === word)?.text.slice(word.length + 1);
    const stands = (r, f = form) => [1, 2].some((a) => read(stemOf(r, a, f))?.word === "valid");
    /** Another form's run that is still to be collected: its page may be playing, and opening one of ours would close it. */
    const elsewhere = () => {
        for (const [word, f] of Object.entries(FORMS))
            for (const row of f === form ? [] : table[f])
                if ([1, 2].some((a) => KEEPS.includes(read(stemOf(row, a, f))?.word)))
                    throw new Stop(`il ${name(row)} è ancora da raccogliere`, `Da' prima il comando ${word === "counted" ? "senza altre parole" : `con «${word}»`}, e non chiudere la pagina sul tablet.`);
    };
    /** What comes next: `{ row, attempt, resume }`, `{ row, spent }` when a run has failed twice, or null when all is done. */
    function next() {
        for (const row of rows) {
            if (stands(row)) continue;
            for (const attempt of [1, 2]) {
                const s = read(stemOf(row, attempt));
                if (s === null) return { row, attempt, resume: false };
                if (KEEPS.includes(s.word)) return { row, attempt, resume: true };
                if (s.word !== "failed") return { row, attempt, broken: s.word };
            }
            return { row, spent: read(stemOf(row, 2)).text };
        }
        return null;
    }

    // What is checked before a run.
    const device = () => {
        const list = adb.any(["devices", "-l"]);
        const line = list.out.split("\n").find((l) => l.startsWith(table.device.serial));
        if (!list.ok || !line) throw new Stop("il tablet non è collegato", `Collega il cavo e sbloccalo. ${ON}`);
        if (/\bunauthorized\b/.test(line)) throw new Stop("il tablet non è autorizzato per questo PC", `Accetta la richiesta sullo schermo del tablet. ${ON}`);
        if (!/^\S+\s+device\b/.test(line) || !line.includes(`model:${table.device.model} `)) throw new Stop("il tablet non è collegato come dovrebbe", `Stacca e riattacca il cavo. ${ON}`);
    };
    const tunnel = () => {
        const map = `tcp:${table.port} tcp:${table.port}`;
        const there = () => adb(["reverse", "--list"]).out.includes(map);
        if (there()) return;
        adb(["reverse", `tcp:${table.port}`, `tcp:${table.port}`]);
        if (!there()) throw new Stop("il tunnel verso il tablet non si apre", `Stacca e riattacca il cavo. ${ON}`);
        io.note("adb reverse made");
    };
    const screen = () => {
        const r = shell(
            "echo stay=$(settings get global stay_on_while_plugged_in); echo low=$(settings get global low_power); dumpsys battery | sed -n 's/^ *level: /level=/p; s/^ *USB powered: /usb=/p; s/^ *temperature: /temperature=/p'; dumpsys power | grep -m1 -o 'mWakefulness=[A-Za-z]*'; dumpsys window | grep -m1 -o 'isKeyguardShowing=[a-z]*'",
        );
        const got = Object.fromEntries(r.out.split("\n").map((l) => l.split("=")).filter((p) => p.length === 2));
        io.note(`tablet: ${r.out.trim().split("\n").join(", ")}`);
        if (!r.ok || got.mWakefulness === undefined || got.isKeyguardShowing === undefined) throw new Stop("lo stato dello schermo del tablet non si legge", "Dillo all'agente.");
        if (got.isKeyguardShowing === "true") throw new Stop("il tablet è bloccato", `Sbloccalo. ${ON}`);
        if (got.mWakefulness !== "Awake") throw new Stop("lo schermo del tablet è spento", `Accendilo e sblocca il tablet. ${ON}`);
        if (!(Number(got.stay) & 2)) throw new Stop("lo schermo del tablet si spegne anche mentre è collegato al PC", `Accendi «Rimani attivo» in Impostazioni, Opzioni sviluppatore. ${ON}`);
        if (got.low !== "0" && got.low !== "null") throw new Stop("il risparmio energetico del tablet è acceso", `Spegnilo. ${ON}`);
        if (Number(got.level) < LEAST_BATTERY) throw new Stop(`la batteria del tablet è al ${got.level}%`, `Caricalo fino almeno al ${LEAST_BATTERY}%. ${ON}`);
    };
    const checkout = () => {
        const c = io.checkout();
        if (!c.preflight.ok) throw new Stop(`la cartella che serve la pagina non è in ordine (check:provenance: ${c.preflight.text})`, "Dillo all'agente.");
        return c;
    };
    /** The freeze: written by the pre-flight or the trial when there is none, and compared before every run. */
    const freeze = (c) => {
        const at = join(out, "freeze.json");
        const chrome = /versionName=(\S+)/.exec(shell("dumpsys package com.android.chrome").out)?.[1] ?? null;
        if (chrome === null) throw new Stop("la versione di Chrome sul tablet non si legge", "Dillo all'agente.");
        const android = shell("getprop ro.build.fingerprint");
        if (!android.ok || android.out.trim() === "") throw new Stop("la versione di Android sul tablet non si legge", ON);
        const now = { head: c.head, bundle: c.bundle, manifest: sha256(c.manifest), node: io.node, chrome, android: android.out.trim(), scripts: io.scripts() };
        if (!existsSync(at)) {
            if (form === "counted") throw new Stop("non c'è ancora un freeze: i run contati vengono dopo il pre-flight", "Dillo all'agente.");
            const manifest = join(out, "provenance.json");
            // There already when the driver was killed between the two files.
            if (!existsSync(manifest)) writeFileSync(manifest, c.manifest, { flag: "wx" });
            else if (!readFileSync(manifest).equals(c.manifest)) throw new Stop("nella cartella di uscita c'è il provenance.json di un'altra build", "Dillo all'agente.");
            writeFileSync(at, `${JSON.stringify({ madeAt: iso(io.now()), ...now }, null, 2)}\n`, { flag: "wx" });
            return;
        }
        const held = JSON.parse(readFileSync(at, "utf8"));
        for (const [k, v] of Object.entries(now))
            if (JSON.stringify(held[k]) !== JSON.stringify(v)) throw new Stop(`è cambiato qualcosa dal freeze: ${k}${typeof v === "string" ? `, da ${held[k]} a ${v}` : ""}`, "Dillo all'agente.");
    };
    const server = async (c) => {
        let s = await io.server.probe();
        if (s.up && !serving && !shared) {
            shared = true;
            io.say("Il server della pagina era già acceso: lo uso, e lo lascio acceso.");
        }
        if (!s.up) {
            io.say("Avvio il server della pagina.");
            await io.server.start();
            serving = true;
            s = await io.server.probe();
        }
        if (!s.up) throw new Stop("il server della pagina non parte", "Dillo all'agente.");
        if (!s.noStore) throw new Stop(`il server sulla porta ${table.port} non manda no-store`, `Chiudi quel server. ${ON}`);
        if (s.manifest !== sha256(c.manifest)) throw new Stop(`il server sulla porta ${table.port} serve un'altra cartella`, `Chiudi quel server. ${ON}`);
    };
    /** Waits until the link has been quiet for long enough; one that drops meanwhile is waited for again. */
    const quiet = async () => {
        for (let k = 0; k <= DROPS; k++) {
            const since = io.quietSince();
            if (since === null) throw new Stop("il registro di adb non si legge", "Dillo all'agente.");
            const wait = since + table.quietMinutes * 60000 - io.now();
            if (wait <= 0) return;
            if (k === DROPS) break;
            io.say(`Il collegamento è di poco fa: attendo ${Math.ceil(wait / 60000)} min.`);
            await io.sleep(wait);
        }
        throw new Stop("il collegamento con il tablet continua a cadere", `Cambia cavo o porta USB. ${ON}`);
    };
    /** Two minutes since the last thing that any run did. */
    const idle = async () => {
        const ends = Object.values(FORMS)
            .filter((f) => existsSync(dirOf(f)))
            .flatMap((f) => readdirSync(dirOf(f)).filter((x) => x.endsWith(".steps.txt")).map((x) => read(join(dirOf(f), x.replace(/\.steps\.txt$/, ""))).at));
        const wait = Math.max(0, ...ends) + table.idleSeconds * 1000 - io.now();
        if (wait > 0) await io.sleep(wait);
    };

    // The page on the tablet.
    let page = null;
    let tab = null;
    let serving = false;
    let shared = false;
    let settled = false;
    const detach = async () => {
        page?.close();
        page = null;
        await dt.release();
    };
    /** Closes the run's own tab, as well as it can; it is looked for by its address when it was not attached to. */
    const closeOwn = async (url = null) => {
        try {
            if (tab !== null || url !== null) {
                if (page === null) await dt.open();
                for (const t of tab !== null ? [tab] : await ownTabs(url)) await dt.closeTab(t.id);
            }
        } catch (err) {
            io.note(`the run's tab was not closed: ${err.message}`);
        }
        tab = null;
        await detach();
    };
    const until = async (what, seconds, step = 0.5) => {
        for (const end = io.now() + seconds * 1000; ; ) {
            const got = await what();
            if (got) return got;
            if (io.now() >= end) return null;
            await io.sleep(step * 1000);
        }
    };
    const ownTabs = async (url) => benchTabs(await dt.list(), [url]).own;
    /** Chrome started if it is not, with the tabs it brings back: they are looked at like any other. */
    const front = () => shell("am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER com.android.chrome");
    const wake = async () => {
        if (dt.sockets().listens) return true;
        io.note("Chrome was closed: started");
        front();
        if (!(await until(() => dt.sockets().listens, 20))) return false;
        await io.sleep(5000);
        return true;
    };
    /** Chrome's tabs, before a run. In the trial Chrome once gave no answer in ten seconds, for a reason not found: it is brought to the front and asked again. */
    const answered = async () => {
        let why = null;
        const list = await until(
            async () => {
                try {
                    await dt.open();
                    return await dt.list();
                } catch (err) {
                    if (!(err instanceof Refused)) throw err;
                    why = err;
                    io.note(`Chrome is not reached: ${err.message}`);
                    await dt.release();
                    front();
                    return null;
                }
            },
            REACH_S,
            REACH_EVERY_S,
        );
        if (list === null) throw why;
        return list;
    };
    const closeLeft = async () => {
        const { own, other } = benchTabs(await answered(), urls);
        if (other > 0) throw new Stop("sul tablet una pagina del banco che non è di questa sessione è aperta", `Chiudila. ${ON}`);
        for (const t of own) await dt.closeTab(t.id);
        if (own.length > 0 && !(await until(async () => benchTabs(await dt.list(), urls).own.length === 0, 10))) throw new Stop("una pagina del banco sul tablet non si chiude", `Chiudila. ${ON}`);
        await dt.release();
    };
    async function openPage(row) {
        if (!(await wake())) throw new Stop("Chrome non si apre sul tablet", `Aprilo a mano. ${ON}`);
        for (const last of [false, true]) {
            await closeLeft();
            if (!shell(`am start -a android.intent.action.VIEW -d '${row.url}' com.android.chrome`).ok) throw new Stop("la pagina non si apre sul tablet", `Stacca e riattacca il cavo. ${ON}`);
            if (!(await until(() => dt.sockets().listens, 20))) throw new Stop("Chrome non si apre sul tablet", `Aprilo a mano. ${ON}`);
            await dt.open();
            const tabs = await until(async () => ((await ownTabs(row.url)).length > 0 ? ownTabs(row.url) : null), 20);
            if (tabs?.length !== 1) {
                io.note(`${tabs?.length ?? 0} tabs with the run's address`);
                await detach();
                if (!last) continue;
                throw new Stop("la pagina del banco non si trova fra le schede di Chrome", `Riavvia Chrome sul tablet. ${ON}`);
            }
            tab = tabs[0];
            page = await dt.attach(tab);
            const seen = await until(async () => {
                try {
                    const l = await call(page, "look");
                    return l.status === "ready" || l.status === "failed" ? l : null;
                } catch (err) {
                    // Chrome changes the page's context as it loads: a look that falls there is made again.
                    if (!(err instanceof Refused)) throw err;
                    io.note(`the page is not there yet: ${err.message}`);
                    return null;
                }
            }, 60);
            if (seen?.status === "failed") throw new Stop(`la pagina del banco dà un errore: ${seen.error}`, "Dillo all'agente.");
            if (seen !== null) {
                if (!seen.visible) throw new Stop("la pagina non è in primo piano sul tablet", `Chiudi quello che la copre. ${ON}`);
                io.note(`page ready, focus ${seen.focus}`);
                return seen;
            }
            await closeOwn();
            if (last) throw new Stop("la pagina sul tablet non è pronta dopo due aperture", `Riavvia Chrome sul tablet. ${ON}`);
            io.note("the page was not ready after 60 s: opened again");
        }
    }

    // One attempt.
    const clipLine = (stem, file) => appendFileSync(`${stem}.clip.txt`, `${iso(io.now())} ${io.clipHash(file)} examples/videos/${file}\n`);
    const has = (path, re) => existsSync(path) && re.test(readFileSync(path, "utf8"));
    async function play(row, stem, before) {
        const D = table.clips[row.clip].durationS;
        write(stem, "opened");
        io.monitor.begin(`${stem}.link.txt`);
        clipLine(stem, table.clips[row.clip].file);
        writeFileSync(`${stem}.url.txt`, `${row.url}\n`, { flag: "wx" });
        const pressed = io.now();
        write(stem, "start");
        await call(page, "start", [table.device.label], { gesture: true });
        const seen = await until(async () => {
            const l = await call(page, "look");
            return l.playing || l.status === "failed" || l.error ? l : null;
        }, 30, 0.25);
        if (!seen?.playing) throw new Failed(seen ? `the page refused to start: ${seen.error}` : "the clip did not play within 30 s of Start");
        const looked = io.now();
        await detach();
        if (!(await until(() => dt.clients() === 0, 3, 0.25))) throw new Failed("DevTools was still attached to the page after it was closed");
        // The warm-up loop cannot end before the clip's duration has passed since Start.
        if (io.now() - pressed > (D - 1) * 1000) throw new Failed("DevTools was detached too late: the counted loops may have begun");
        // The page's own clock says later whether it is still the same page.
        write(stem, `detached ${before.origin}`);
        await io.sleep(looked + (5 * D - seen.at + MARGIN_S) * 1000 - io.now());
    }
    /** An attempt taken up again: nothing is sent to the tablet while its counted loops may still play. */
    async function over({ row, attempt: n }) {
        const s = read(stemOf(row, n));
        const wait = s.at + (5 * table.clips[row.clip].durationS + MARGIN_S) * 1000 - io.now();
        if (s.word !== "detached" || wait <= 0) return;
        io.say(`Il ${name(row)} sta ancora girando: lo lascio finire.`);
        await io.sleep(wait);
    }

    /** The run's page, attached to and looked at, once its run is over: `{ look }`, or `{ gone: true }`. */
    async function reach(row) {
        let why = "";
        const got = await until(
            async () => {
                try {
                    await wake();
                    await dt.open();
                    const [found] = await ownTabs(row.url);
                    if (!found) return { gone: true };
                    page = await dt.attach(found);
                    tab = found;
                    return { look: await call(page, "look") };
                } catch (err) {
                    if (!(err instanceof Refused)) throw err;
                    why = err.message;
                    io.note(`the run's page is not reached: ${why}`);
                    await detach();
                    return null;
                }
            },
            REACH_S,
            REACH_EVERY_S,
        );
        if (got !== null) return got;
        tab = null;
        // When it is the cable, the check of the cable says it better.
        device();
        throw new Refused(why);
    }
    const own = pageNames(table.device.label);
    /** The page's exports in the tablet's downloads. Any other name is ignored: whoever wrote it, it was not the page. */
    const downloads = () => {
        const r = shell(`ls ${DOWNLOADS}/bench-nft-tracking-*.json 2>/dev/null || true`);
        if (!r.ok) throw new Refused("i Download del tablet non si leggono");
        const inside = `${DOWNLOADS}/`;
        return r.out
            .split("\n")
            .map((p) => p.trim())
            .filter((p) => p.startsWith(inside))
            .map((p) => p.slice(inside.length))
            .filter((f) => own.test(f));
    };
    const hashOf = (path) => /^[0-9a-f]{64}/.exec(shell(`sha256sum '${path}'`).out)?.[0] ?? null;
    /** The export on this PC: Download pressed, unless the export has landed since it was; copied, and its hash compared. */
    async function pull(row, stem) {
        const landed = () => {
            const had = JSON.parse(told(stem, "asked"));
            return downloads().find((f) => !had.includes(f)) ?? null;
        };
        // Asked for by an earlier command and landed since: the page is not needed any more.
        let file = read(stem).word === "asked" ? landed() : null;
        if (file === null) {
            const { gone, look } = await reach(row);
            if (gone) throw new Failed("the run's page is gone, and its export with it");
            if (String(look.origin) !== told(stem, "detached")) throw new Failed("the page was reloaded under the run");
            if (look.status !== "done") throw new Failed(`the run was not over ${MARGIN_S} s after its last loop: ${look.status}${look.error ? `, ${look.error}` : ""}`);
            if (read(stem).word === "detached") write(stem, "done");
        }
        endMonitor(stem);
        if (read(stem).word !== "asked") write(stem, `asked ${JSON.stringify(downloads())}`);
        for (let press = 0; press < 2 && file === null; press++) {
            await call(page, "download", [], { gesture: true });
            file = await until(landed, 15, 1);
        }
        if (file === null) throw new Stop(`l'esportazione del ${name(row)} non è arrivata nei Download del tablet`, `Se Chrome chiede qualcosa, tocca Scarica o Consenti. ${KEPT}`);
        const from = `${DOWNLOADS}/${file}`;
        const whole = await until(async () => {
            const h = hashOf(from);
            await io.sleep(1000);
            return h !== null && h === hashOf(from) ? h : null;
        }, 30);
        const here = `${stem}.json`;
        const uncopied = () => new Stop(`l'esportazione del ${name(row)} non si copia dal tablet`, `Stacca e riattacca il cavo. ${KEPT}`);
        if (whole === null) throw uncopied();
        // Written and not yet in the journal: the driver was killed between the two.
        if (existsSync(here)) {
            if (sha256(readFileSync(here)) !== whole) throw new Failed("the export's file is already there, and is not the tablet's");
        } else {
            let bytes = null;
            for (let k = 0; k < 3 && bytes === null; k++) {
                const got = adb.raw(["exec-out", `cat '${from}'`]);
                if (got !== null && sha256(got) === whole) bytes = got;
                else io.note(`copy ${k + 1} of ${file} is not the tablet's`);
            }
            if (bytes === null) throw uncopied();
            writeFileSync(here, bytes, { flag: "wx" });
        }
        write(stem, `pulled ${file} ${whole}`);
    }
    const endMonitor = (stem) => {
        if (!has(`${stem}.link.txt`, /^## end /m)) io.monitor.end(`${stem}.link.txt`);
    };
    /** From `pulled` to the verdict, each thing once, whoever began it. */
    async function verdict(row, stem) {
        const [file, whole] = told(stem, "pulled").split(" ");
        if (!own.test(file)) throw new Stop(`il diario del ${name(row)} ha un nome di file che la pagina non scrive`, "Dillo all'agente.");
        const bytes = readFileSync(`${stem}.json`);
        if (sha256(bytes) !== whole) throw new Stop(`l'esportazione del ${name(row)} sul PC non è più quella copiata dal tablet`, "Dillo all'agente.");
        if (!has(`${stem}.clip.txt`, /\n.*\n/)) clipLine(stem, table.clips[row.clip].file);
        await closeOwn(row.url);
        const [from, to] = [`${DOWNLOADS}/${file}`, `${ASIDE}/${file}`];
        if (hashOf(from) === whole) shell(`mkdir -p ${ASIDE} && mv -n '${from}' '${to}'`);
        if (hashOf(to) !== whole) io.note(`${file} is still in Download on the tablet`);
        let e;
        try {
            e = JSON.parse(bytes);
        } catch (err) {
            throw new Failed(`the export is not JSON: ${err.message}`);
        }
        const { ok, lines } = report(checkRun({ e, exportPath: `${stem}.json`, freeze: JSON.parse(readFileSync(join(out, "provenance.json"), "utf8")), form }));
        if (!existsSync(`${stem}.check.txt`)) writeFileSync(`${stem}.check.txt`, `${lines.join("\n")}\n`, { flag: "wx" });
        if (!ok) throw new Failed(`${lines.at(-1)}: ${lines.filter((l) => l.startsWith("  - ")).map((l) => l.slice(4)).join("; ")}`);
        write(stem, "valid");
    }

    /** What the operator reads of a failure; the journal has it in full. */
    const italian = (why) =>
        [
            [/^the page refused to start: (.*)/s, "la pagina non è partita: $1"],
            [/^the page was reloaded.*/s, "la pagina si è ricaricata"],
            [/^the run was not over .*?: (.*)/s, "il run non è finito in tempo (stato della pagina: $1)"],
            [/^run check: FAIL \((.*?)\).*/s, "l'esportazione non supera $1"],
            [/^the run's page is gone.*/s, "la pagina del run non c'è più"],
            [/^interrupted after .*/s, "era stato interrotto all'inizio"],
        ].reduce((s, [re, to]) => s.replace(re, to), why);

    async function attempt({ row, attempt: n, resume }) {
        const stem = stemOf(row, n);
        try {
            if (!resume) {
                let before;
                try {
                    before = await openPage(row);
                } catch (err) {
                    if (err instanceof Stop || err instanceof Refused) await closeOwn();
                    if (err instanceof Refused) throw new Stop(`Chrome sul tablet non si raggiunge: ${err.message}`);
                    throw err;
                }
                io.say(`${name(row)}${n === 2 ? ", secondo tentativo" : ""}: parte.`);
                await play(row, stem, before);
            }
            if (read(stem).word !== "pulled") await pull(row, stem);
            await verdict(row, stem);
            return true;
        } catch (err) {
            if (!(err instanceof Failed) && !(err instanceof Refused)) throw err;
            if (err instanceof Refused && KEEPS.includes(read(stem)?.word)) throw new Stop(`Chrome sul tablet non si raggiunge: ${err.message}`, KEPT);
            write(stem, `failed: ${err.message}`);
            await closeOwn();
            io.say(`${name(row)}: non valido, ${italian(err.message)}.${n === 1 ? " Lo rifaccio una volta." : ""}`);
            return false;
        }
    }

    const left = (block) => rows.filter((r) => r.block === block && !stands(r));
    async function session() {
        elsewhere();
        let block = null;
        for (;;) {
            const n = next();
            if (n === null || (block !== null && n.row.block !== block)) {
                const all = `Tutti i ${rows.length} run sono fatti.`;
                const made = rows.filter((r) => r.block === block).length;
                const done = block === null ? "" : `Blocco ${block} finito: ${made} run ${made === 1 ? "valido" : "validi"}. `;
                io.say(n === null ? done + all : `${done}Il prossimo è ${n.row.block}, ${about(left(n.row.block))}: ridai lo stesso comando quando vuoi.`);
                return;
            }
            if (n.spent) throw new Stop(`il ${name(n.row)} è fallito due volte (${italian(n.spent.replace(/^failed: /, ""))})`, "La sessione si ferma: dillo all'agente.");
            if (n.broken) {
                write(stemOf(n.row, n.attempt), `failed: interrupted after "${n.broken}"`);
                continue;
            }
            const first = block === null;
            block = n.row.block;
            if (first) {
                const s = io.pcSleepsAfterS();
                if (s > 0 && s < 60 * minutesOf(table, left(block))) throw new Stop(`il PC va in sospensione dopo ${Math.round(s / 60)} min`, `Spegni la sospensione in Impostazioni, Alimentazione. ${ON}`);
                io.say(`Blocco ${block}: ${left(block).length} run da fare, ${about(left(block))}. Non toccare il tablet.`);
            }
            if (form === "counted" && !table.preflight.every((r) => stands(r, "preflight"))) throw new Stop("il pre-flight non è finito: i run contati vengono dopo", "Dillo all'agente.");
            if (n.resume) await over(n);
            device();
            if (!n.resume) await idle();
            const c = checkout();
            await server(c);
            if (!n.resume && !settled) {
                await quiet();
                settled = true;
            }
            device();
            tunnel();
            freeze(c);
            screen();
            const { file } = table.clips[n.row.clip];
            if (io.clipHash(file) !== CLIP_SHA256[file]) throw new Stop(`la clip ${file} sul PC non è quella registrata`, "Dillo all'agente.");
            mkdirSync(dirOf(form), { recursive: true });
            if (await attempt(n)) {
                const todo = left(block);
                io.say(`${name(n.row)}: valido.${todo.length > 0 ? ` Ne restano ${todo.length} nel blocco, ${about(todo)}.` : ""}`);
            }
        }
    }

    const tidy = async () => {
        await detach();
        if (serving) io.server.stop();
        serving = false;
    };
    return {
        tidy,
        /** The runs left in the block: 0 when it is finished, 1 when the driver stopped and said why. */
        async run() {
            mkdirSync(out, { recursive: true });
            const letGo = await io.hold();
            try {
                if (letGo === null) throw new Stop("il comando è già in corso in un'altra finestra", "Lascia lavorare quella.");
                await session();
                return 0;
            } catch (err) {
                if (!(err instanceof Stop)) throw err;
                io.say(err.message);
                return 1;
            } finally {
                await tidy();
                letGo?.();
            }
        },
        async status() {
            const busy = await io.running();
            if (busy) io.say("Una sessione è in corso in un'altra finestra: lasciala lavorare.");
            for (const block of [...new Set(rows.map((r) => r.block))]) {
                const of = rows.filter((r) => r.block === block);
                const todo = left(block);
                io.say(`${block}: ${of.length - todo.length} di ${of.length} run validi${todo.length > 0 ? `; restano ${about(todo)}` : ""}.`);
            }
            const n = next();
            if (busy) return;
            if (n === null) io.say("Non resta niente da fare.");
            else if (n.spent) io.say(`Il ${name(n.row)} è fallito due volte: dillo all'agente.`);
            else io.say(`Prossimo: ${name(n.row)}${n.resume ? ", solo da raccogliere" : n.attempt === 2 || n.broken ? ", secondo tentativo" : ""}. Per andare avanti, ridai il comando.`);
        },
        dry() {
            const n = next();
            if (n === null || n.spent) return this.status();
            const todo = left(n.row.block);
            io.say(`Blocco ${n.row.block}: farei questi ${todo.length} run, ${about(todo)}, con ${table.idleSeconds} s di riposo fra l'uno e l'altro.`);
            for (const r of todo) io.say(`  ${name(r)}: ${r.url}`);
            io.say("Prima di ogni run controllerei: cartella servita e freeze, server, tablet, tunnel, schermo, clip, schede di Chrome.");
        },
    };
}

// =============================================================================================
// The real hands, and the command.
// =============================================================================================

export function realIo({ table, serve, out }) {
    const log = join(out, "session.log");
    let logging = true;
    const note = (s) => logging && existsSync(out) && appendFileSync(log, `${iso(Date.now())} ${s}\n`);
    const adb = makeAdb({ serial: table.device.serial });
    const adbLog = join(process.env.TEMP ?? process.env.TMP ?? tmpdir(), "adb.log");
    const base = `http://127.0.0.1:${table.port}`;
    let served = null;
    const probe = async () => {
        try {
            const h = await request(`${base}/examples/js/bench-metrics.mjs`, { method: "HEAD" });
            const m = await request(`${base}/examples/dist/provenance.json`);
            return { up: true, noStore: h.status === 200 && /no-store/.test(h.headers["cache-control"] ?? ""), manifest: sha256(m.body) };
        } catch {
            return { up: false };
        }
    };
    const git = (...args) => spawnSync("git", ["-C", serve, ...args], { encoding: "utf8", windowsHide: true }).stdout?.trim();
    return {
        node: process.version,
        now: Date.now,
        sleep: (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms))),
        note,
        say: (s) => {
            process.stdout.write(`${s}\n`);
            note(s);
        },
        /** `stato` and `--dry-run` write nothing. */
        mute: () => (logging = false),
        adb,
        dt: makeDevTools({
            adb,
            port: table.devtoolsPort,
            forwarded: (on) => note(`forward ${on ? "made" : "removed"}`),
            left: () => existsSync(log) && readFileSync(log, "utf8").split("\n").filter((l) => /^\S+ forward (made|removed)$/.test(l)).at(-1)?.endsWith("made") === true,
        }),
        monitor: { begin: (p) => monitorBegin(p, { adbLog }), end: (p) => monitorEnd(p, { adbLog }) },
        quietSince: () => (existsSync(adbLog) ? idleSinceMs(readFileSync(adbLog, "utf8"), table.device.serial, Date.now()) : null),
        hold: () => holdPort(table.lockPort),
        running: () => listens(table.lockPort),
        pcSleepsAfterS: () => (process.platform === "win32" ? sleepsAfterS(spawnSync("powercfg", ["/q", "SCHEME_CURRENT", "SUB_SLEEP", "STANDBYIDLE"], { encoding: "latin1", windowsHide: true }).stdout ?? "") : 0) ?? 0,
        scripts: () => Object.fromEntries(FROZEN_SCRIPTS.map((f) => [f, sha256(readFileSync(join(HERE, f)))])),
        checkout() {
            const p = spawnSync(process.execPath, ["scripts/provenance-preflight.mjs"], { cwd: serve, encoding: "utf8", windowsHide: true });
            const read = (f) => (existsSync(join(serve, f)) ? readFileSync(join(serve, f)) : Buffer.alloc(0));
            return { head: git("rev-parse", "HEAD"), bundle: sha256(read("examples/dist/webarkit-packages.mjs")), manifest: read("examples/dist/provenance.json"), preflight: { ok: p.status === 0, text: `${p.stdout ?? ""}${p.stderr ?? ""}`.trim() } };
        },
        clipHash: (file) => sha256(readFileSync(join(serve, "examples", "videos", file))),
        server: {
            probe,
            async start() {
                served = startServer({ dir: serve, port: table.port });
                for (let i = 0; i < 120 && !(await probe()).up; i++) await new Promise((ok) => setTimeout(ok, 500));
            },
            stop: () => served?.stop(),
        },
    };
}

async function main(argv) {
    const usage = (why) => {
        process.stderr.write(`${why}\nuso: bash docs/benchmarks/2026-12-27-321-session.sh <cartella di uscita> [${Object.keys(FORMS).slice(1).join("|")}|stato] [--dry-run] [--serve <checkout>]\n`);
        process.exit(2);
    };
    const words = [];
    let dry = false;
    let serve = resolve(HERE, "..", "..");
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--dry-run") dry = true;
        else if (argv[i] === "--serve") serve = resolve(argv[++i] ?? usage("--serve vuole una cartella"));
        else if (argv[i].startsWith("--")) usage(`${argv[i]}: opzione sconosciuta`);
        else words.push(argv[i]);
    }
    const [folder, word = "counted", ...rest] = words;
    if (!folder || rest.length > 0) usage("manca la cartella di uscita, o c'è una parola di troppo");
    if (word !== "stato" && !Object.hasOwn(FORMS, word)) usage(`${word}: comando sconosciuto`);
    const out = resolve(folder);
    const inside = relative(serve, out);
    if (!inside.startsWith("..") && inside !== out) usage("la cartella di uscita è dentro il checkout che serve la pagina: ne serve una fuori");
    const table = JSON.parse(readFileSync(join(HERE, "2026-12-27-321-session-table.json"), "utf8"));
    const io = realIo({ table, serve, out });
    const driver = makeDriver({ table, form: FORMS[word] ?? "counted", out, io });
    if (dry || word === "stato") {
        io.mute();
        return dry ? driver.dry() : driver.status();
    }
    // SIGHUP is the window closed.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
        process.on(signal, async () => {
            io.say(`STOP: interrotto. Un run già partito può finire da solo: non chiudere la pagina sul tablet. ${ON}`);
            await driver.tidy();
            process.exit(1);
        });
    mkdirSync(out, { recursive: true });
    io.note(`session driver, node ${process.version}, serving ${serve}, ${adb(io)}`);
    let code = 1;
    try {
        code = await driver.run();
    } catch (err) {
        io.note(err.stack);
        io.say(`STOP: errore del programma: ${err.message.split("\n")[0]}. Dillo all'agente.`);
    }
    // A DevTools socket whose other end never answers would keep this process alive.
    process.stdout.write("", () => process.exit(code));
}
const adb = (io) => io.adb.any(["--version"]).out.trim().split("\n").slice(0, 2).join(", ");

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main(process.argv.slice(2));
