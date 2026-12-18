import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AuthFormBoundary } from "../../auth-form-boundary";

export const metadata: Metadata = {
  title: "Create account — Belpatri",
};

export default function SignUpPage() {
  return (
    <AuthFormBoundary>
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        fallbackRedirectUrl="/account"
      />
    </AuthFormBoundary>
  );
}
