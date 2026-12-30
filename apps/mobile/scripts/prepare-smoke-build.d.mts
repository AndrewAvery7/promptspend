interface AppConfig {
  expo: { updates: unknown; plugins: unknown[] } & Record<string, unknown>;
}
interface FirebaseConfig {
  'react-native': Record<string, unknown>;
}
export function smokeAppConfig(app: AppConfig): AppConfig;
export function smokeFirebaseConfig(firebase: FirebaseConfig): FirebaseConfig;
export function smokeGoogleServices(packageName: string): unknown;
export function smokeAppleServices(bundleId: string): string;
