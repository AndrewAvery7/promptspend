import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, Switch, View, type ScrollViewInstance } from 'react-native';

import type { Catalog } from '@promptspend/core';

import { AppearanceSheet } from '@/components/AppearanceSheet';
import { AppText as Text } from '@/components/AppText';
import { EmailAlertCenter } from '@/components/EmailAlertCenter';
import { ContextualHelpLink } from '@/components/HelpCenter';
import Icon, { type IconName } from '@/components/Icon';
import { LiveText, LiveView } from '@/components/Live';
import { SavedDataTransfer } from '@/components/SavedDataTransfer';
import { Button, Card, Row, useUiStyles } from '@/components/ui';
import { formatDate, formatDay } from '@/lib/format';
import { ratesLine } from '@/lib/pricingDisplay';
import { APP_ROUTES, helpHref, settingsHref, type SettingsView } from '@/lib/routes';
import { getUsageStatsEnabled, setUsageStatsEnabled, trackEvent, type LinkName } from '@/lib/usageStats';
import { useLaunchState } from '@/state/useLaunchState';
import { useMobileTheme } from '@/theme/useMobileTheme';

const REPO_URL = 'https://github.com/AndrewAvery7/promptspend';
const FEED_URL = `${REPO_URL}/commits/main/public/data/pricing.json.atom`;
const SITE_URL = 'https://promptspend.com/';
const HEALTH_URL = `${SITE_URL}data/sync-status.json`;
const DEVELOPER_HUB_URL = 'https://promptspend.dev';
const MCP_URL = 'https://www.npmjs.com/package/@promptspend/mcp';
const VSCODE_URL = 'https://marketplace.visualstudio.com/items?itemName=promptspend.promptspend';
const OPEN_VSX_URL = 'https://open-vsx.org/extension/promptspend/promptspend';
const PRIVACY_URL = `${SITE_URL}privacy/`;
const SUPPORT_URL = `${SITE_URL}support/`;
const SUPPORT_EMAIL = 'info@promptspend.com';

const LINK_NAMES_BY_URL: Record<string, LinkName> = {
  [REPO_URL]: 'source_code',
  [HEALTH_URL]: 'sync_status',
  [DEVELOPER_HUB_URL]: 'developer_hub',
  [MCP_URL]: 'mcp',
  [VSCODE_URL]: 'vscode',
  [OPEN_VSX_URL]: 'open_vsx',
  [PRIVACY_URL]: 'privacy',
  [SUPPORT_URL]: 'support',
};

export const SETTINGS_TITLES: Record<SettingsView, string> = {
  alerts: 'Price alerts',
  checks: 'How prices are checked',
  developers: 'For developers',
  privacy: 'Privacy',
  settings: 'Settings',
};

/** The body of one settings page. The Prices tab draws the title and the way back. */
export function SettingsBody({
  asOf,
  catalog,
  scrollRef,
  view,
}: {
  asOf: Date;
  catalog: Catalog | null;
  scrollRef: RefObject<ScrollViewInstance | null>;
  view: SettingsView;
}) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const [notice, setNotice] = useState<string | null>(null);
  const open = async (url: string) => {
    setNotice(null);
    trackEvent({ name: 'link_open', link: LINK_NAMES_BY_URL[url] ?? 'other' });
    try {
      await WebBrowser.openBrowserAsync(url, {
        controlsColor: theme.accent,
        dismissButtonStyle: 'close',
        toolbarColor: theme.surface,
      });
    } catch {
      setNotice('This link could not open. Check your connection and try again.');
    }
  };
  const said = notice && (
    <LiveView>
      <Card>
        <Text style={[ui.body, { color: theme.accent }]}>{notice}</Text>
      </Card>
    </LiveView>
  );
  const links: LinkProps = { open: (url) => void open(url), said, setNotice };
  if (view === 'alerts') return <Alerts catalog={catalog} scrollRef={scrollRef} />;
  if (view === 'checks') return <Checks asOf={asOf} catalog={catalog} {...links} />;
  if (view === 'developers') return <Developers {...links} />;
  if (view === 'privacy') return <Privacy {...links} />;
  return <SettingsMenu {...links} />;
}

interface LinkProps {
  open: (url: string) => void;
  /** The last thing that went wrong, or a copied address, near the buttons. */
  said: ReactNode;
  setNotice: (notice: string | null) => void;
}

