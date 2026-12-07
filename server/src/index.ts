import { initApi } from "./api/index.js";
import { initDb } from "./db/index.js";
import { initMqtt } from "./mqtt/index.js";

// start database
initDb();
initMqtt();
initApi();
