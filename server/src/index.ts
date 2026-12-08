import "dotenv/config"; // loads server/.env (ANTHROPIC_API_KEY) before anything else
import { initAnalytics } from "./analytics/index.js";
import { initApi } from "./api/index.js";
import { initChatter } from "./chatter/index.js";
import { initReactions } from "./reactions/index.js";
import { initDb } from "./db/index.js";
import { initMqtt } from "./mqtt/index.js";
import { warmUpVoice } from "./voice/index.js";

// start database
initDb();
initMqtt();
initApi();
initChatter(); // plants talking to each other + one-voice-at-a-time
initReactions(); // plants comment on big sensor changes
initAnalytics(); // trains each pot's watering-prediction model (every 10 min)
warmUpVoice(); // loads the Kokoro voice model in the background

// Kokoro's ONNX runtime crashes ("mutex lock failed") if Node shuts down
// normally, so on Ctrl+C / stop we skip the shutdown and end right away.
// Nothing is lost: SQLite writes are already on disk.
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => process.kill(process.pid, "SIGKILL"));
}
