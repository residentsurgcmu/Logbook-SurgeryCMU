// Accept only a configured HTTPS root. Never forward the current URL or session.
export function systemRoot(value) {
  if (typeof value !== "string" || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    const labels = url.hostname.split(".");
    return labels.length > 1 && labels.every(part => part && !part.startsWith("-") && !part.endsWith("-")) ? url.href : null;
  } catch {
    return null;
  }
}

export const canSwitch = (role, destination) =>
  (role === "resident" || role === "staff") && Boolean(systemRoot(destination));
