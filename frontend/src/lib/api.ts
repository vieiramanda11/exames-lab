import { getAccessToken } from "@auth0/nextjs-auth0/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";

export type UserRole = "patient" | "doctor";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: UserRole;
  crm?: string;
  onboardedAt?: string;
  createdAt: string;
};

export class ApiError extends Error {
  statusCode: number;
  error: string;

  constructor(statusCode: number, message: string, error: string) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.error = error;
  }
}

/** Fetch against the backend API with the Auth0 access token attached. */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getAccessToken();

  // With FormData the browser must set Content-Type itself (multipart boundary).
  const isFormData = options.body instanceof FormData;

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    try {
      const body = JSON.parse(text) as { statusCode?: number; message?: string; error?: string };
      throw new ApiError(
        body.statusCode ?? response.status,
        body.message ?? `Request failed: ${response.status}`,
        body.error ?? response.statusText,
      );
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(response.status, text || `Request failed: ${response.status}`, response.statusText);
    }
  }

  return response.json() as Promise<T>;
}
