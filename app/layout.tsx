import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sora Studio",
  description: "Production AI video studio for prompting, queueing, remixing, and stitching"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
