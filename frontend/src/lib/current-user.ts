"use client";

import { createContext, useContext } from "react";
import type { CurrentUser } from "./api";

/** Backend user loaded by the OnboardingGate; null only outside the gate. */
export const CurrentUserContext = createContext<CurrentUser | null>(null);

export function useCurrentUser(): CurrentUser | null {
  return useContext(CurrentUserContext);
}
