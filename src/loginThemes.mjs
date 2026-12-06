export const LOGIN_THEME_IDS = Object.freeze(["horizon", "index", "aperture", "suture", "fold"]);
export const THEME_PREFERENCE_KEY = "rc:appearance:preferred:v1";

function read(storage, key) {
  try { return storage?.getItem(key); } catch { return null; }
}

function write(storage, key, value) {
  try { storage?.setItem(key, value); } catch { /* Appearance also works in memory. */ }
}

function validTheme(id) {
  return LOGIN_THEME_IDS.includes(id) ? id : null;
}

function lastShuffledTheme(storage) {
  try { return validTheme(JSON.parse(read(storage, "rc:login:appearance:v2"))?.last); }
  catch { return null; }
}

// The preference belongs to this browser so it is available before authentication.
export function createAppearancePreference({ storage, tabStorage, locks, random = Math.random } = {}) {
  const saved = () => validTheme(read(storage, THEME_PREFERENCE_KEY));
  let active = saved() || validTheme(read(tabStorage, THEME_PREFERENCE_KEY));

  function select(id) {
    if (!validTheme(id)) return active;
    active = id;
    write(storage, THEME_PREFERENCE_KEY, id);
    write(tabStorage, THEME_PREFERENCE_KEY, id);
    return id;
  }

  function initialize() {
    const existing = saved() || active || validTheme(read(tabStorage, "rc:appearance:visit:v1")) || lastShuffledTheme(storage);
    return select(existing || LOGIN_THEME_IDS[Math.floor(random() * LOGIN_THEME_IDS.length)]);
  }

  return {
    current: () => active,
    select,
    async resolve() {
      const existing = saved();
      if (existing) {
        active = existing;
        return active;
      }
      // Two new tabs should agree on the first draw.
      if (locks?.request) {
        try { return await locks.request(THEME_PREFERENCE_KEY, initialize); }
        catch { /* Fall back when the browser denies Web Locks. */ }
      }
      return initialize();
    },
    sync() {
      const id = saved();
      if (id) {
        active = id;
        write(tabStorage, THEME_PREFERENCE_KEY, id);
      }
      return active;
    },
  };
}
