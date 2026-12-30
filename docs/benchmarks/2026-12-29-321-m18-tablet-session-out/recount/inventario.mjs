import fs from "node:fs";
const D="D:/kalwalt-github/webarkit/_reports/2026-12-28-321-session/riconteggio/dati/";
const E="D:/kalwalt-github/m18-sessione-copia/handfar/counted/";
const T=JSON.parse(fs.readFileSync(D+"2026-12-27-321-session-table.json","utf8"));
const J=JSON.parse(fs.readFileSync(D+"2026-12-27-321-judge.json","utf8"));
console.log("runs",T.counted.length,"block!=clip",T.counted.filter(r=>r.block!==r.clip).length);
const uniq={}; const add=(k,v)=>{(uniq[k]??={});v=JSON.stringify(v);uniq[k][v]=(uniq[k][v]||0)+1};
let prevEnd=null;
for(const r of T.counted){
  const e=JSON.parse(fs.readFileSync(E+r.exportName+".json","utf8")); const F=e.frames; const c=T.clips[r.clip];
  add("bundledClip==file",e.bundledClip===c.file); add("dur==",[r.clip,e.clipDurationS,c.durationS]); add("loops",e.loops);
  add("opt",[r.arm,e.tracker.options.secondTry]); add("proc",[r.clip,e.processingResolution,J.clips[r.clip].processing,e.sourceResolution,J.clips[r.clip].source]);
  add("target",[e.target.sha256,e.target.widthPx,e.target.heightPx]); add("head",[e.provenance.manifest.head,e.provenance.manifest.clean,e.provenance.manifest.bundle.sha256]);
  add("refusal",e.provenance.refusal); add("note",e.provenance.note); add("run",[e.run.endedBy,e.run.failure,e.run.lostVisibility]); add("order==run",e.run.order===r.run); add("gaps",e.protocol); add("seed",[e.seed,e.seedPolicy]);
  add("ticks==frames",e.ticks===F.length&&e.windowSize===F.length); add("device",[e.deviceLabel,e.userAgent]); add("mode",[e.mode,e.detection.path,e.source]);
  const w=[];let dupMT=0,badTs=0,overlap=0,nonfin=0,minGap=1e9,big=[];
  for(let i=0;i<F.length;i++){const f=F[i]; add("state/ok/H/corners",[f.state,f.ok,!!f.H,!!f.corners]); add("secondTry",[r.arm,"secondTry" in f, f.secondTry??null, f.secondTry?f.state:null, f.secondTry?.kept?(f.trackLoss):null]);
    if(![f.timestampMs,f.mediaTimeSeconds,f.timings.total].every(Number.isFinite)||(f.H&&(f.H.length!==9||!f.H.every(Number.isFinite))))nonfin++;
    if(i){const p=F[i-1]; if(f.mediaTimeSeconds<p.mediaTimeSeconds)w.push([i,p.mediaTimeSeconds,f.mediaTimeSeconds]); if(f.mediaTimeSeconds===p.mediaTimeSeconds)dupMT++; if(f.timestampMs<=p.timestampMs)badTs++; const g=f.timestampMs-(p.timestampMs+p.timings.total); minGap=Math.min(minGap,g); if(g<0)overlap++; if(f.timestampMs-p.timestampMs>600)big.push([i,+(f.timestampMs-p.timestampMs).toFixed(0)])}}
  const jt=new Set(J.clips[r.clip].frames.map(f=>f.t)); const miss=F.filter(f=>!jt.has(f.mediaTimeSeconds)).length;
  const gapMin=prevEnd===null?null:((Date.parse(e.run.startedAtIso)-prevEnd)/60000).toFixed(1); prevEnd=Date.parse(e.run.endedAtIso);
  console.log(r.run,r.clip,r.pair,r.arm,"n",F.length,"wraps",w.map(x=>x.join("/")).join(" "),"dupMT",dupMT,"ts!",badTs,"overlap",overlap,"minGap",minGap.toFixed(2),"nonfin",nonfin,"judgeMiss",miss,"RSframes",e.runSummary.frames,"start",e.run.startedAtIso,"gapMin",gapMin,"big",JSON.stringify(big),"note",e.provenance.note?"y":"n");
}
for(const k in uniq){console.log("\n"+k);for(const v in uniq[k])console.log("  ",uniq[k][v],v.slice(0,400))}
