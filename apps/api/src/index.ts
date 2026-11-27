import { createClerkClient } from "@clerk/backend";
import { serve } from "@hono/node-server";
import { addOwner, migrate, openPg, openPglite, type DbHandle } from "@thread/db";
import { createApp } from "./app.js";
import type { IdentityDeleter } from "./routes/ops.js";
import { createWebPushSender, startReminderScheduler, type PushSender } from "./services/reminders.js";
import {
  createClerkVerifier,
  createTestJwksVerifier,
  createTestTokenIssuer,
  generateTestKeyPair,
  type TestTokenIssuer,
  type TokenVerifier,
} from "./auth/verify.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./lib/logger.js";
import { DEV_GUEST_CLERK_USER_ID } from "./routes/dev.js";

const config = loadConfig();
const logger = createLogger({ level: config.logLevel });

const handle: DbHandle = config.dbDriver === "pglite" ? await openPglite(config.pgliteDataDir) : await openPg(config.databaseUrl!);
logger.info({ driver: handle.driver }, "database opened");

if (config.autoMigrate) {
  const ran = await migrate(handle, { log: (m) => logger.info(m) });
  logger.info({ applied: ran.length }, "migrations checked");
}

let verifier: TokenVerifier;
let devTokenIssuer: TestTokenIssuer | undefined;

if (config.authMode === "clerk") {
  verifier = createClerkVerifier({ jwtKey: config.clerk!.jwtKey, issuer: config.clerk!.issuer, authorizedParties: [config.webOrigin] });
} else {
  const t = config.testJwks!;
  const keys = t.publicKeyPem && t.privateKeyPem ? { publicKeyPem: t.publicKeyPem, privateKeyPem: t.privateKeyPem } : await generateTestKeyPair();
  verifier = await createTestJwksVerifier({ publicKeyPem: keys.publicKeyPem, issuer: t.issuer, authorizedParties: [config.webOrigin] });
  devTokenIssuer = await createTestTokenIssuer({ privateKeyPem: keys.privateKeyPem, issuer: t.issuer, defaultAzp: config.webOrigin });
  logger.warn({ authMode: config.authMode }, "development identity provider active – never use in production");
  if (handle.driver === "pglite") {
    // Provision the fixed development owner; the guest identity stays off the allowlist on purpose.
    await addOwner(handle.raw, { clerkUserId: config.devOwnerClerkUserId, email: "owner@dev.local" });
    logger.info({ owner: config.devOwnerClerkUserId, guest: DEV_GUEST_CLERK_USER_ID }, "development identities ready");
  }
}

if (handle.driver === "pglite") {
  // PGlite connects as a superuser; drop to the application role so RLS applies in development too.
  await handle.raw.exec("SET ROLE thread_app");
}

let identityDeleter: IdentityDeleter | undefined;
if (config.authMode === "clerk" && config.clerk?.secretKey) {
  const clerk = createClerkClient({ secretKey: config.clerk.secretKey });
  identityDeleter = {
    async deleteIdentity(clerkUserId) {
      await clerk.users.deleteUser(clerkUserId);
      return true;
    },
  };
}

// Daily reminders need VAPID keys; without them the feature is reported as unavailable and nothing is scheduled.
let push: { publicKey: string; send: PushSender } | null = null;
if (config.push) push = { publicKey: config.push.publicKey, send: await createWebPushSender(config.push) };

const app = createApp({ config, db: handle.db, raw: handle.raw, verifier, logger, devTokenIssuer, identityDeleter, push });

const server = serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  logger.info({ port: info.port, env: config.nodeEnv, reminders: push !== null }, "api listening");
});
const stopReminders = push ? startReminderScheduler({ db: handle.db, now: () => new Date(), send: push.send, logger }) : null;

const shutdown = (signal: string) => {
  logger.info({ signal }, "shutting down");
  stopReminders?.();
  server.close(() => {
    handle.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5_000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
