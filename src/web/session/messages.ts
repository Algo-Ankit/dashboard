const signInMessages: Record<string, string> = {
  INVALID_CREDENTIALS: "The email or password is wrong.",
  RATE_LIMITED: "Too many tries. Wait a few minutes, then try again.",
  AUTH_UNAVAILABLE: "We cannot log you in right now. Try again in a minute.",
  NO_STORE: "This account has no store yet. Ask PersAI to set it up.",
  SEVERAL_STORES:
    "This account has more than one store. The dashboard works with one. Ask PersAI for help.",
};

const OFFLINE = "You are offline. Check your internet connection and try again.";

export function signInMessage(code: string, online: boolean): string {
  if (!online) return OFFLINE;
  return signInMessages[code] ?? "We could not log you in. Try again in a minute.";
}

export function openingMessage(online: boolean): string {
  return online ? "Something went wrong on our side. Try again." : OFFLINE;
}