function SettingsMenu({ open, said, setNotice }: LinkProps) {
  const router = useRouter();
  const appearance = useMobileTheme();
  const [choosing, setChoosing] = useState(false);
  const usageStats = useUsageStats();
  const mode = { dark: 'Dark', light: 'Light', system: 'System' }[appearance.mode];
  const go = (view: SettingsView) => () => router.navigate(settingsHref(view));
  const icon = (name: IconName) => <Icon color={appearance.theme.accent} name={name} size={22} />;
  return (
    <>
      <Card flush>
        <Row
          chevron
          first
          leading={icon('contrast-outline')}
          onPress={() => setChoosing(true)}
          title="Appearance"
          value={mode}
        />
        <Row
          chevron
          leading={icon('notifications-outline')}
          onPress={go('alerts')}
          title={SETTINGS_TITLES.alerts}
        />
        <Row
          chevron
          detail={usageStats.on === null ? undefined : `Usage statistics are ${usageStats.on ? 'on' : 'off'}`}
          leading={icon('lock-closed-outline')}
          onPress={go('privacy')}
          title={SETTINGS_TITLES.privacy}
        />
        <Row
          chevron
          leading={icon('shield-checkmark-outline')}
          onPress={go('checks')}
          title={SETTINGS_TITLES.checks}
        />
        <Row
          chevron
          leading={icon('help-circle-outline')}
          onPress={() => router.navigate(helpHref('start-app-purpose'))}
          title="Help and guide"
        />
        <Row
          chevron
          leading={icon('code-slash-outline')}
          onPress={go('developers')}
          title={SETTINGS_TITLES.developers}
        />
      </Card>
      {said}
      <Card flush title="About">
        <Row first title="Version" value={Constants.expoConfig?.version ?? 'Unknown'} />
        <Row onPress={() => open(SUPPORT_URL)} title="Support and troubleshooting" web />
        <Row
          chevron
          detail={SUPPORT_EMAIL}
          onPress={() => {
            setNotice(null);
            trackEvent({ name: 'link_open', link: 'support_email' });
            void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=PromptSpend%20app%20support`).catch(() =>
              setNotice(
                `An email app could not open. You can write to ${SUPPORT_EMAIL} from the mail app you use.`,
              ),
            );
          }}
          title="Email support"
        />
        <Row
          onPress={() => open(`${REPO_URL}/issues/new?template=model-request.yml`)}
          title="Ask for a missing model"
          web
        />
      </Card>
      <AppearanceSheet onClose={() => setChoosing(false)} visible={choosing} />
    </>
  );
}

function Alerts({
  catalog,
  scrollRef,
}: {
  catalog: Catalog | null;
  scrollRef: RefObject<ScrollViewInstance | null>;
}) {
  const router = useRouter();
  const ui = useUiStyles();
  const { alertRequest } = useLaunchState();
  useEffect(() => {
    if (alertRequest) scrollRef.current?.scrollTo?.({ animated: false, y: 0 });
  }, [alertRequest, scrollRef]);
  return (
    <>
      {catalog ? (
        <EmailAlertCenter catalog={catalog} request={alertRequest} tourScrollRef={scrollRef} />
      ) : (
        <Card title="Alerts need current prices">
          <Text style={ui.body}>
            Connect to the internet and pull down to try again. Everything else in Settings still works.
          </Text>
        </Card>
      )}
      <Card title="Price alerts on this device">
        <Text style={ui.body}>
          Phone notifications aren’t available in the app yet. Email alerts cover the same changes.
        </Text>
      </Card>
      <ContextualHelpLink
        label="How to use price alerts"
        onPress={() => router.navigate(helpHref('data-start-alerts'))}
      />
    </>
  );
}

function useUsageStats() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void getUsageStatsEnabled().then((value) => live && setOn(value));
    return () => {
      live = false;
    };
  }, []);
  return {
    on,
    set: (value: boolean) => {
      setOn(value);
      void setUsageStatsEnabled(value);
    },
  };
}

function Privacy({ open, said }: LinkProps) {
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const usageStats = useUsageStats();
  return (
    <>
      <Card>
        <View style={styles.switchRow}>
          <Text style={[ui.rowTitle, ui.flex]}>Share usage statistics</Text>
          <Switch
            accessibilityLabel="Share usage statistics with Google Analytics and Meta"
            disabled={usageStats.on === null}
            ios_backgroundColor={theme.border}
            onValueChange={usageStats.set}
            trackColor={{ false: theme.border, true: theme.accent }}
            value={usageStats.on ?? false}
          />
        </View>
        <Text style={ui.body}>
          Google Analytics counts which screens are opened and when something is shared, and Meta learns when
          the app is opened and an alert sign-up is sent, with this device’s advertising ID for ad measurement
          and audiences. Google also receives a report when the app crashes. Never your text, numbers, or
          email address. Crash reports follow a change here from the next time the app opens.
        </Text>
      </Card>
      <Card>
        <Text style={ui.body}>
          PromptSpend has no account and shows no ads. Usage statistics include this device’s advertising ID
          (on iPhone only if you allowed tracking) so Google and Meta can measure ads and links and build ad
          audiences. Pasted text stays on this device and is excluded from shares.
        </Text>
        <SavedDataTransfer />
      </Card>
      {said}
      <Button label="Read the privacy policy" onPress={() => open(PRIVACY_URL)} web />
    </>
  );
}

const day = (value: string | null | undefined) => (value ? formatDay(value.slice(0, 10)) : null);

function Checks({ asOf, catalog, open, said }: LinkProps & { asOf: Date; catalog: Catalog | null }) {
  const ui = useUiStyles();
  const { theme } = useMobileTheme();
  const { priceCheck } = useLaunchState();
  const health = catalog?.health;
  const flagged = catalog?.models.filter((model) => model.provenance.needsReview) ?? [];
  const aliases = catalog ? catalog.models.length - catalog.primaryModels.length : 0;
  return (
    <>
      {catalog && (
        <Card flush title="Price checks">
          <Row first title="Last full check" value={day(catalog.sourcesLastChecked()) ?? 'Not known'} />
          <Row title="Last price change" value={day(catalog.pricesLastChanged()) ?? 'None recorded yet'} />
          {health && (
            <Row
              title="Last run"
              value={`${formatDate(new Date(health.attemptedAt))}, ${health.outcome === 'ok' ? 'all well' : health.outcome}`}
            />
          )}
          <Row
            detail={aliases > 0 ? `and ${aliases} other names for the same models` : undefined}
            title="Models"
            value={String(catalog.primaryModels.length)}
          />
          <Row title="Checked on the company’s own page" value={String(catalog.vendorVerifiedCount())} />
          <Row title="From a public price list" value={String(catalog.feedSourcedCount())} />
          <Row title="Being looked at" value={String(catalog.flaggedForReviewCount())} />
          {health?.vendorCheck && (
            <Row
              detail={`${health.vendorCheck.confirmed} matched, ${health.vendorCheck.mismatched} did not, ${health.vendorCheck.unconfirmed} could not be read`}
              title={`Company pages read ${formatDay(health.vendorCheck.checkedAt.slice(0, 10))}`}
            />
          )}
          {priceCheck && <Row detail={priceCheck} title="On this device" />}
        </Card>
      )}
      {health?.outcome === 'degraded' && (
        <LiveText accessibilityRole="alert" style={[ui.body, { color: theme.warning }]}>
          The last run had a problem, so it published nothing.{' '}
          {health.problems.join('; ') || 'A source was unavailable.'}
        </LiveText>
      )}
      <Card flush title="How we check a price">
        <Row
          detail="A price read by hand from the company’s page wins over every list."
          first
          leading={<Step>1</Step>}
          title="The company’s own page"
        />
        <Row
          detail="LiteLLM’s community list, read every day."
          leading={<Step>2</Step>}
          title="A public price list"
        />
        <Row
          detail="OpenRouter’s. If the two disagree we mark the model and keep our price."
          leading={<Step>3</Step>}
          title="A second list, to compare"
        />
        <Row
          detail="A run with odd prices, a big jump or missing models is stopped."
          leading={<Step>4</Step>}
          title="Safety checks before publishing"
        />
      </Card>
      <Text style={ui.note}>
        Prices are each company’s standard list prices worldwide, in U.S. dollars. Regional prices, faster
        service, tools the company runs for you and discounts you have agreed are not included.
      </Text>
      {catalog && (
        <Card flush title={`Being looked at (${flagged.length})`}>
          {flagged.length === 0 ? (
            <Text style={[ui.body, styles.padded]}>Our sources agree on every price today.</Text>
          ) : (
            flagged
              .slice(0, 12)
              .map((model, index) => (
                <Row
                  detail={`${model.provenance.reviewNote ?? 'Our sources disagree.'} We use ${ratesLine(model, asOf)}.`}
                  first={index === 0}
                  key={model.id}
                  title={model.displayName}
                />
              ))
          )}
        </Card>
      )}
      {said}
      <Button label="Open the public record of price checks" onPress={() => open(HEALTH_URL)} web />
    </>
  );
}

function Step({ children }: { children: string }) {
  const { theme } = useMobileTheme();
  return (
    <View style={[styles.step, { backgroundColor: theme.accentSoft }]}>
      <Text style={[styles.stepText, { color: theme.accent }]}>{children}</Text>
    </View>
  );
}

function Developers({ open, said, setNotice }: LinkProps) {
  const router = useRouter();
  return (
    <>
      <Card flush>
        <Row
          detail="Free, no key. JSON, CSV and OpenAPI."
          first
          onPress={() => open(DEVELOPER_HUB_URL)}
          title="Pricing API and developer site"
          web
        />
        <Row
          detail="The same estimates inside Claude Code, Grok Build and Windsurf."
          onPress={() => open(MCP_URL)}
          title="MCP server"
          web
        />
        <Row
          detail="Model prices and response costs beside your code."
          onPress={() => open(VSCODE_URL)}
          title="VS Code extension"
          web
        />
        <Row
          detail="For Grok Build, Windsurf and VSCodium."
          onPress={() => open(OPEN_VSX_URL)}
          title="Get the extension (Open VSX)"
          web
        />
        <Row onPress={() => open(REPO_URL)} title="Source code on GitHub" web />
        <Row
          detail="A feed of every change to the price file."
          onPress={() => {
            setNotice(null);
            void Clipboard.setStringAsync(FEED_URL)
              .then(() => setNotice('Feed address copied.'))
              .catch(() => setNotice('The feed address could not be copied. Please try again.'));
          }}
          title="Copy the price-change feed address"
        />
      </Card>
      {said}
      <Button
        kind="plain"
        label="See every price in the app"
        onPress={() => router.navigate(APP_ROUTES.data)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  padded: { padding: 16 },
  step: { alignItems: 'center', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  stepText: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
});
