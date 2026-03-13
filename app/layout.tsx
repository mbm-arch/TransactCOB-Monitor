import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";

import "@/app/globals.css";
import { QueryProvider } from "@/components/providers/query-provider";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans"
});

export const metadata: Metadata = {
  title: "Transact COB Console",
  description: "Monitoreo y operacion del Close Of Business para Temenos Transact"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={dmSans.variable}>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
