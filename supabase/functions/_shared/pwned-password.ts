// Leaked-password check using the Have I Been Pwned range API (k-anonymity).
// Only the first 5 hex characters of the SHA-1 hash leave the server; the password never does.
// If the service is slow or unavailable the check returns "unknown" so sign-up is not blocked.

export type PwnedResult = "pwned" | "clean" | "unknown";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function sha1Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function checkPwnedPassword(
  password: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 3000,
): Promise<PwnedResult> {
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "copiloto-financeiro-auth" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return "unknown";
    const body = await response.text();
    for (const line of body.split("\n")) {
      const [candidate, count] = line.trim().split(":");
      if (candidate === suffix && Number(count) > 0) return "pwned";
    }
    return "clean";
  } catch {
    return "unknown";
  }
}
