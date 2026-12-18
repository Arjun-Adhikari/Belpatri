import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function port(): number {
  const parsed = Number(process.env.PORT ?? 8080);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT: ${process.env.PORT}`);
  }
  return parsed;
}

export type AuthMode = "dev" | "clerk";

function authMode(): AuthMode {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const raw = process.env.AUTH_MODE ?? (nodeEnv === "production" ? "clerk" : "dev");

  if (raw !== "dev" && raw !== "clerk") {
    throw new Error(`Invalid AUTH_MODE: ${raw} (expected "dev" or "clerk")`);
  }

  // The dev provider authenticates every request as a fixed local identity.
  // It must never be reachable in a deployed environment.
  if (nodeEnv === "production" && raw === "dev") {
    throw new Error("AUTH_MODE=dev is not allowed when NODE_ENV=production");
  }

  return raw;
}

const mode = authMode();

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: port(),
  databaseUrl: required("DATABASE_URL"),
  frontendUrl: optional("FRONTEND_URL") ?? "http://localhost:3000",
  authMode: mode,

  // Auth mode = "clerk" only
  clerkPublishableKey: mode === "clerk" ? required("CLERK_PUBLISHABLE_KEY") : undefined,
  clerkSecretKey: mode === "clerk" ? required("CLERK_SECRET_KEY") : undefined,
  // Optional even in clerk mode. When unset, the webhook route is not mounted
  // and users are provisioned on their first authenticated request instead.
  clerkWebhookSecret: mode === "clerk" ? optional("CLERK_WEBHOOK_SIGNING_SECRET") : undefined,

  // Auth mode = "dev" only
  devAuthSubject: optional("DEV_AUTH_SUBJECT") ?? "dev_user",
  devAuthEmail: optional("DEV_AUTH_EMAIL") ?? "dev@belpatri.local",
  devAuthName: optional("DEV_AUTH_NAME") ?? "Dev User",
} as const;
