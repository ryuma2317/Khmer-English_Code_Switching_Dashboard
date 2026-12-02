import type { Metadata } from 'next';
import './globals.css';
import { SiteFrame } from '../components/SiteFrame';

export const metadata: Metadata = {
  title: 'Corpus | Khmer–English Dataset Workspace',
  description: 'Upload Khmer–English recordings and annotations and track your team’s progress.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
