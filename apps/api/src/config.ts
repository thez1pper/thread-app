import { z } from "zod";

export class ConfigError extends Error {
  override name = "ConfigError";
}

const Bool = z.preprocess(
  (v) => (typeof v === "string" ? ["1", "true", "yes", "on"].includes(v.toLowerCase()) : v),
  z.boolean(),
);

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8787),
  LOG_LEVEL: z.string().default("info"),
  /** Exact origin of the web app, e.g. https://thread.example.com – used for CORS and token audience checks. */
  WEB_ORIGIN: z.url(),

  DB_DRIVER: z.enum(["pg", "pglite"]).default("pg"),
  DATABASE_URL: z.string().min(1).optional(),
  PGLITE_DATA_DIR: z.string().default(".data/dev"),
  AUTO_MIGRATE: Bool.optional(),

  AUTH_MODE: z.enum(["clerk", "test-jwks"]).default("clerk"),
  CLERK_JWT_KEY: z.string().min(1).optional(),
  CLERK_ISSUER: z.url().optional(),
  /** Backend API key – only needed for account deletion (removing the identity at Clerk). */
  CLERK_SECRET_KEY: z.string().min(1).optional(),
  TEST_JWT_PUBLIC_KEY: z.string().min(1).optional(),
  TEST_JWT_PRIVATE_KEY: z.string().min(1).optional(),
  TEST_JWT_ISSUER: z.url().default("https://test-issuer.local"),
  DEV_OWNER_CLERK_USER_ID: z.string().min(1).default("user_dev_owner"),

  /** Web Push (daily reminders). All three or none; without them reminders are simply unavailable. */
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().regex(/^(mailto:|https:)/, "VAPID_SUBJECT must be a mailto: or https: URL").optional(),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  logLevel: string;
  webOrigin: string;
  dbDriver: "pg" | "pglite";
  databaseUrl: string | null;
  pgliteDataDir: string;
  autoMigrate: boolean;
  authMode: "clerk" | "test-jwks";
  clerk: { jwtKey: string; issuer: string; secretKey: string | null } | null;
  testJwks: { publicKeyPem: string | null; privateKeyPem: string | null; issuer: string } | null;
  devOwnerClerkUserId: string;
  push: { publicKey: string; privateKey: string; subject: string } | null;
}

/** Parse and cross-validate environment variables. Throws ConfigError for unsafe combinations. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new ConfigError(`Invalid environment: ${issues}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === "production";

  if (isProd && e.AUTH_MODE !== "clerk") throw new ConfigError("AUTH_MODE=test-jwks is not allowed in production");
  if (isProd && e.DB_DRIVER !== "pg") throw new ConfigError("DB_DRIVER=pglite is not allowed in production");
  if (e.DB_DRIVER === "pg" && !e.DATABASE_URL) throw new ConfigError("DATABASE_URL is required when DB_DRIVER=pg");
  if (e.AUTH_MODE === "clerk" && (!e.CLERK_JWT_KEY || !e.CLERK_ISSUER)) {
    throw new ConfigError("CLERK_JWT_KEY and CLERK_ISSUER are required when AUTH_MODE=clerk");
  }
  if ((e.TEST_JWT_PUBLIC_KEY && !e.TEST_JWT_PRIVATE_KEY) || (!e.TEST_JWT_PUBLIC_KEY && e.TEST_JWT_PRIVATE_KEY)) {
    throw new ConfigError("TEST_JWT_PUBLIC_KEY and TEST_JWT_PRIVATE_KEY must be set together");
  }
  const vapidSet = [e.VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY, e.VAPID_SUBJECT].filter(Boolean).length;
  if (vapidSet !== 0 && vapidSet !== 3) throw new ConfigError("VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set together");

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    webOrigin: new URL(e.WEB_ORIGIN).origin,
    dbDriver: e.DB_DRIVER,
    databaseUrl: e.DATABASE_URL ?? null,
    pgliteDataDir: e.PGLITE_DATA_DIR,
    autoMigrate: e.AUTO_MIGRATE ?? e.DB_DRIVER === "pglite",
    authMode: e.AUTH_MODE,
    clerk: e.AUTH_MODE === "clerk" ? { jwtKey: e.CLERK_JWT_KEY!, issuer: e.CLERK_ISSUER!, secretKey: e.CLERK_SECRET_KEY ?? null } : null,
    testJwks:
      e.AUTH_MODE === "test-jwks"
        ? { publicKeyPem: e.TEST_JWT_PUBLIC_KEY ?? null, privateKeyPem: e.TEST_JWT_PRIVATE_KEY ?? null, issuer: e.TEST_JWT_ISSUER }
        : null,
    devOwnerClerkUserId: e.DEV_OWNER_CLERK_USER_ID,
    push: vapidSet === 3 ? { publicKey: e.VAPID_PUBLIC_KEY!, privateKey: e.VAPID_PRIVATE_KEY!, subject: e.VAPID_SUBJECT! } : null,
  };
}
