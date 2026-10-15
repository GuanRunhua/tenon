import type { ReactNode } from "react";

// Section tabs under the page title; "page tabs" is the app's tab bar. The page owns the value,
// such as a hash or a search parameter.
export type SectionTabs = {
  // Accessible name of the tab list.
  label: string;
  items: readonly { value: string; label: ReactNode; disabled?: boolean }[];
  value: string;
  onValueChange: (value: string) => void;
};
