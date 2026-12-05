import type { Request, Response } from "express";
import { createApp } from "../src/createApp.js";

let app: ReturnType<typeof createApp> | null = null;

export default function handler(req: Request, res: Response) {
  try {
    if (!app) {
      app = createApp();
    }
    return app(req, res);
  } catch (err) {
    console.error("API invocation error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Unexpected server error"
    });
  }
}
