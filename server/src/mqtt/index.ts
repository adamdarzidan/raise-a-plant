import mqtt, { MqttClient } from "mqtt";

let client: MqttClient;

export function initMqtt() {
  client = mqtt.connect("mqtt://localhost:1883");

  client.on("connect", () => {
    console.log("mqtt: connected");
    client.subscribe(["pots/+/telemetry", "pots/+/heard", "pots/+/status"]);
  });

  client.on("message", (topic, payload) => {
    const [, potId, kind] = topic.split("/");
  });

  client.on("reconnect", () => console.log("mqtt: reconnecting..."));
  client.on("error", (err) => console.error("mqtt error:", err.message));
}

export function sendCommand(potId: string, command: object) {
  client.publish(`pots/${potId}/cmd`, JSON.stringify(command), { qos: 1 });
}
