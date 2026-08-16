import { ApiError } from "@/lib/api";

export const formatDateTime = (isoDate: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));

export function mapApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function buildInviteLink(token: string, origin?: string): string {
  const path = `/invite/${encodeURIComponent(token)}`;
  if (!origin) return path;
  return `${origin}${path}`;
}
