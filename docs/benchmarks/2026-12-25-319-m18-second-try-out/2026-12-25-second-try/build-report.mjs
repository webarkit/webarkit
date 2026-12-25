/** report-src.md + the tables of r5-report.mjs -> secondo-tentativo.md. usage: node build-report.mjs */
import { readFileSync, writeFileSync } from "node:fs";
import { tables } from "./r5-report.mjs";
const [t1, t2] = tables().split("\n\n");
writeFileSync("secondo-tentativo.md", readFileSync("report-src.md", "utf8").replace("@TABLE1@", () => t1).replace("@TABLE2@", () => t2));
