// A full page load replaces the document, so no request, timer or queued write started in it
// survives; ending a session relies on that instead of checking each one.
export function startPageLoad(href: string) {
  const target = new URL(href, window.location.href);
  const current = new URL(window.location.href);
  target.hash = "";
  current.hash = "";
  // Assigning the current address with a fragment only scrolls the document, so reload it instead.
  if (href.includes("#") && target.href === current.href) {
    window.location.reload();
    return;
  }
  window.location.assign(href);
}
