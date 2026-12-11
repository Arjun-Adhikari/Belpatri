"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback } from "react";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export type ApiFetch = <T>(path: string, init?: RequestInit) => Promise<T>;

/**
 * Browser → Express client. The API lives on a different origin, so the Clerk
 * session cookie is useless here; we send `Authorization: Bearer <session JWT>`.
 * That is also the exact shape a Cognito-issued token has later.
 *
 * A 401 triggers one retry with a freshly minted token, because the cached token
 * can expire between render and request.
 */
export function useApiClient(): ApiFetch {
  const { getToken } = useAuth();

  return useCallback(
    async <T>(path: string, init: RequestInit = {}): Promise<T> => {
      const send = async (token: string | null): Promise<Response> => {
        const headers = new Headers(init.headers);
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
        if (init.body !== undefined && !headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
      };

      let response = await send(await getToken());
      if (response.status === 401) {
        response = await send(await getToken({ skipCache: true }));
      }

      if (!response.ok) {
        let message =
          response.statusText || `Request failed (${response.status})`;
        let code: string | undefined;
        try {
          const body = (await response.json()) as {
            error?: string;
            code?: string;
          };
          if (body.error) message = body.error;
          code = body.code;
        } catch {
          // Non-JSON error body; keep the status text.
        }
        throw new ApiError(response.status, message, code);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return (await response.json()) as T;
    },
    [getToken],
  );
}
