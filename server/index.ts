import fs from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { createFlagApiHandler } from "./api.ts";

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

const SPA_ROUTES = new Set(["/", "/compare"]);

function setSecurityHeaders(res: http.ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
}

function sendNotFound(res: http.ServerResponse): void {
  if (res.writableEnded) return;
  res.writeHead(404, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end("Not Found");
}

function resolveStaticPath(distDir: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, "");
  if (relative.length === 0) return null;
  const resolved = path.resolve(distDir, relative);
  if (resolved !== distDir && !resolved.startsWith(`${distDir}${path.sep}`)) {
    return null;
  }
  return resolved;
}

export type ProductionServerOptions = Readonly<{
  host?: string;
  port?: number;
  distDir?: string;
  telemetryPath?: string;
}>;

export function createProductionServer(
  options: ProductionServerOptions = {},
): http.Server {
  const distDir = path.resolve(
    options.distDir ?? process.env.DIST_DIR ?? path.resolve(process.cwd(), "dist"),
  );
  const indexHtmlPath = path.join(distDir, "index.html");
  const apiHandler = createFlagApiHandler({
    telemetryPath: options.telemetryPath,
  });

  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);

    try {
      const handledApi = await apiHandler(req, res);
      if (handledApi) return;

      const method = (req.method ?? "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed");
        return;
      }

      const rawUrl = req.url ?? "/";
      const rawPath = rawUrl.split("?")[0];
      const normalizedPath =
        rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;

      if (SPA_ROUTES.has(normalizedPath)) {
        if (!fs.existsSync(indexHtmlPath)) {
          sendNotFound(res);
          return;
        }
        const html = await readFile(indexHtmlPath);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(method === "HEAD" ? undefined : html);
        return;
      }

      const filePath = resolveStaticPath(distDir, rawPath);
      if (!filePath) {
        sendNotFound(res);
        return;
      }

      let fileStats;
      try {
        fileStats = await stat(filePath);
      } catch {
        sendNotFound(res);
        return;
      }
      if (!fileStats.isFile()) {
        sendNotFound(res);
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
      const cacheControl = rawPath.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600";

      const content = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
      });
      res.end(method === "HEAD" ? undefined : content);
    } catch (err: unknown) {
      if (!res.writableEnded) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err instanceof Error ? err.message : "Internal Server Error");
      }
    }
  });
}

const isEntryPoint =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isEntryPoint) {
  const host = process.env.HOST ?? "0.0.0.0";
  const port = Number(process.env.PORT ?? "3000");
  const server = createProductionServer({ host, port });

  server.listen(port, host, () => {
    console.log(`Flag Generator server listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
