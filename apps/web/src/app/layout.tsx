import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import '@xyflow/react/dist/style.css';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Templit',
  description:
    'An infinite node canvas for building post-production AI pipelines — your keys, your GPU, run anywhere.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
