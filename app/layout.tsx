import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Orbis — AI-Powered Multi-Industry Business OS",
  description:
    "Run retail, e-commerce, restaurants, services, consulting, creative agencies, and manufacturing from one unified AI-powered workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
