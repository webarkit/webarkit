// The 512x640 grey image the shipped target was compiled from (compile-target's own loader), for s3-target-map.py.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const WT = process.env.AR2_WT;
const { grayFromJpegFile } = await import(pathToFileURL(`${WT}/packages/nft-tracker/bin/image.mjs`).href);
const g = grayFromJpegFile(`${WT}/examples/images/pinball.jpg`, 640);
writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P5\n${g.width} ${g.height}\n255\n`), Buffer.from(g.data)]));
console.log(g.width, g.height);
