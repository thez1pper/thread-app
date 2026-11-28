import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { ApiRequestError } from "./api/client";
import { router } from "./app/router";
import { setUpdateAvailable } from "./app/update-store";
import { ClerkAuthProvider } from "./auth/ClerkAuthProvider";
import "./design/app.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Client errors are final; only transport failures are retried.
      retry: (count, err) => !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
      staleTime: 10_000,
    },
    mutations: { retry: false },
  },
});

async function pickAuthProvider(): Promise<(props: { children: ReactNode }) => ReactNode> {
  // Dead-code eliminated in production builds: both flags are compile-time constants. A production bundle contains the
  // dev provider only when VITE_ALLOW_DEV_AUTH_IN_BUILD=1 is set explicitly at build time (performance measurement,
  // scripts/perf-lighthouse.mjs); such a bundle keeps the "DEV MODE" banner and only works against an API in test mode.
  if ((import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEV_AUTH_IN_BUILD === "1") && import.meta.env.VITE_AUTH_MODE === "dev") {
    const { DevAuthProvider } = await import("./auth/DevAuthProvider");
    return DevAuthProvider;
  }
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    return () => (
      <div className="auth-wrap">
        <div className="glass auth-card">
          <h1>Configuration required</h1>
          <p>VITE_CLERK_PUBLISHABLE_KEY is not set. See docs/setup.md.</p>
        </div>
      </div>
    );
  }
  return ({ children }) => <ClerkAuthProvider publishableKey={publishableKey}>{children}</ClerkAuthProvider>;
}

const AuthProvider = await pickAuthProvider();

// Installable shell: the service worker caches static assets only, never API responses (see public/sw.js).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        // A newer worker installed behind a running page: offer a reload instead of swapping silently.
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdateAvailable();
          });
        });
      })
      .catch(() => undefined);
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div className="bg-mesh" aria-hidden="true" />
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
