import { getAccessToken } from "@auth0/nextjs-auth0/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";
const AUTH0_AUDIENCE = process.env.NEXT_PUBLIC_AUTH0_AUDIENCE;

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

export type FollowUser = {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: UserRole;
  crm?: string;
  followedAt: string;
};

export type FollowList = {
  followers: FollowUser[];
  following: FollowUser[];
};

export type ShareInvite = {
  id: string;
  token: string;
  expiresAt?: string;
  revokedAt?: string;
  createdAt: string;
  acceptedCount: number;
};

export type SharingAccessUser = {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: UserRole;
  crm?: string;
};

export type SharingAccess = {
  id: string;
  owner: SharingAccessUser;
  viewer: SharingAccessUser;
  inviteId?: string;
  createdAt: string;
};

export type SharingAccessList = {
  granted: SharingAccess[];
  received: SharingAccess[];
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
  const token = await getAccessToken(
    AUTH0_AUDIENCE ? { audience: AUTH0_AUDIENCE } : undefined,
  );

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

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export async function listFollows(): Promise<FollowList> {
  return apiFetch<FollowList>("/users/follows", { cache: "no-store" });
}

export async function followUser(targetUserId: string): Promise<FollowUser> {
  return apiFetch<FollowUser>(`/users/follows/${encodeURIComponent(targetUserId)}`, {
    method: "POST",
  });
}

export async function unfollowUser(targetUserId: string): Promise<void> {
  await apiFetch(`/users/follows/${encodeURIComponent(targetUserId)}`, {
    method: "DELETE",
  });
}

export async function createInvite(): Promise<ShareInvite> {
  return apiFetch<ShareInvite>("/sharing/invites", { method: "POST" });
}

export async function listInvites(): Promise<ShareInvite[]> {
  return apiFetch<ShareInvite[]>("/sharing/invites", { cache: "no-store" });
}

export async function revokeInvite(inviteId: string): Promise<ShareInvite> {
  return apiFetch<ShareInvite>(`/sharing/invites/${encodeURIComponent(inviteId)}`, {
    method: "DELETE",
  });
}

export async function acceptInvite(token: string): Promise<SharingAccess> {
  return apiFetch<SharingAccess>("/sharing/invites/accept", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export async function listSharingAccesses(): Promise<SharingAccessList> {
  return apiFetch<SharingAccessList>("/sharing/accesses", { cache: "no-store" });
}
