import { verifyToken as clerkVerifyToken } from "@clerk/backend";
import { exportPKCS8, exportSPKI, generateKeyPair, importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";

export interface VerifiedIdentity {
  clerkUserId: string;
  sessionId: string | null;
}

export class AuthError extends Error {
  override name = "AuthError";
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message);
  }
}

export interface TokenVerifier {
  /** Resolves the identity behind a bearer token or throws AuthError. Never throws anything else for bad input. */
  verify(token: string): Promise<VerifiedIdentity>;
}

// ---- Production: Clerk session tokens, verified networklessly with the instance's public key ----

export function createClerkVerifier(opts: { jwtKey: string; issuer: string; authorizedParties: string[] }): TokenVerifier {
  return {
    async verify(token) {
      const options: Parameters<typeof clerkVerifyToken>[1] = {
        jwtKey: opts.jwtKey,
        authorizedParties: opts.authorizedParties,
        // Accepted by current versions; harmless if ignored since jwtKey already pins the instance.
        ...({ issuer: opts.issuer } as object),
      };
      // Shape: { data: JwtPayload } | { errors: [TokenVerificationError] } – narrowed explicitly so a
      // type-level change in the SDK can never make a failed verification look like a success.
      const result = (await clerkVerifyToken(token, options)) as {
        data?: Record<string, unknown>;
        errors?: Array<{ reason?: string; message?: string }>;
      };
      if (result.errors?.length || !result.data) {
        throw new AuthError("Invalid token", result.errors?.[0]?.reason ?? "clerk_verification_failed");
      }
      const { sub, sid } = result.data;
      if (typeof sub !== "string" || sub.length === 0) throw new AuthError("Token without subject", "missing_sub");
      return { clerkUserId: sub, sessionId: typeof sid === "string" ? sid : null };
    },
  };
}

// ---- Tests & local development: RS256 tokens signed by a local key pair ----

export interface TestKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
}

export async function generateTestKeyPair(): Promise<TestKeyPair> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  return { publicKeyPem: await exportSPKI(publicKey), privateKeyPem: await exportPKCS8(privateKey) };
}

export async function createTestJwksVerifier(opts: {
  publicKeyPem: string;
  issuer: string;
  authorizedParties: string[];
}): Promise<TokenVerifier> {
  const key = await importSPKI(opts.publicKeyPem, "RS256");
  return {
    async verify(token) {
      let payload;
      try {
        ({ payload } = await jwtVerify(token, key, { issuer: opts.issuer, algorithms: ["RS256"], clockTolerance: 5 }));
      } catch (e) {
        throw new AuthError("Invalid token", (e as { code?: string }).code ?? "jwt_invalid");
      }
      if (typeof payload.sub !== "string" || payload.sub.length === 0) throw new AuthError("Token without subject", "missing_sub");
      if (typeof payload.azp !== "string" || !opts.authorizedParties.includes(payload.azp)) {
        throw new AuthError("Unauthorized party", "azp_mismatch");
      }
      return { clerkUserId: payload.sub, sessionId: typeof payload.sid === "string" ? payload.sid : null };
    },
  };
}

export interface IssueTokenInput {
  sub: string;
  azp?: string;
  iss?: string;
  sid?: string;
  /** Negative values produce an already-expired token (for tests). */
  expiresInSeconds?: number;
}

export interface TestTokenIssuer {
  issue(input: IssueTokenInput): Promise<string>;
}

export async function createTestTokenIssuer(opts: { privateKeyPem: string; issuer: string; defaultAzp: string }): Promise<TestTokenIssuer> {
  const key = await importPKCS8(opts.privateKeyPem, "RS256");
  return {
    async issue(input) {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({ azp: input.azp ?? opts.defaultAzp, sid: input.sid ?? `sess_${input.sub}` })
        .setProtectedHeader({ alg: "RS256", typ: "JWT" })
        .setIssuer(input.iss ?? opts.issuer)
        .setSubject(input.sub)
        .setIssuedAt(now)
        .setExpirationTime(now + (input.expiresInSeconds ?? 60))
        .sign(key);
    },
  };
}
