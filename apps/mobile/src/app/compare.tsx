import { EstimatorWorkspace } from './estimate';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

export default function CompareScreen() {
  return <EstimatorWorkspace section="compare" />;
}
