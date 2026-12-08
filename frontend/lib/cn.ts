export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

export function authRedirect(path: string) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") ?? "";
  const here = typeof window === "undefined" ? "" : window.location.origin;
  const publicSite = (value: string) => /^https:\/\//.test(value) && !/localhost|127\.0\.0\.1/.test(value);
  const origin = publicSite(here) ? here : publicSite(configured) ? configured : here || configured || "http://localhost:3000";
  return new URL(path, origin).toString();
}
