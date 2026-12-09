import type { Metadata } from "next";
import { headers } from "next/headers";
import { Inter } from "next/font/google";
import "./globals.css";

// Inter queda solo como último fallback web — la fuente por defecto de toda
// la app es Futura (ver --font-sans en globals.css).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// metadataBase desde el host del request (local, staging, producción sin
// configurar nada): las previews de Open Graph exigen URLs absolutas.
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: "JAC Motors — Showroom Virtual",
    description: "Explora el catálogo JAC Motors en un showroom virtual 360°.",
    openGraph: { siteName: "JAC Motors — Showroom Virtual", locale: "es_VE", type: "website" },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${inter.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
