export const EMAIL_LOGO = {
  path: "/brand/email/logo.v2.png",
  width: 112,
  height: 22,
  alt: "Tenon",
} as const;

export const EMAIL_COLORS = {
  background: "#f4f5f8",
  text: "#18181b",
  muted: "#71717a",
} as const;

// Previews load images from the bucket's r2.dev address: bot protection on the custom domain's
// zone challenges browser image requests. r2.dev is rate-limited, so sent emails use
// EMAIL_ASSET_BASE_URL instead.
export const EMAIL_PREVIEW_ASSET_BASE_URL = "https://pub-6c52a47a6e5246e4bb3180e54e363217.r2.dev";
