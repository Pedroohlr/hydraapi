import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toast } from "@heroui/react";
import { urlBase } from "@/components/marketing/site";
import "./globals.css";

// Ícones do Iconify NÃO são registrados aqui: a coleção embutida pesa ~370 KB
// e só o painel (/app, /admin, telas de conta e /docs) precisa dela — ver
// `src/components/icones-painel.tsx`. As páginas públicas usam SVG inline.

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const DESCRICAO =
  "Números virtuais para receber SMS de verificação. Código em segundos, reembolso automático se não chegar e API para desenvolvedores.";

export const metadata: Metadata = {
  metadataBase: urlBase(),
  applicationName: "Hydra",
  title: {
    default: "Hydra — números virtuais para receber SMS de verificação",
    template: "%s | Hydra",
  },
  description: DESCRICAO,
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Hydra",
    title: "Hydra — números virtuais para receber SMS de verificação",
    description: DESCRICAO,
  },
  twitter: {
    card: "summary_large_image",
    title: "Hydra — números virtuais para receber SMS de verificação",
    description: DESCRICAO,
  },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0d0b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      data-theme="dark"
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
        <Toast.Provider placement="bottom end" />
      </body>
    </html>
  );
}
