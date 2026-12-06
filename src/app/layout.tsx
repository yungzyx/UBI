import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "UBI",
  description: "Dónde instalar tu negocio, con la normativa primero.",
};

const geist = Geist({ subsets: ["latin"], variable: "--fuente-texto" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--fuente-cifras" });

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${geist.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
