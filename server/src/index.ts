import "dotenv/config"; // loads server/.env (ANTHROPIC_API_KEY) before anything else
import { initApi } from "./api/index.js";
import { initChatter } from "./chatter/index.js";
import { initDb } from "./db/index.js";
import { initMqtt } from "./mqtt/index.js";
import { warmUpVoice } from "./voice/index.js";

// start database
initDb();
initMqtt();
initApi();
initChatter(); // plants talking to each other + one-voice-at-a-time
warmUpVoice(); // loads the Kokoro voice model in the background
