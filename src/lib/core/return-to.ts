/** Accept only same-site absolute paths for post-auth redirects. */
export function safeReturnPath(value: string | null | undefined, fallback = "/start") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
