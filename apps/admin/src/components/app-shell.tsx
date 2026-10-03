import { LanguageSelector } from "./language-selector.tsx";

export function AppShell() {
  return (
    <main>
      <div className="flex justify-end border-b border-border p-4">
        <LanguageSelector />
      </div>
    </main>
  );
}
