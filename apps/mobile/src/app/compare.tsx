import { useLocalSearchParams, useRouter } from 'expo-router';

import { EstimatorWorkspace } from './estimate';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

/** `?details=<page name>` opens one model's details, for links to the website's model pages. */
export default function CompareScreen() {
  const router = useRouter();
  const { details } = useLocalSearchParams<{ details?: string | string[] }>();
  return (
    <EstimatorWorkspace
      linkedModel={Array.isArray(details) ? details[0] : details}
      onLinkedModelClosed={() => router.setParams({ details: undefined })}
      section="compare"
    />
  );
}
