import type { Metadata, Viewport } from 'next';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'AgentSphere — Governed AI agents for every team',
    template: '%s · AgentSphere',
  },
  description:
    'Multi-tenant AI agent, knowledge and workflow automation with prompt versioning, tenant isolation, execution traces and human approval.',
  applicationName: 'AgentSphere',
};

export const viewport: Viewport = {
  themeColor: '#060910',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
