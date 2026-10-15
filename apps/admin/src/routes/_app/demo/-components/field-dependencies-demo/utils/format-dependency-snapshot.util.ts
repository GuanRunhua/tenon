// Demo fixtures are plain values; retain undefined rather than silently dropping its positions in JSON.
export function formatDependencySnapshot(value: unknown, indentation = 0): string {
  if (value === undefined) {
    return "undefined";
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "undefined";
  }
  const padding = " ".repeat(indentation);
  const childPadding = `${padding}  `;
  if (Array.isArray(value)) {
    const values: readonly unknown[] = value;
    return `[${Array.from(values, (item) => formatDependencySnapshot(item, indentation)).join(", ")}]`;
  }
  return `{\n${Object.entries(value)
    .map(
      ([key, item]) =>
        `${childPadding}${JSON.stringify(key)}: ${formatDependencySnapshot(item, indentation + 2)}`,
    )
    .join(",\n")}\n${padding}}`;
}
