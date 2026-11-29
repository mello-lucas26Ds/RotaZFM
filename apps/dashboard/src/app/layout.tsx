import type { Metadata } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' });

export const metadata: Metadata = {
  title: 'RotaZFM — Viabilidade logística ZFM→São Paulo',
  description:
    'Inteligência determinística de viabilidade logística para o Polo Industrial de Manaus: compara os corredores Manaus→São Paulo (BR-319 vs. Santarém/BR-163) com IAV auditável por trecho, para gestores logísticos do PIM.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body>{children}</body>
    </html>
  );
}
