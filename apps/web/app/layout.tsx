import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/golos-text';
import { APP_NAME } from '@lastout/core';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '../src/shared/site-header';
import './globals.css';

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'The captain leaves last: trades where the lead cannot sell before the crew is warned.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
