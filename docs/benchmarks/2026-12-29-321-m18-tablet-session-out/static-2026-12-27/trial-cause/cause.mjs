// One static run, off arm, per argument `<label>:<checkout>:<dt|tap>`; the export pulled, its medians printed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { pathToFileURL } from "node:url";
const B = "D:/kalwalt-github/webarkit-wt/321-tablet-plan/docs/benchmarks/";
const { makeAdb, makeDevTools, startServer, request, benchTabs } = await import(pathToFileURL(B + "2026-12-27-321-tablet.mjs").href);
const { loops, stepTimes } = await import(pathToFileURL(B + "2026-12-27-321-readings.mjs").href);
const [out, ...plan] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const adb = makeAdb({ serial: "Tab9WEEA0001504" }), dt = makeDevTools({ adb, port: 9222 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), sh = (c) => adb(["shell", c]);
const med = (x) => { const s = [...x].sort((a, b) => a - b), k = (s.length - 1) / 2; return (s[Math.floor(k)] + s[Math.ceil(k)]) / 2; };
const files = () => sh("ls /sdcard/Download/bench-nft-tracking-*.json 2>/dev/null || true").out.split("\n").filter(Boolean).map((x) => x.trim());
const HOLDS = "(()=>{const v=document.getElementById('video');return {status:document.getElementById('status')?.textContent,playing:!!v&&!v.paused&&v.currentTime>0,error:document.getElementById('error')?.textContent}})()";
async function on(url, f) { await dt.open(); try { const { own } = benchTabs(await dt.list(), [url]); if (own.length !== 1) throw new Error(`${own.length} tabs`); const p = await dt.attach(own[0]); try { return await f(p, own[0]); } finally { p.close(); } } finally { await dt.release(); } }
const open = (url) => sh(`am start -a android.intent.action.VIEW -d '${url}' com.android.chrome`);
const close = async (url) => { await dt.open(); for (const t of benchTabs(await dt.list(), [url]).own) await dt.closeTab(t.id); await dt.release(); };
const ready = (url) => on(url, async (p) => { for (let i = 0; i < 60; i++) { try { const s = await p.evaluate(HOLDS); if (s.status === "ready") return; } catch {} await sleep(500); } throw new Error("not ready"); });
let n = 900;
for (const item of plan) {
  const [label, dir, how] = item.split("|"); const url = `http://localhost:8093/examples/bench-nft.html?mode=tracking&target=wnft&detection=sync&clip=pinball-static.mp4&loops=4&window=2000&seed=1&run=${++n}`;
  const server = startServer({ dir, port: 8093 }); for (let i = 0; i < 40; i++) { try { if ((await request("http://127.0.0.1:8093/examples/bench-nft.html", { method: "HEAD" })).status === 200) break; } catch {} await sleep(500); }
  try {
    open(url); await sleep(2500); await ready(url);
    if (how === "tap") {
      // As M9's maintainer: the page scrolled by hand to Start and Start touched; nothing attached since the page was opened.
      await close(url); await sleep(1500); open(url); await sleep(8000);
      sh("input swipe 600 1500 600 300 600"); await sleep(1500); sh("input tap 124 985");
    } else await on(url, async (p) => { if (how === "scroll") await p.evaluate("document.getElementById('start').scrollIntoView({block:'center'})"); await p.evaluate("document.getElementById('start').click()", { gesture: true }); for (let i = 0; i < 40; i++) { if ((await p.evaluate(HOLDS)).playing) return; await sleep(250); } throw new Error("does not play"); });
    await sleep(64000); const had = files();
    const s = await on(url, async (p) => { const st = await p.evaluate(HOLDS); st.y = await p.evaluate("[Math.round(scrollY), Math.round(document.getElementById('video').parentElement.getBoundingClientRect().bottom)]"); if (st.status === "done") await p.evaluate("document.getElementById('download').click()", { gesture: true }); return st; });
    if (s.status !== "done") { console.log(label, how, "NOT DONE", JSON.stringify(s)); continue; }
    let f = null; for (let i = 0; i < 30 && !f; i++) { await sleep(500); f = files().find((x) => !had.includes(x)); } await sleep(800);
    const bytes = adb.raw(["exec-out", `cat '${f}'`]); writeFileSync(join(out, `${label}-${how}-${n}.json`), bytes); const e = JSON.parse(bytes); const c = loops(e).flat();
    const p = (k) => med(c.map((x) => x.timings[k])).toFixed(1);
    console.log(label.padEnd(8), how.padEnd(6), "acquire", p("acquire"), "gray", p("gray"), "step", med(stepTimes(e).without).toFixed(1), "total", p("total"), "fps", (c.length / (4 * e.clipDurationS)).toFixed(2), "scrollY,canvas bottom", JSON.stringify(s.y), "head", e.provenance.manifest.head.slice(0, 7));
  } catch (err) { console.log(label, how, "FAILED", err.message); }
  finally { try { await close(url); } catch (e) { console.log("close:", e.message); } server.stop(); await sleep(3000); }
}
process.exit(0);
