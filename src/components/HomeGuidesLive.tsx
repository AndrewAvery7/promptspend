import { HomeGuides } from './HomeGuides';

/** `HomeGuides` with the build's list of newest models, which is too long to send to everyone (HomeGuidesDrawn.tsx). */
export function HomeGuidesLive() {
  return <HomeGuides base={import.meta.env.BASE_URL} newest={__PS_NEWEST_MODELS__} />;
}
