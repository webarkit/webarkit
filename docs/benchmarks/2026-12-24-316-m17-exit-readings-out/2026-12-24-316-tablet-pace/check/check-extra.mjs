import { readFileSync } from "node:fs";
const R="../out/runs/", rd=(f)=>readFileSync(R+f,"utf8"), J=(f)=>rd(f).trim().split("\n").map(JSON.parse);
for (const c of ["exit","exit-board"]) { let same=0; for(let s=1;s<=8;s++) for(const k of ["steps","frames"]) same+=rd(`${c}.D15.s${s}.${k}.jsonl`)===rd(`${c}.D25.s${s}.${k}.jsonl`);
 console.log(c,"D15 = D25 byte for byte:",same,"of 16 files"); }
for (const c of ["exit","exit-board"]) for (const h of ["D15","D25","D25x2","every"]) { const o=[]; for(let s=1;s<=8;s++){ const x=J(`${c}.${h}.s${s}.steps.jsonl`).filter(r=>r.cross); o.push(`s${s}: `+(x.map(r=>`L${r.loop}f${r.frame}/inl${r.inliers}/u${r.u?.toFixed(2)??"inf"}`).join(" ")||"none")); } console.log(`${c} ${h} crossing, all 6 loops\n  `+o.join("\n  ")); }
for (const h of ["every","D15","D25x2"]) for(let s=1;s<=8;s++){ const x=J(`exit.${h}.s${s}.steps.jsonl`).filter(r=>r.loop>0&&r.loop<5&&r.inliers<=13&&(r.u===null||r.u>2.246)); console.log(`${h} s${s} case (loop 1):`,x.filter(r=>r.loop===1).map(r=>`f${r.frame} inl ${r.inliers} u ${r.u?.toFixed(3)}`).join("; ")||"none"); }
