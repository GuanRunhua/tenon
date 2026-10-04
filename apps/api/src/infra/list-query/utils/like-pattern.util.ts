// PostgreSQL's default LIKE escape is backslash; user wildcards must remain literal characters.
export function escapeLikePattern(value: string) {
  return value.replaceAll(/[\\%_]/g, "\\$&");
}
