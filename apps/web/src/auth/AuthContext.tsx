import { createContext, useContext } from "react";

export type AuthStatus = "loading" | "signed-out" | "signed-in";

/** The app never talks to an identity provider directly; both providers implement this surface. */
export interface AuthClient {
  mode: "clerk" | "dev";
  status: AuthStatus;
  /** Short-lived bearer token for the API, or null when signed out. */
  getToken(): Promise<string | null>;
  signOut(): Promise<void>;
  /** Development provider only. */
  signInAs?: (user: "owner" | "guest") => Promise<void>;
  userLabel?: string;
}

export const AuthContext = createContext<AuthClient | null>(null);

export function useAuthClient(): AuthClient {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthClient must be used inside an auth provider");
  return ctx;
}
