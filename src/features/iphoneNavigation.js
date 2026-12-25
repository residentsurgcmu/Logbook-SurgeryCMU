export function iphoneHomeScreen(browser) {
  return /\biPhone\b/i.test(browser.navigator.userAgent) &&
    (browser.navigator.standalone === true ||
      browser.matchMedia?.("(display-mode: standalone)")?.matches === true);
}

// Keep only top-level RC destinations in memory, never URLs, drafts or record IDs.
export function visit(trail, page) {
  if (trail.pages[trail.index] === page) return trail;
  const pages = [...trail.pages.slice(0, trail.index + 1), page].slice(-40);
  return { pages, index: pages.length - 1 };
}

export function shareHome(location) {
  return { title: "Resident Corner", url: new URL("/", location.origin).href };
}
