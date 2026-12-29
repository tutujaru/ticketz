import "./bootstrap";
import "reflect-metadata";
import "express-async-errors";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import * as Sentry from "@sentry/node";

import "./database";
import path from "path";
import uploadConfig from "./config/upload";
import AppError from "./errors/AppError";
import routes from "./routes";
import { logger } from "./utils/logger";
import { messageQueue, sendScheduledMessages } from "./queues";
import { corsOrigin } from "./helpers/corsOrigin";

class SystemError extends Error {
  code?: string;
}

Sentry.init({ dsn: process.env.SENTRY_DSN });

const app = express();

app.set("queues", {
  messageQueue,
  sendScheduledMessages
});

app.use(
  cors({
    credentials: true,
    origin: corsOrigin,
    exposedHeaders: [
      "Content-Range",
      "X-Content-Range",
      "Date",
      "Accept-Ranges",
      "Content-Length"
    ]
  })
);
app.use(cookieParser());
app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buffer) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buffer as Buffer;
    }
  })
);
app.use(Sentry.Handlers.requestHandler());

// As rotas da API pública devem ser avaliadas antes do handler de arquivos
// /public/*; caso contrário, /public/webchat/* seria interpretado como um
// arquivo estático e retornaria 404 antes de chegar ao Express Router.
app.use(routes);

app.get("/public/*", (req, res) => {
  const filePath = path.join(uploadConfig.directory, req.params[0]);

  if (filePath.endsWith(".aac")) {
    res.setHeader("Content-Type", "audio/aac");
  }

  // ?inline=1 → serve with Content-Disposition: inline so browsers display
  // the file in-place (e.g. PDF viewer iframe) instead of downloading it.
  if (req.query.inline === "1") {
    res.setHeader("Content-Disposition", "inline");
    return res.sendFile(filePath, err => {
      if (err) {
        const sysErr = err as SystemError;
        if (sysErr.code === "ENOENT") {
          res.status(404).end();
        } else {
          logger.debug(
            { err },
            `Error serving inline file ${req.params[0]}: ${sysErr.message}`
          );
          res.status(500).end();
        }
      }
    });
  }

  res.download(filePath, (err: SystemError) => {
    if (err) {
      if (err.code === "ENOENT") {
        res.status(404).end();
      } else {
        logger.debug(
          { err },
          `Error downloading file ${req.params[0]}: ${err.message}`
        );
        res.status(500).end();
      }
    }
  });
});

app.use((req, _res, next) => {
  const maskSensitive = (value: unknown): unknown => {
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(maskSensitive);
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) =>
        /authorization|cookie|token|password|secret|apikey|api-key|body/i.test(key)
          ? [key, "[REDACTED]"]
          : [key, maskSensitive(item)]
      )
    );
  };
  const { method, url } = req;
  logger.trace(
    {
      method,
      url,
      query: maskSensitive(req.query),
      body: maskSensitive(req.body),
      headers: maskSensitive(req.headers)
    },
    `Incoming request: ${req.method} ${req.url}`
  );
  next();
});

app.use(Sentry.Handlers.errorHandler());
app.use(async (err: Error, req: Request, res: Response, _: NextFunction) => {
  if (err instanceof AppError) {
    logger[err.level](err);
    return res.status(err.statusCode).json({ error: err.message });
  }

  logger.error(err);
  return res.status(500).json({ error: "Internal server error" });
});

export default app;
