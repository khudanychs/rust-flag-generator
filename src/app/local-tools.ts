const LOCALHOST_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
  "::1",
]);

/**
 * Returns true when running on a local loopback hostname.
 */
export function isLocalhostHostname(hostname: string): boolean {
  return LOCALHOST_HOSTNAMES.has(hostname.trim().toLowerCase());
}

/**
 * Dev/localhost-only guard for internal authoring tools (/symbols, /rate).
 * Keeps `import.meta.env.DEV` inline so production Vite builds strip those routes.
 */
export function isLocalToolsEnabled(): boolean {
  return (
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    isLocalhostHostname(window.location.hostname)
  );
}
