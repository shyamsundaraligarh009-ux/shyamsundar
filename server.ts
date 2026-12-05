import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { signSessionState, TutorEngine } from "./src/tutorEngine.js";

const ROOT_DIR = fs.existsSync(path.join(process.cwd(), "index.html"))
  ? process.cwd()
  : path.resolve(process.cwd(), "..");

export interface BookmarkedQuestion {
  id: string;
  title: string;
  arrayText: string;
  target: number;
  url: string;
  savedAt: string;
}

export function createApp(customEngine?: TutorEngine) {
  const app = express();
  const engine = customEngine || new TutorEngine();
  const bookmarks = new Map<string, BookmarkedQuestion>();

  const staticOptions = {
    index: false,
    maxAge: "1h",
    etag: true,
    setHeaders: (res: express.Response, filePath: string) => {
      if (
        filePath.endsWith(".html") ||
        filePath.endsWith(".js") ||
        filePath.endsWith(".css")
      ) {
        res.setHeader("Cache-Control", "no-cache");
      }
    }
  };
  app.use(express.json({ limit: "64kb" }));

  // Allow both http://localhost and file:// Chrome tabs to connect to /api/*
  app.use("/api", (req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const sendHtmlSafe = (res: express.Response, filePath: string) => {
    if (!fs.existsSync(filePath)) {
      res.status(404).send("Page not found");
      return;
    }
    res.sendFile(filePath);
  };

  // Open portfolio.html first on http://localhost:3000/
  app.get(["/", "/portfolio.html"], (_req, res) => {
    sendHtmlSafe(res, path.join(ROOT_DIR, "public", "portfolio.html"));
  });

  // Open Verity AI tutor app from portfolio links, /verity.html, or /index.html
  app.get(["/verity.html", "/tutor"], (_req, res) => {
    sendHtmlSafe(res, path.join(ROOT_DIR, "public", "verity.html"));
  });

  app.get("/index.html", (_req, res) => {
    sendHtmlSafe(res, path.join(ROOT_DIR, "index.html"));
  });

  app.use("/public", express.static(path.join(ROOT_DIR, "public"), staticOptions));
  app.use(express.static(path.join(ROOT_DIR, "public"), staticOptions));

  app.get("/api/health", (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const aiConfigured = Boolean(key && key !== "your_gemini_api_key_here");
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    res.json({ ok: true, aiConfigured, model });
  });

  app.get("/api/bookmarks", (_req, res) => {
    res.json({ bookmarks: Array.from(bookmarks.values()) });
  });

  app.post("/api/bookmarks/toggle", (req, res) => {
    const body = req.body ?? {};
    const id =
      typeof body.id === "string" && body.id.trim()
        ? body.id.trim()
        : "binary-search-target-31";

    if (bookmarks.has(id)) {
      bookmarks.delete(id);
      res.json({ saved: false, bookmarks: Array.from(bookmarks.values()) });
      return;
    }

    const item: BookmarkedQuestion = {
      id,
      title:
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : "Binary Search — Target 31",
      arrayText:
        typeof body.arrayText === "string" && body.arrayText.trim()
          ? body.arrayText.trim()
          : "[3, 8, 12, 17, 23, 31, 38, 42, 56]",
      target: typeof body.target === "number" ? body.target : 31,
      url:
        typeof body.url === "string" && body.url.trim()
          ? body.url.trim()
          : "../index.html",
      savedAt: new Date().toISOString()
    };
    bookmarks.set(id, item);
    res.json({ saved: true, bookmarks: Array.from(bookmarks.values()) });
  });

  app.post("/api/reset", (req, res) => {
    const sessionId =
      typeof req.body?.sessionId === "string" ? req.body.sessionId : undefined;
    const session = engine.resetSession(sessionId);
    res.json({
      sessionId: session.sessionId,
      sessionToken: signSessionState(session),
      state: {
        turnCount: session.turnCount,
        maxTurns: 4,
        hintsUsed: session.hintsUsed,
        maxHintsAllowed: 3,
        clarificationUsed: session.clarificationUsed,
        runEnded: session.runEnded
      }
    });
  });

  app.post("/api/tutor", async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await engine.handleTurn({
        sessionId:
          typeof body.sessionId === "string" ? body.sessionId : undefined,
        sessionToken:
          typeof body.sessionToken === "string" ? body.sessionToken : undefined,
        message: typeof body.message === "string" ? body.message : "",
        showSolution: Boolean(body.showSolution)
      });
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected server error.";
      res.status(500).json({ error: message });
    }
  });

  return app;
}
