import { Outlet } from "@tanstack/react-router";

// Only pathname/refresh owns business remounts; the surrounding visual boundary stays mounted.
export function PageOutlet() {
  return <Outlet />;
}
