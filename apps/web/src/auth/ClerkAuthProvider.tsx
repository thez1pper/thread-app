import { ClerkProvider, SignIn, useAuth } from "@clerk/react";
import { useMemo, type ReactNode } from "react";
import { AuthContext, type AuthClient } from "./AuthContext";

/** Clerk components restyled to the Glass tokens without pulling in @clerk/themes. */
export const clerkAppearance = {
  variables: {
    colorBackground: "#121626",
    colorText: "#F1F3F8",
    colorTextSecondary: "#9AA3B5",
    colorPrimary: "#8B5CF6",
    colorInputBackground: "rgba(255,255,255,0.07)",
    colorInputText: "#F1F3F8",
    colorNeutral: "#F1F3F8",
    borderRadius: "14px",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  },
  elements: {
    card: { boxShadow: "inset 0 1px 0 rgba(255,255,255,0.09), 0 8px 24px rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.13)" },
    footer: { display: "none" },
  },
};

function ClerkBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const client = useMemo<AuthClient>(
    () => ({
      mode: "clerk",
      status: !isLoaded ? "loading" : isSignedIn ? "signed-in" : "signed-out",
      getToken: () => getToken(),
      signOut: async () => {
        await signOut();
      },
    }),
    [isLoaded, isSignedIn, getToken, signOut],
  );
  return <AuthContext.Provider value={client}>{children}</AuthContext.Provider>;
}

export function ClerkAuthProvider({ publishableKey, children }: { publishableKey: string; children: ReactNode }) {
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/sign-in"
      signInFallbackRedirectUrl="/today"
      afterSignOutUrl="/sign-in"
      appearance={clerkAppearance}
    >
      <ClerkBridge>{children}</ClerkBridge>
    </ClerkProvider>
  );
}

/** Sign-in UI for the Clerk mode; sign-up is intentionally not offered (invite-only instance). */
export function ClerkSignIn() {
  return <SignIn routing="path" path="/sign-in" appearance={clerkAppearance} />;
}
