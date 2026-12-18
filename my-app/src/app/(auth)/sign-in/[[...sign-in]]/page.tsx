import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AuthFormBoundary } from "../../auth-form-boundary";

export const metadata: Metadata = {
  title: "Sign in — Belpatri",
};

export default function SignInPage() {
  return (
    <AuthFormBoundary>
      <SignIn
        routing="path"
        path="/sign-in"
        signUpUrl="/sign-up"
        fallbackRedirectUrl="/account"
      />
    </AuthFormBoundary>
  );
}
