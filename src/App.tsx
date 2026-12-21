/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { WatchlistProvider } from './context/watchlist-context';
import Layout from './layout';
import Page from './page';

const About = lazy(() => import('./about'));
const Contact = lazy(() => import('./contact'));
const Studio = lazy(() => import('./studio'));
const FilmDetail = lazy(() => import('./film-detail'));
const ScreenerRoom = lazy(() => import('./screener'));
const CrewDirectory = lazy(() => import('./crew'));
const ScreeningQueuePage = lazy(() => import('./queue'));
const NotFound = lazy(() => import('./not-found'));

function RouteFallback() {
  return (
    <div className="py-24 flex items-center font-mono text-xs uppercase tracking-[0.16em] text-ink-dim">
      Loading view...
    </div>
  );
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <HelmetProvider>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm print:hidden">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <WatchlistProvider>
        <Router>
          <Layout>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Page />} />
                <Route path="/films/:slug" element={<FilmDetail />} />
                <Route path="/screener/:token" element={<ScreenerRoom />} />
                <Route path="/about" element={<About />} />
                <Route path="/crew" element={<CrewDirectory />} />
                <Route path="/queue" element={<ScreeningQueuePage />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/studio" element={<Studio />} />
                <Route path="/studio-dashboard" element={<Studio />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </Layout>
        </Router>
      </WatchlistProvider>
    </HelmetProvider>
  );
}
