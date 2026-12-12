// Keeps the control's row height stable while a lazy-loaded TenonForm field chunk settles.
export function TenonFormControlFallback() {
  return <div className="h-(--form-control-height)" data-tenon-form-loading="" aria-busy="true" />;
}
