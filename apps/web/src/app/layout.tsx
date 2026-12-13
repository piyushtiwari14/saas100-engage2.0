import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'SaaS100 Engage — Unified Customer & AI Platform',
  description: 'Omnichannel inbox, CRM, WhatsApp broadcasts, GMB approvals, AI Studio, and Help Center.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
