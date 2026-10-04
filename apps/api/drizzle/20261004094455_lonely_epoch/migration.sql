ALTER TABLE "user_preferences" ADD COLUMN "theme_mode" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "brand_color" text DEFAULT '#245fd4' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "layout" jsonb DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_theme_mode_check" CHECK ("theme_mode" in ('light', 'dark', 'system'));--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_brand_color_check" CHECK ("brand_color" ~ '^#[0-9a-f]{6}$');--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_layout_check" CHECK (jsonb_typeof("layout") = 'object');