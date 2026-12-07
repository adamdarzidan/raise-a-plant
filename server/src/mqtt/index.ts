import mqtt, { type MqttClient } from "mqtt";
import { db } from "../db/index.js";
import type { Reading } from "../types.js";

let client: MqttClient;

export function initMqtt() {
  client = mqtt.connect("mqtt://localhost:1883");

  client.on("connect", () => {
    console.log("mqtt: connected");
    client.subscribe(["pots/+/telemetry", "pots/+/heard", "pots/+/status"]);
  });

  client.on("message", (topic, payload) => {
    const [, potId, kind] = topic.split("/");
    if (!potId) return;

    // status / heard messages aren't sensor readings, so don't try to save them
    if (kind !== "telemetry") {
      console.log(`mqtt: ${topic} -> ${payload.toString()}`);
      return;
    }

    const decoder = new TextDecoder("utf-8");
    const text = decoder.decode(payload);

    let data: Reading;

    try {
      data = JSON.parse(text);
    } catch {
      // log + skip; throwing here would crash the whole server
      console.error(`mqtt: bad JSON from ${potId}:`, text);
      return;
    }

    // missing sensor -> null (better-sqlite3 throws on undefined)
    const lux = data.lux ?? null;
    const temp = data.temp ?? null;
    const humidity = data.humidity ?? null;
    const moisture = data.moisture ?? null;
    const soilTemp = data.soilTemp ?? null;
    const ts = Date.now(); // ESP32 has no real clock, so the server stamps it

    db.prepare(
      `INSERT INTO readings (pot_id, ts, lux, temp, humidity, moisture, soil_temp)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(potId, ts, lux, temp, humidity, moisture, soilTemp);

    console.log(`db: saved reading from ${potId}`);
  });

  client.on("reconnect", () => console.log("mqtt: reconnecting..."));
  client.on("error", (err) => console.error("mqtt error:", err.message));
}

export function sendCommand(potId: string, command: object) {
  client.publish(`pots/${potId}/cmd`, JSON.stringify(command), { qos: 1 });
}
