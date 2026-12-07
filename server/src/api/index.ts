import express from "express";
import cors from "cors";
import { getLatestReading, getReadings } from "../db/readings.js";

export function initApi() {
  const app = express();
  app.use(cors()); // lets the dashboard on :3000 call this on :4000

  app.get("/api/pots/:potId/latest", (req, res) => {
    res.json(getLatestReading(req.params.potId));
  });

  // ?since=<ms>; defaults to the last 24 h
  app.get("/api/pots/:potId/readings", (req, res) => {
    const since = Number(req.query.since) || Date.now() - 24 * 60 * 60 * 1000;
    res.json(getReadings(req.params.potId, since));
  });

  app.listen(4000, () => console.log("api: http://localhost:4000"));
}
