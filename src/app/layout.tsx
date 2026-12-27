import ModernUiEnhancer from "@/components/ModernUiEnhancer";
import Live2DMascot from "@/components/Live2DMascot";
import type { Metadata } from "next";
import { LocaleProvider } from "@/components/LocaleProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "MilkyTube 粉丝站 | みるきぃ Fan Portal",
  description: "非官方 MilkyTube (みるきぃ / 宇宙猫耳族) 跨平台直播日历、专属歌台与档案门户",
};

const CSP_CONTENT = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.hdslb.com https://*.supabase.co https://i.ytimg.com https://static-cdn.jtvnw.net https://pbs.twimg.com https://abs.twimg.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com",
  "frame-src 'self' https://challenges.cloudflare.com https://player.bilibili.com https://www.youtube.com https://player.twitch.tv",
  "media-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <meta httpEquiv="Content-Security-Policy" content={CSP_CONTENT} />
      </head>
      <body className="min-h-screen antialiased">
        <ModernUiEnhancer />
        <LocaleProvider>{children}</LocaleProvider>
              <Live2DMascot />
      </body>
    </html>
  );
}
