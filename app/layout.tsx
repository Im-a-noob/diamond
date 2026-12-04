import type {Metadata} from 'next';
import {Fraunces, Plus_Jakarta_Sans, JetBrains_Mono} from 'next/font/google';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-display',
  weight: ['400', '600'],
  style: ['normal', 'italic'],
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-mono',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'Prismatica 018 — Crystal Pendulum & Caustics Engine',
  description:
    'Thư viện WebGL2/Three.js, bản phân tích kiến trúc mã nguồn và studio tương tác thời gian thực tái tạo hiệu ứng con lắc pha lê tán sắc quang học & caustics từ Codevember 018.',
  openGraph: {
    title: 'Prismatica 018 — Crystal Pendulum & Caustics Engine',
    description:
      'Thư viện WebGL2/Three.js, bản phân tích kiến trúc mã nguồn và studio tương tác thời gian thực tái tạo hiệu ứng con lắc pha lê tán sắc quang học & caustics từ Codevember 018.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Prismatica 018 — Crystal Pendulum & Caustics Engine',
    description:
      'Thư viện WebGL2/Three.js, bản phân tích kiến trúc mã nguồn và studio tương tác thời gian thực tái tạo hiệu ứng con lắc pha lê tán sắc quang học & caustics từ Codevember 018.',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html
      lang="vi"
      className={`${fraunces.variable} ${jakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#EBE5DA] text-[#1C1A17] antialiased selection:bg-[#5B4FB8]/15 selection:text-[#1C1A17]"
      >
        {children}
      </body>
    </html>
  );
}
