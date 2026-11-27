import type { Database, RawSql } from "@thread/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { authenticate, createOwnerResolver, ownerGate, type AppEnv, type OwnerResolver } from "./auth/middleware.js";
import type { TestTokenIssuer, TokenVerifier } from "./auth/verify.js";
import type { AppConfig } from "./config.js";
import { errorHandler, notFoundHandler } from "./lib/errors.js";
import { requestLogger, type Logger } from "./lib/logger.js";
import { clientIp, rateLimit } from "./lib/rate-limit.js";
import { accountRoutes } from "./routes/account.js";
import { checkinsRoutes } from "./routes/checkins.js";
import { devRoutes } from "./routes/dev.js";
import { exportRoutes } from "./routes/export.js";
import { habitsRoutes } from "./routes/habits.js";
import { healthRoutes } from "./routes/health.js";
import { meRoutes } from "./routes/me.js";
import { notesRoutes } from "./routes/notes.js";
import { accountDeletionRoute, importRoutes, markdownExportRoute, noIdentityDeleter, type IdentityDeleter } from "./routes/ops.js";
import { planRoutes, projectsRoutes, tasksRoutes } from "./routes/planner.js";
import { resetStartRoute, resetsRoutes } from "./routes/resets.js";
import { pauseCreateRoute, pausesRoutes } from "./routes/pauses.js";
import { pushRoutes } from "./routes/push.js";
import type { PushSender } from "./services/reminders.js";
import { habitStatsRoute, reviewRoutes } from "./routes/review.js";
import { searchRoutes } from "./routes/search.js";
import { settingsRoutes } from "./routes/settings.js";
import { syncRoutes } from "./routes/sync.js";
import { todayRoutes } from "./routes/today.js";
import { urgesRoutes } from "./routes/urges.js";

export interface AppDeps {
  config: AppConfig;
  db: Database;
  raw: RawSql;
  verifier: TokenVerifier;
  logger: Logger;
  ownerResolver?: OwnerResolver;
  /** Only used when AUTH_MODE=test-jwks outside production. */
  devTokenIssuer?: TestTokenIssuer;
  /** Clock; injectable for deterministic tests. */
  now?: () => Date;
  /** Removes the sign-in identity on account deletion (Clerk in production). */
  identityDeleter?: IdentityDeleter;
  /** Web Push: public key for subscriptions and a sender. Null = reminders unavailable. */
  push?: { publicKey: string; send: PushSender } | null;
}

export function createApp(deps: AppDeps) {
  const { config } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono<AppEnv>();

  app.onError(errorHandler(deps.logger));
  app.notFound(notFoundHandler);

  app.use(requestId());
  app.use(secureHeaders());
  app.use(async (c, next) => {
    await next();
    // Every API response is private; browsers and proxies must never cache it.
    c.res.headers.set("Cache-Control", "no-store");
  });
  app.use(
    cors({
      origin: config.webOrigin,
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type", "If-Match", "X-Auth-Token"],
      exposeHeaders: ["ETag", "X-Request-Id"],
      maxAge: 600,
    }),
  );
  app.use(requestLogger(deps.logger));
  app.use(rateLimit({ capacity: 600, refillPerSecond: 10, keyFn: (c) => `ip:${clientIp(c)}` }));

  app.route("/health", healthRoutes());

  if (deps.devTokenIssuer && config.authMode === "test-jwks" && config.nodeEnv !== "production") {
    app.route("/dev", devRoutes(deps.devTokenIssuer, config.devOwnerClerkUserId));
  }

  const resolver = deps.ownerResolver ?? createOwnerResolver(deps.raw);
  const api = new Hono<AppEnv>();
  api.use(authenticate(deps.verifier));
  api.use(ownerGate(resolver));
  api.use(rateLimit({ capacity: 240, refillPerSecond: 4, keyFn: (c) => `owner:${c.get("ownerId")}` }));
  // Request bodies: 1 MB everywhere, 25 MB for backup imports.
  const small = bodyLimit({ maxSize: 1024 * 1024 });
  const large = bodyLimit({ maxSize: 25 * 1024 * 1024 });
  api.use(async (c, next) => (c.req.path.startsWith("/api/import") ? large(c, next) : small(c, next)));

  api.route("/me", meRoutes(deps.db));
  api.route("/settings", settingsRoutes(deps.db, now));
  api.route("/notes", notesRoutes(deps.db, now));
  api.route("/habits", habitsRoutes(deps.db, now));
  api.route("/habits", resetStartRoute(deps.db, now));
  api.route("/habits", habitStatsRoute(deps.db, now));
  api.route("/review", reviewRoutes(deps.db, now));
  api.route("/checkins", checkinsRoutes(deps.db, now));
  api.route("/urges", urgesRoutes(deps.db, now));
  api.route("/resets", resetsRoutes(deps.db, now));
  api.route("/projects", projectsRoutes(deps.db));
  api.route("/tasks", tasksRoutes(deps.db, now));
  api.route("/plan", planRoutes(deps.db, now));
  api.route("/sync", syncRoutes(deps.db, now));
  api.route("/search", searchRoutes(deps.db));
  api.route("/habits", pauseCreateRoute(deps.db));
  api.route("/pauses", pausesRoutes(deps.db));
  api.route("/push", pushRoutes(deps.db, now, deps.push ?? null));
  api.route("/today", todayRoutes(deps.db, now));
  api.route("/export", markdownExportRoute(deps.db));
  api.route("/export", exportRoutes(deps.db));
  api.route("/import", importRoutes(deps.db));
  api.route("/account", accountRoutes(deps.db));
  api.route("/account", accountDeletionRoute(deps.db, deps.raw, resolver, deps.identityDeleter ?? noIdentityDeleter));
  // Everything that touches owner data lives under /api; unknown paths elsewhere are plain 404s.
  app.route("/api", api);

  return app;
}

export type App = ReturnType<typeof createApp>;
