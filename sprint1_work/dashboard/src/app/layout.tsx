import type { Metadata } from 'next';
import './globals.css';
import SprintNavigation from '../components/SprintNavigation';
import ClientProviders, { DashboardContent } from '../components/ClientProviders';

export const metadata: Metadata = {
  title: 'Khmer-English Speech Dataset Progress Dashboard',
  description: 'Review Khmer-English speech annotations, recording coverage and approved member hours.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ClientProviders>
          <div className="dashboard-shell">
            <SprintNavigation />
            <DashboardContent>{children}</DashboardContent>
          </div>
        </ClientProviders>
      </body>
    </html>
  );
}
