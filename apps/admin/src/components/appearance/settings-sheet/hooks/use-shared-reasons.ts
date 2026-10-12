import { useId } from "react";

// Precompute each section's consecutive reasons during render; no mutable callback escapes it.
export function useSharedReasons(
  sections: readonly Record<string, string | undefined>[],
): Record<string, { reason?: string; reasonId?: string }> {
  const id = useId();
  return Object.fromEntries(
    sections.flatMap((section, sectionIndex) => {
      const rows = Object.entries(section);
      return rows.map(([key, reason], index) => {
        if (!reason) {
          return [key, {}];
        }
        let firstIndex = index;
        while (firstIndex > 0 && rows[firstIndex - 1]?.[1] === reason) {
          firstIndex -= 1;
        }
        return [
          key,
          {
            reason: firstIndex === index ? reason : undefined,
            reasonId: `${id}-${sectionIndex}-${firstIndex}-reason`,
          },
        ];
      });
    }),
  );
}
