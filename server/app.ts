import "dotenv/config";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./_core/oauth";
import { publicPlatformScript } from "./_core/publicConfig";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";

export function createApp() {
  const app = express();

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });

  registerOAuthRoutes(app);

  // A página de captura do site chama o tRPC direto do navegador do visitante.
  // Só a origem do site é liberada; qualquer outra origem não recebe o
  // cabeçalho e o navegador bloqueia a chamada. A API em si continua sem
  // autenticação (procedures públicas), como já era — o CORS só controla
  // quem pode chamá-la a partir de uma página web.
  const CAPTURE_SITE_ORIGIN = "https://site-corretor-seven.vercel.app";
  app.use("/api/trpc", (req, res, next) => {
    if (req.headers.origin === CAPTURE_SITE_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", CAPTURE_SITE_ORIGIN);
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Max-Age", "86400");
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  return app;
}
