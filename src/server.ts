import { createApp, pool } from "./app.ts";
import { env } from "./env.ts";

const app = await createApp();

const server = app.listen(env.port, () => {
  console.log(`[${env.nodeEnv}] listening on http://localhost:${env.port} (auth: ${env.authMode})`);
});

function shutdown(signal: string): void {
  console.log(`[${signal}] shutting down`);
  const force = setTimeout(() => {
    console.error("[shutdown] timed out after 10s");
    process.exit(1);
  }, 10_000);
  force.unref();

  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => shutdown(signal));
}
