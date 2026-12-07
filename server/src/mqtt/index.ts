import mqtt, { type MqttClient } from "mqtt";
import type { Reading } from "../types.js";
import { insertReadings } from "../db/readings.js";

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
    insertReadings(potId, data);
  });

  client.on("reconnect", () => console.log("mqtt: reconnecting..."));
  client.on("error", (err) => console.error("mqtt error:", err.message));
}

export function sendCommand(potId: string, command: object) {
  client.publish(`pots/${potId}/cmd`, JSON.stringify(command), { qos: 1 });
}
