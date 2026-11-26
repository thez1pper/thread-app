import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

const base = { WEB_ORIGIN: "https://thread.example.com/" };

describe("loadConfig", () => {
  it("refuses the test identity provider in production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", AUTH_MODE: "test-jwks", DB_DRIVER: "pg", DATABASE_URL: "postgres://x" })).toThrow(
      ConfigError,
    );
  });

  it("refuses the embedded database in production", () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: "production", AUTH_MODE: "clerk", CLERK_JWT_KEY: "k", CLERK_ISSUER: "https://x.clerk.accounts.dev", DB_DRIVER: "pglite" }),
    ).toThrow(ConfigError);
  });

  it("requires the Clerk key and issuer in clerk mode", () => {
    expect(() => loadConfig({ ...base, AUTH_MODE: "clerk", DB_DRIVER: "pglite" })).toThrow(/CLERK_JWT_KEY/);
  });

  it("requires DATABASE_URL for the pg driver", () => {
    expect(() => loadConfig({ ...base, AUTH_MODE: "test-jwks", DB_DRIVER: "pg" })).toThrow(/DATABASE_URL/);
  });

  it("accepts a local development configuration and normalises the origin", () => {
    const cfg = loadConfig({ ...base, AUTH_MODE: "test-jwks", DB_DRIVER: "pglite" });
    expect(cfg.webOrigin).toBe("https://thread.example.com");
    expect(cfg.autoMigrate).toBe(true);
    expect(cfg.clerk).toBeNull();
    expect(cfg.testJwks?.issuer).toBe("https://test-issuer.local");
  });

  it("accepts a production configuration", () => {
    const cfg = loadConfig({
      ...base,
      NODE_ENV: "production",
      AUTH_MODE: "clerk",
      CLERK_JWT_KEY: "-----BEGIN PUBLIC KEY-----",
      CLERK_ISSUER: "https://x.clerk.accounts.dev",
      DB_DRIVER: "pg",
      DATABASE_URL: "postgres://thread_api:pw@host/db",
    });
    expect(cfg.autoMigrate).toBe(false);
    expect(cfg.clerk?.issuer).toBe("https://x.clerk.accounts.dev");
  });
});
