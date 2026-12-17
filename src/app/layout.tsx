import type { Metadata } from "next";
import "@ui-sdk/core/web.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Morning brief — service usage",
  description: "Thirty days of usage across eight services, reduced to what needs attention first.",
};

const themeScript = `(function(){try{var m=localStorage.getItem("theme");var t=m==="light"||m==="dark"?m:(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
