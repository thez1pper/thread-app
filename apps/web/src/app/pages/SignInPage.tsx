import { Navigate } from "react-router";
import { useAuthClient } from "../../auth/AuthContext";
import { ClerkSignIn } from "../../auth/ClerkAuthProvider";
import { DevSignIn } from "../../auth/DevAuthProvider";
import { Card } from "../../design/components";

export function SignInPage() {
  const auth = useAuthClient();
  if (auth.status === "signed-in") return <Navigate to="/today" replace />;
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
