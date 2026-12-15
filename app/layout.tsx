import type { Metadata } from "next";
import { anybody, archivo } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Luminol",
  description: "Follow money between Solana wallets and share the result as a case anyone can check.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anybody.variable} ${archivo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
