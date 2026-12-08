// Makes up test history for the analytics tab (weeks of readings every 10 min).
//   npm run simulate              every pot, 21 days
//   npm run simulate -- 30        every pot, 30 days
//   npm run simulate -- --clear   remove all test data again
// The running server picks it up within 10 minutes, or right away when you
// open the analytics tab and press "retrain" (or restart it).
import { initDb } from "../src/db/index.js";
import { listPots } from "../src/db/pots.js";
import { clearSimulated, simulatePot } from "../src/analytics/simulate.js";

initDb();
const args = process.argv.slice(2);
if (args.includes("--clear")) {
  console.log(`removed ${clearSimulated()} test readings`);
} else {
  const days = Number(args.find((a) => /^\d+$/.test(a))) || 21;
  const pots = listPots();
  if (!pots.length) console.log("no pots yet: connect one first (or it has to have sent a reading)");
  pots.forEach((p, i) => {
    const r = simulatePot(p.id, i, days);
    console.log(`${p.name ?? p.id}: ${r.rows} readings over ${days} days (${r.place})`);
  });
}
