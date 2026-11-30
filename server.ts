import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import handleHealth from "./api/health.ts";
import handleVerify from "./api/gemini/verify.ts";
import handleGenerateExam from "./api/gemini/generate.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "5mb" }));

  // Health / readiness status (never exposes actual secret value)
  app.get("/api/health", (req, res) => {
    handleHealth(req, res);
  });

  // Server-side verification of Gemini connection & selected model
  app.post("/api/gemini/verify", async (req, res) => {
    await handleVerify(req, res);
  });

  // Server-side exam generation endpoint
  app.post("/api/gemini/generate", async (req, res) => {
    await handleGenerateExam(req, res);
  });

  // Unmatched API endpoints return JSON 404
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Super Soal Pintar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
