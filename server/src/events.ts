import { EventEmitter } from "node:events";

// Messages pots send on pots/<id>/event (see firmware potEvent()), e.g.
//   { type: "listening" }            a human pressed the button / mic opened
//   { type: "done", id: "ab12" }     finished playing line "ab12"
//   { type: "busy" | "interrupted", id }  didn't / stopped playing it
export type PotEvent = { potId: string; type: string; id?: string };

// mqtt/ emits "event" here; chatter/ listens.
export const potEvents = new EventEmitter();
potEvents.setMaxListeners(50);
