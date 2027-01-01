import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertServerStartupEnv } = await import(
      "@/lib/config/env.server"
    );
    assertServerStartupEnv();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  const message = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : "UnknownError";
  console.error("[server-request-error]", {
    name,
    message,
    method: request.method,
    path: request.path,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
