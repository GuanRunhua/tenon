// React Compiler (oxc-transform-react) skips any function that holds `try`/`finally`, so a hook
// or component with one hands out new values on every render. They call these instead; the
// function around the call still compiles.
export function runWithCleanup<T>(body: () => T, cleanup: () => void): T {
  try {
    return body();
  } finally {
    cleanup();
  }
}

export async function runWithCleanupAsync<T>(
  body: () => Promise<T>,
  cleanup: () => void,
): Promise<T> {
  try {
    return await body();
  } finally {
    cleanup();
  }
}
