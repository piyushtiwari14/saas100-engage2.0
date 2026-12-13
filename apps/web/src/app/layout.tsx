import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'SaaS100 Engage — Unified Customer & AI Platform',
  description: 'Omnichannel inbox, CRM, WhatsApp broadcasts, GMB approvals, AI Studio, and Help Center.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
