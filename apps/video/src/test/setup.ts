import '@testing-library/jest-dom/vitest';

// jsdom has no layout engine; the layout shell scrolls on navigation.
Object.defineProperty(window, 'scrollTo', {
  value: () => undefined,
  writable: true,
});

// Node.js 26 exposes an experimental global localStorage that throws unless
// --localstorage-file is set, which can shadow jsdom's implementation in Vitest.
if (!window.localStorage) {
  const entries = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key);
    },
    setItem: (key, value) => {
      entries.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: storage,
  });
}
