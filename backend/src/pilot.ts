import type { RequestHandler } from "express";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { accessSync, existsSync } from "node:fs";

// A dedicated, loopback-only origin for the fictional-data pilot. The tunnel
// terminates HTTPS. Never proxy a development API or the Vite development server.
export function pilotGateway(origin: string): RequestHandler {
  const url = new URL(origin);
  const db = new URL(process.env.DATABASE_URL!);
  const root = resolve(__dirname, "../../admin-web/dist");
  const container = process.env.PILOT_CONTAINER === "1";
  if (
    process.env.NODE_ENV !== "pilot" ||
    process.env.PILOT_DATA !== "fictional" ||
    (container
      ? process.env.BIND !== "0.0.0.0" || db.hostname !== "db" || db.pathname !== "/mizan_final"
      : process.env.BIND !== "127.0.0.1" || db.hostname !== "127.0.0.1" || db.pathname !== "/mizan_pilot") ||
    url.protocol !== "https:" ||
    url.origin !== origin ||
    process.env.MIZAN_LOCAL_ADMIN_TRIAL
  )
    throw new Error("Check pilot configuration");
  accessSync(resolve(root, "index.html"));
  return (req, res, next) => {
    res.set("Cache-Control", "private, no-store, no-transform");
    res.set("X-Robots-Tag", "noindex, nofollow");
    if (
      (!container && req.socket.remoteAddress !== "127.0.0.1") ||
      req.headers.host !== url.host
    ) {
      res.sendStatus(403);
      return;
    }
    if (req.headers["x-forwarded-proto"] !== "https") {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        res.redirect(308, origin + "/");
      } else res.sendStatus(403);
      return;
    }
    // Replace forwarded chains supplied by clients before applying throttles.
    const client = req.get("cf-connecting-ip") || "";
    req.headers["x-forwarded-for"] = isIP(client) ? client : "127.0.0.1";
    if (req.path.startsWith("/api/v1/")) return next();
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.sendStatus(405);
      return;
    }
    if (req.path === "/downloads/Mizan-Pilot.apk") {
      const apk = container
        ? process.env.PILOT_APK_FILE!
        : resolve(process.env.LOCALAPPDATA!, "MizanPilot", "Mizan-Pilot.apk");
      res.set("Content-Type", "application/vnd.android.package-archive");
      res.set("Content-Disposition", 'attachment; filename="Mizan-Pilot.apk"');
      res.sendFile(apk);
      return;
    }
    if (req.path === "/app") { res.redirect(308, "/app/"); return; }
    if (req.path.startsWith("/app/")) {
      const webRoot = resolve(__dirname, "../../mobile-app/build/web");
      const relative = req.path.slice(5) || "index.html";
      res.set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self'");
      res.sendFile(relative, {root: webRoot, dotfiles: "deny"});
      return;
    }
    if (req.path === "/privacy" || req.path === "/privacy/") {
      res.sendFile("privacy/index.html", { root });
      return;
    }
    const page = /^\/(?:index\.html|(?:admin|clerk)(?:\/[a-zA-Z0-9_-]+)*\/?)?$/;
    const asset =
      /^\/(?:court\.svg|guide-greffier\.pdf|assets\/[a-zA-Z0-9_-]+\.(?:js|css|woff2|png|svg))$/;
    if (page.test(req.path)) res.sendFile("index.html", { root });
    else if (asset.test(req.path) && existsSync(resolve(root, req.path.slice(1)))) res.sendFile(req.path.slice(1), { root });
    else res.sendStatus(404);
  };
}
