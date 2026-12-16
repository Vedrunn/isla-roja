// node tests/run-node.mjs — the vehicle physics checks without a browser (exit code 1 on a failure).
import { runVehicleTests } from './vehicle-sim.js';

const res = runVehicleTests();
for (const r of res) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}\n${r.detail.replace(/^/gm, '      ')}\n`);
const failed = res.filter((r) => !r.pass).length;
console.log(`${res.length - failed} / ${res.length} passed`);
process.exit(failed ? 1 : 0);
