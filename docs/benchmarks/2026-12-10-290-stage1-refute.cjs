// Refutation of the deciding figures: max corner distance on the form-kept arm of the winning events.
const fs=require("fs");
for (const p of ["forms-bench","forms-source"]) {
  const L=fs.readFileSync(p+"/events.jsonl","utf8").split("\n").slice(1).filter(Boolean).map(JSON.parse);
  for (const f of ["C1b:m11:lo0:hiinf","S:0.42:g1.5","S:0.42:g2"]) {
    for (const clip of ["fast","fast-locked","distance","edge"]) {
      const ev=L.filter(e=>e.form===f&&e.clip===clip&&!e.spanWrap&&e.direction!=="shipped-kept");
      if(!ev.length) continue;
      let mx=0,mxc=0,n5=0,frames=new Set(),dirs={};
      for(const e of ev){dirs[e.direction]=(dirs[e.direction]||0)+1;frames.add(e.clipFrame);
        const ds=[e.paired,...e.steps].filter(s=>s&&s.distance!=null);
        const m=Math.max(...ds.map(s=>s.distance));const mc=Math.max(...ds.flatMap(s=>s.cornerDistances||[]));
        mx=Math.max(mx,m);mxc=Math.max(mxc,mc);if(m>5)n5++;}
      console.log(p,f,clip,"events",ev.length,"frames",frames.size,JSON.stringify(dirs),"max mean-corner",mx.toFixed(2),"max corner",mxc.toFixed(2),"events >5px",n5);
    }
  }
}
