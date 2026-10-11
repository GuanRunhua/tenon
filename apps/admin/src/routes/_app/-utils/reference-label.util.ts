// An unnamed reference shows its random UUID tail: UUIDv7 prefixes encode creation time, so rows
// created together share them.
export function getShortReferenceLabel(id: string) {
  return `…${id.slice(-8)}`;
}
