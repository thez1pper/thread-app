import { createTestDb, type TestDb } from "@thread/db/testing";
import { createApp, type App, type AppDeps } from "../src/app.js";
import { createOwnerResolver } from "../src/auth/middleware.js";
import {
  createTestJwksVerifier,
  createTestTokenIssuer,
  generateTestKeyPair,
  type IssueTokenInput,
  type TestTokenIssuer,
} from "../src/auth/verify.js";
import { loadConfig, type AppConfig } from "../src/config.js";
import { createLogger } from "../src/lib/logger.js";

export const WEB_ORIGIN = "https://web.test";
export const ISSUER = "https://issuer.test";

export type Role = "app" | "admin";

export interface CallOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface TestContext {
  app: App;
  db: TestDb;
  config: AppConfig;
  logs: string[];
  ownerA: string;
  ownerB: string;
  issuer: TestTokenIssuer;
  tokenFor(sub: string, opts?: Partial<Omit<IssueTokenInput, "sub">>): Promise<string>;
  call(method: string, path: string, opts?: CallOptions): Promise<Response>;
  json<T = unknown>(method: string, path: string, opts?: CallOptions): Promise<{ status: number; body: T; headers: Headers }>;
  close(): Promise<void>;
}

/**
 * Full API wired to an in-memory database and a local JWKS.
 * role "app": queries run as the restricted role (RLS enforced).
 * role "admin": queries run as superuser (RLS bypassed) – proves the repository filters alone.
 */
/** Thursday 2026-11-26, 13:00 in Berlin – the fixed clock used by habit tests. */
export const FIXED_NOW = new Date("2026-11-26T12:00:00Z");

export async function createTestContext(opts: { role: Role; devTokens?: boolean; now?: () => Date; push?: AppDeps["push"] } = { role: "app" }): Promise<TestContext> {
  const db = await createTestDb();
  const keys = await generateTestKeyPair();
  const verifier = await createTestJwksVerifier({ publicKeyPem: keys.publicKeyPem, issuer: ISSUER, authorizedParties: [WEB_ORIGIN] });
  const issuer = await createTestTokenIssuer({ privateKeyPem: keys.privateKeyPem, issuer: ISSUER, defaultAzp: WEB_ORIGIN });
  const logs: string[] = [];
  const logger = createLogger({
    level: "info",
    destination: {
      write(msg: string) {
        logs.push(msg);
      },
    },
  });
  const config = loadConfig({
    NODE_ENV: "test",
    WEB_ORIGIN,
    DB_DRIVER: "pglite",
    AUTH_MODE: "test-jwks",
    TEST_JWT_PUBLIC_KEY: keys.publicKeyPem,
    TEST_JWT_PRIVATE_KEY: keys.privateKeyPem,
    TEST_JWT_ISSUER: ISSUER,
  });

  const ownerA = await db.createOwner("user_a", "a@example.com");
  const ownerB = await db.createOwner("user_b", "b@example.com");
  if (opts.role === "app") await db.asApp();

  const app = createApp({
    config,
    db: db.db,
    raw: db.raw,
    verifier,
    logger,
    ownerResolver: createOwnerResolver(db.raw, 0),
    devTokenIssuer: opts.devTokens ? issuer : undefined,
    now: opts.now,
    push: opts.push ?? null,
  });

  const call = async (method: string, path: string, o: CallOptions = {}): Promise<Response> =>
    app.request(path, {
      method,
      headers: {
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
        ...(o.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(o.headers ?? {}),
      },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    });

  return {
    app,
    db,
    config,
    logs,
    ownerA,
    ownerB,
    issuer,
    tokenFor: (sub, o) => issuer.issue({ sub, ...o }),
    call,
    async json(method, path, o) {
      const res = await call(method, path, o);
      const text = await res.text();
      return { status: res.status, body: (text ? JSON.parse(text) : null) as never, headers: res.headers };
    },
    close: () => db.close(),
  };
}

export const NOTE_ID_1 = "11111111-1111-4111-8111-111111111111";
export const NOTE_ID_2 = "22222222-2222-4222-8222-222222222222";
export const RANDOM_ID = "99999999-9999-4999-8999-999999999999";
