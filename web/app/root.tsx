import { Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import type { Route } from './+types/root';

import { Toaster } from 'sonner';
import { QueryClientProvider } from '@tanstack/react-query';

import { queryClient } from '~/utils/query-client';

import { ErrorView } from '~/components/global/error-view';
import { FullPageSpinner } from '~/components/icons/full-page-spinner';
import { ShellSkeleton } from '~/components/global/shell-skeleton';
import { NavigationProgress } from '~/components/interface/navigation-progress';

import './styles/global.css';

export const links: Route.LinksFunction = () => [
  { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
  {
    rel: 'icon',
    type: 'image/png',
    sizes: '32x32',
    href: '/favicon-32x32.png',
  },
  {
    rel: 'icon',
    type: 'image/png',
    sizes: '16x16',
    href: '/favicon-16x16.png',
  },
  { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
  { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
  { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
  {
    rel: 'preconnect',
    href: 'https://fonts.gstatic.com',
    crossOrigin: 'anonymous',
  },
  {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&display=swap',
  },
  {
    rel: 'stylesheet',
    href: 'https://cdn.jsdelivr.net/gh/mshaugh/nerdfont-webfonts@v3.3.0/build/symbols-nerd-font-mono.css',
  },
];

type LayoutProps = {
  children: React.ReactNode;
};

export function Layout(props: LayoutProps) {
  const { children } = props;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          {children}
          <ScrollRestoration />
          <Scripts />
          <Toaster
            position="bottom-center"
            richColors
            className="flex w-full items-center justify-center rounded-lg bg-surface-raised px-5 py-2 text-text"
            offset={{
              top: 15,
            }}
            visibleToasts={3}
            toastOptions={{
              className:
                '!w-fit !rounded-[10px] !border-border !bg-surface-raised !text-text-secondary !shadow-[0_10px_30px_-14px_rgb(0_0_0/50%)]',
              style: {
                width: 'fit-content',
                maxWidth: 'fit-content',
                padding: '8px 15px',
              },
            }}
          />
          <NavigationProgress />
        </QueryClientProvider>
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary(props: Route.ErrorBoundaryProps) {
  const { error } = props;
  return (
    <div className="flex items-center justify-center flex-grow h-screen">
      <ErrorView error={error} />
    </div>
  );
}

export function HydrateFallback() {
  const path = typeof window === 'undefined' ? '' : window.location.pathname;
  if (path === '/login' || path === '/signup' || path === '/') {
    return <FullPageSpinner />;
  }

  return <ShellSkeleton />;
}
