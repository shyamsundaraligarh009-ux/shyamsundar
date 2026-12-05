import { createApp } from "../dist/server.js";

let app;

export default function handler(req, res) {
  try {
    if (!app) {
      app = createApp();
    }
    return app(req, res);
  } catch (err) {
    console.error("API invocation error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Unexpected server error"
      })
    );
  }
}
