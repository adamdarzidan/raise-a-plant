import mqtt, { type MqttClient } from "mqtt";
import type { Reading } from "../types.js";
import { insertReadings } from "../db/readings.js";
import { touchPot } from "../db/pots.js";
import { potEvents } from "../events.js";

let client: MqttClient;

export function initMqtt() {
  client = mqtt.connect("mqtt://localhost:1883");

  client.on("connect", () => {
    console.log("mqtt: connected");
    client.subscribe(["pots/+/telemetry", "pots/+/event", "pots/+/status"]);
  });

  client.on("message", (topic, payload) => {
    const [, potId, kind] = topic.split("/");
    if (!potId) return;

    // any message from a pot = it's alive; new pots get added automatically
    touchPot(potId, kind === "status" ? payload.toString() : undefined);

    // things the pot did: started listening, finished a line... (see events.ts)
    if (kind === "event") {
      try {
        const e = JSON.parse(payload.toString());
        console.log(`mqtt: ${potId} ${e.type}${e.id ? ` ${e.id}` : ""}`);
        potEvents.emit("event", { ...e, potId });
      } catch {
        console.error(`mqtt: bad event from ${potId}:`, payload.toString());
      }
      return;
    }

    // status messages aren't sensor readings, so don't try to save them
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
    potEvents.emit("reading", { potId, reading: data }); // reactions/ watches for big changes
  });

  client.on("reconnect", () => console.log("mqtt: reconnecting..."));
  client.on("error", (err) => console.error("mqtt error:", err.message));
}

export function sendCommand(potId: string, command: object) {
  if (!client?.connected) return;
  client.publish(`pots/${potId}/cmd`, JSON.stringify(command), { qos: 1 });
}
