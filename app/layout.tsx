import type { Metadata } from "next";
import { anybody, archivo } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Luminol",
  description: "See which wallets trade a Solana token, where the money goes, and share the breakdown as a link.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anybody.variable} ${archivo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
