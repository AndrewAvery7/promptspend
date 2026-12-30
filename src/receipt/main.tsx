import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ReceiptPage } from './ReceiptPage';
import { startAhrefsAnalytics } from '@/lib/analytics/ahrefs';
import { startAdPixels } from '@/lib/analytics/ad-pixels';
import { startClarity } from '@/lib/analytics/clarity';
import { startAnalytics } from '@/lib/analytics/notice';
import { appContainer, staticShellPainted } from '@/lib/static-shell';
import './receipt.css';

const root = document.getElementById('receipt-root');
if (!root) throw new Error('Receipt root element missing from receipt/index.html');

// Beside the build's pre-drawn top, once that has been painted (static-shell.ts).
const { container, hasStaticShell } = appContainer(root);
void (hasStaticShell ? staticShellPainted() : Promise.resolve()).then(() =>
  createRoot(container).render(
    <StrictMode>
      <ReceiptPage />
    </StrictMode>,
  ),
);

// Google Analytics and its notice: promptspend.com only, and nothing at all while it is paused (src/lib/analytics).
startAnalytics();
// Ahrefs Web Analytics: cookieless, promptspend.com only (src/lib/analytics/ahrefs.ts).
startAhrefsAnalytics();
// Microsoft Clarity recordings and heatmaps: promptspend.com only (src/lib/analytics/clarity.ts).
startClarity();
// Meta Pixel and LinkedIn Insight Tag, page views only: promptspend.com only (src/lib/analytics/ad-pixels.ts).
startAdPixels();
