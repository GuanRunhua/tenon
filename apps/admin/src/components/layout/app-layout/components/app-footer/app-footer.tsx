import { useAppFrame } from "../../hooks/use-app-frame.ts";
import { APP_FOOTER_LINKS, APP_FOOTER_TEXT } from "./constants/app-footer.constants.ts";

export function AppFooter() {
  const { layout, geometry } = useAppFrame();
  return (
    <footer
      data-app-footer=""
      data-fixed={layout.isFooterFixed}
      className="app-footer"
      style={
        layout.isFooterFixed
          ? {
              left: geometry.contentLeft,
              width: geometry.contentWidth || undefined,
            }
          : undefined
      }
    >
      <span>{APP_FOOTER_TEXT}</span>
      {APP_FOOTER_LINKS.map((link) => (
        <a key={link.href} href={link.href}>
          {link.label}
        </a>
      ))}
    </footer>
  );
}
