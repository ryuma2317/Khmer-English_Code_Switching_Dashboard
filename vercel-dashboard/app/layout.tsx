import type { Metadata } from 'next';
import './globals.css';
import { SiteFrame } from '../components/SiteFrame';

export const metadata: Metadata = {
  title: 'Corpus | Khmer–English Dataset Workspace',
  description: 'Track approved Khmer–English audio, spot missing evidence, and coordinate annotation work.',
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
