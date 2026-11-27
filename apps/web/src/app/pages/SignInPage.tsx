import { Navigate, useLocation } from "react-router";
import { useAuthClient } from "../../auth/AuthContext";
import { ClerkSignIn } from "../../auth/ClerkAuthProvider";
import { DevSignIn } from "../../auth/DevAuthProvider";
import { Card } from "../../design/components";

export function SignInPage() {
  const auth = useAuthClient();
  const location = useLocation();
  // Back to the page that required sign-in (the gate records it); otherwise Today.
  const from = (location.state as { from?: string } | null)?.from;
  const target = from && from.startsWith("/") && from !== "/sign-in" ? from : "/today";
  if (auth.status === "signed-in") return <Navigate to={target} replace />;
  return (
    <div className="auth-wrap">
      {auth.mode === "dev" && auth.signInAs ? (
        <Card className="auth-card">
          <h1>Thread</h1>
          <p>Private workspace. Development sign-in.</p>
          <DevSignIn signInAs={auth.signInAs} />
        </Card>
      ) : (
        <ClerkSignIn />
      )}
    </div>
  );
}
