import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { captureAlertsLinkToken, restartOnAlertsLink } from './lib/alerts/link-token';
import { startAhrefsAnalytics } from './lib/analytics/ahrefs';
import { startAdPixels } from './lib/analytics/ad-pixels';
import { startClarity } from './lib/analytics/clarity';
import { startAnalytics } from './lib/analytics/notice';
import { afterAppReady } from './lib/app-ready';
import { appContainer } from './lib/static-shell';
import './styles/app.css';

// First, before the app or Google Analytics reads the address: take an emailed
// preferences link's private key out of it (src/lib/alerts/link-token.ts).
const arrivedWithAlertsKey = captureAlertsLinkToken() !== null;
restartOnAlertsLink();

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing from index.html');
// Beside the build's pre-drawn tape, header and hero, not over them, so they
// stay on screen untouched until the full page replaces them (src/lib/static-shell.ts).
const { container, hasStaticShell } = appContainer(root);

createRoot(container).render(
  <StrictMode>
    <App hasStaticShell={hasStaticShell} />
  </StrictMode>,
);

// Google Analytics and its notice: promptspend.com only, and nothing at all while it is paused (src/lib/analytics).
// The page view is queued now, with the address as it is on arrival; gtag.js
// itself is added once the estimator has drawn, so it no longer delays the
// headline on phones (src/lib/analytics/ga.ts, ScriptTiming).
startAnalytics(undefined, afterAppReady);

// Ahrefs Web Analytics, Microsoft Clarity and the Meta and LinkedIn ad tags:
// promptspend.com only, and never
// on a visit that arrived with an alert key. Both send the address raw, and the
// visit goes on to show the subscriber's email, so the key having left the
// address bar is not enough (src/lib/analytics/ahrefs.ts, clarity.ts).
if (!arrivedWithAlertsKey) {
  afterAppReady(() => {
    startAhrefsAnalytics();
    startClarity();
    startAdPixels();
  });
}
