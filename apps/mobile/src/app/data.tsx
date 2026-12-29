import { EstimatorWorkspace } from './estimate';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

export default function DataAndAlertsScreen() {
  return <EstimatorWorkspace section="data" />;
}
