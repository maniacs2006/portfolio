/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Layout from './layout';
import Page from './page';

const About = lazy(() => import('./about'));
const Contact = lazy(() => import('./contact'));
const NotFound = lazy(() => import('./not-found'));

function RouteFallback() {
  return (
    <div className="py-24 flex items-center font-mono text-xs uppercase tracking-[0.16em] text-ink-dim">
      Loading view...
    </div>
  );
}

export default function App() {
  return (
    <HelmetProvider>
      <Router>
        <Layout>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Page />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </Layout>
      </Router>
    </HelmetProvider>
  );
}
