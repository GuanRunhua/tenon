import { page } from "vite-plus/test/browser";

// The shared helpers of the split TenonTable header tests: a column's sort button and the opacity
// of its idle sort and filter icons.

export function sortButton(name: string) {
  return page.getByRole("button", {
    name: new RegExp(`^(Sort|Restore default sorting for) ${name}`),
  });
}
// Opacity is the whole effect: hidden icons keep their names, space and hit areas.
export function sortIcon(name: string) {
  return getComputedStyle(sortButton(name).element().querySelector("svg") ?? document.body).opacity;
}
export function filterIcon(name: string) {
  return getComputedStyle(
    page
      .getByRole("button", { name: new RegExp(`^Filter ${name}`) })
      .element()
      .closest("[data-header-filter]") ?? document.body,
  ).opacity;
}
