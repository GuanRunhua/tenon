// The characters a short reference keeps from the end of a longer one.
const SHORT_REFERENCE_LENGTH = 8;

// An unnamed reference shows its random UUID tail: UUIDv7 prefixes encode creation time, so rows
// created together share them. A reference no longer than the tail has nothing to hide and shows
// whole, without the ellipsis.
export function getShortReferenceLabel(id: string) {
  return id.length <= SHORT_REFERENCE_LENGTH ? id : `…${id.slice(-SHORT_REFERENCE_LENGTH)}`;
}
