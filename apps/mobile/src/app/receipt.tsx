import * as Clipboard from 'expo-clipboard';
import { useIsFocused, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import {
  exampleShareReceipt,
  parseShareReceipt,
  RECEIPT_PAGE_URL,
  renderReceiptInstructions,
  SHARE_RECEIPT_LIMITS,
  type ShareReceiptData,
} from '@promptspend/core';

import { AboveKeyboard } from '@/components/AboveKeyboard';
import { AppText as Text } from '@/components/AppText';
import { TourTarget } from '@/components/GuidedTour';
import { LiveText } from '@/components/Live';
import { BRAND_COLORS, Logo } from '@/components/Logo';
import { OldPricesBar } from '@/components/OldPrices';
import { SearchButton } from '@/components/SearchButton';
import { Sheet } from '@/components/Sheet';
import { Button, Card, ScreenHeader, useUiStyles } from '@/components/ui';
import { WebDocumentHead } from '@/components/WebDocumentHead';
import { APP_ROUTES, helpHref } from '@/lib/routes';
import { trackEvent } from '@/lib/usageStats';
import { useLaunchState } from '@/state/useLaunchState';
import { pricingDate } from '@/state/useScenarioPricing';
import type { MobileTheme } from '@/theme/tokens';
import { useMobileTheme } from '@/theme/useMobileTheme';

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ErrorScreen';

const FIELDS: { key: keyof ShareReceiptData; label: string }[] = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'estimatedTokens', label: 'Estimated tokens' },
  { key: 'currentModel', label: 'Model' },
  { key: 'estimatedCost', label: 'Estimated cost' },
  { key: 'alternativeModel', label: 'Lower-cost model to test' },
  { key: 'alternativeCost', label: 'Its cost' },
  { key: 'priceDifference', label: 'Price difference' },
  { key: 'note', label: 'Note' },
];

/** What a reply says when the assistant could not tell. */
const UNKNOWN = /^(unknown|ambiguous|not (provided|established|available)|current pricing|n\/?a\b|-$)/i;

export default function ReceiptScreen() {
  const focused = useIsFocused();
  return focused ? <ReceiptContent /> : null;
}

function ReceiptContent() {
  const router = useRouter();
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const launch = useLaunchState();
  const receiptRef = useRef<HostInstance>(null);
  const [reply, setReply] = useState('');
  const [typing, setTyping] = useState(false);
  const [data, setData] = useState<ShareReceiptData | null>(null);
  const [example, setExample] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const [sharing, setSharing] = useState(false);
  const catalog = launch.catalogResult?.catalog;

  const readReply = (value: string) => {
    try {
      setData(parseShareReceipt(value));
      setExample(false);
      setReply('');
      setTyping(false);
      setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'That reply could not be read.');
    }
  };

  const copyMessage = async () => {
    try {
      await Clipboard.setStringAsync(renderReceiptInstructions());
      setNotice('Copied. Paste it as the next message in your chat.');
    } catch {
      setNotice('The message could not be copied. Please try again.');
    }
  };

  const pasteReply = async () => {
    try {
      const value = await Clipboard.getStringAsync();
      setReply(value.slice(0, SHARE_RECEIPT_LIMITS.input));
      readReply(value);
    } catch {
      setTyping(true);
      setNotice('The clipboard could not be read. Paste the reply into the box instead.');
    }
  };

  const sendMessage = async () => {
    try {
      await Share.share({ message: renderReceiptInstructions(), title: 'PromptSpend It' });
      trackEvent({ name: 'share', content: 'audit_instructions', method: 'text' });
    } catch {
      setNotice('The share menu could not open. Use Copy message instead.');
    }
  };

  const showExample = () => {
    const sample = catalog && exampleShareReceipt(catalog, pricingDate(launch.pricingDay));
    if (!sample) {
      setNotice('The example needs prices. Connect to the internet and try again.');
      return;
    }
    setNotice('');
    setData(sample);
    setExample(true);
  };

  const shareText = async () => {
    if (!data || example) return;
    try {
      await Share.share({ message: receiptText(data), title: 'My PromptSpend Receipt' });
      trackEvent({ name: 'share', content: 'conversation_receipt', method: 'text' });
    } catch {
      setNotice('The share menu could not open.');
    }
  };

  const shareImage = async () => {
    if (!data || example || !receiptRef.current || sharing) return;
    if (Platform.OS === 'web') {
      setNotice('Image sharing is available in the installed iOS and Android apps.');
      return;
    }
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('The system file share menu is unavailable.');
      const uri = await captureRef(receiptRef, {
        fileName: `promptspend-conversation-receipt-${Date.now()}`,
        format: 'png',
        quality: 1,
        result: 'tmpfile',
        width: 1080,
      });
      await Sharing.shareAsync(uri, {
        dialogTitle: 'Share PromptSpend Receipt',
        mimeType: 'image/png',
        UTI: 'public.png',
      });
      trackEvent({ name: 'share', content: 'conversation_receipt', method: 'image' });
    } catch (error) {
      Alert.alert('Sharing is unavailable', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      <WebDocumentHead
        description="See roughly what an AI chat you already had cost. Nothing is uploaded."
        title="PromptSpend It"
      />
      <SafeAreaView edges={['top', 'right', 'left']} style={styles.safeArea}>
        <AboveKeyboard>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            ref={scrollRef}
          >
            <TourTarget id="receipt-audit" scrollRef={scrollRef}>
              <ScreenHeader
                actions={<SearchButton />}
                onBack={() => router.navigate(APP_ROUTES.home)}
                title="PromptSpend It"
              />
              <Text style={ui.body}>See roughly what a finished AI chat cost. Nothing is uploaded.</Text>
            </TourTarget>

            <Card title="1. Copy this message into your chat">
              <Text style={ui.body}>
                It asks your AI to add up the chat above it and reply with a short receipt. You can read all
                of it before you send it.
              </Text>
              <View style={styles.buttons}>
                <Button
                  icon="copy-outline"
                  kind="primary"
                  label="Copy message"
                  onPress={() => void copyMessage()}
                  style={styles.grow}
                />
                <Button
                  icon="share-outline"
                  label="Send it"
                  onPress={() => void sendMessage()}
                  style={styles.grow}
                />
              </View>
            </Card>

            <Card title="2. Copy the AI’s reply, then come back">
              <Text style={ui.body}>The reply is read on this device. It is not uploaded or saved.</Text>
              <View style={styles.buttons}>
                <Button
                  icon="clipboard-outline"
                  label="Paste reply"
                  onPress={() => void pasteReply()}
                  style={styles.grow}
                />
                {!typing && (
                  <Button
                    kind="plain"
                    label="Use a text box"
                    onPress={() => setTyping(true)}
                    style={styles.grow}
                  />
                )}
              </View>
              {typing && (
                <>
                  <TextInput
                    accessibilityLabel="The AI’s reply"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={SHARE_RECEIPT_LIMITS.input}
                    multiline
                    onChangeText={setReply}
                    placeholder="Paste the whole reply here"
                    placeholderTextColor={theme.mutedText}
                    style={styles.input}
                    value={reply}
                  />
                  <Button disabled={!reply.trim()} label="Read this reply" onPress={() => readReply(reply)} />
                </>
              )}
            </Card>

            {notice ? <LiveText style={styles.notice}>{notice}</LiveText> : null}

            {data ? (
              <Card title={example ? 'An example' : '3. Your chat'}>
                {example && <OldPricesBar />}
                <Result data={data} />
                {!example && (
                  <View style={styles.buttons}>
                    <Button
                      disabled={sharing}
                      icon="image-outline"
                      label={sharing ? 'Making the picture…' : 'Share picture'}
                      onPress={() => void shareImage()}
                      style={styles.grow}
                    />
                    <Button
                      icon="text-outline"
                      label="Share as text"
                      onPress={() => void shareText()}
                      style={styles.grow}
                    />
                    <Button
                      icon="create-outline"
                      kind="plain"
                      label="Correct a detail"
                      onPress={() => setEditing(true)}
                      style={styles.grow}
                    />
                  </View>
                )}
                <ReceiptPicture data={data} pictureRef={receiptRef} />
              </Card>
            ) : null}

            {!data && <Button icon="eye-outline" kind="plain" label="See an example" onPress={showExample} />}
            <Button
              kind="plain"
              label="How this works"
              onPress={() => router.navigate(helpHref('receipt-overview'))}
            />
            <Button
              kind="plain"
              label="Read the full message on the website"
              onPress={() => {
                trackEvent({ name: 'link_open', link: 'receipt_page' });
                void WebBrowser.openBrowserAsync(RECEIPT_PAGE_URL).catch(() =>
                  setNotice('The website could not open. Check your connection and try again.'),
                );
              }}
              web
            />
          </ScrollView>
        </AboveKeyboard>
      </SafeAreaView>
      {data && (
        <Sheet onClose={() => setEditing(false)} size="tall" title="Correct a detail" visible={editing}>
          <ScrollView contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
            {FIELDS.map(({ key, label }) => (
              <View key={key} style={styles.field}>
                <Text style={ui.note}>{label}</Text>
                <TextInput
                  accessibilityLabel={label}
                  maxLength={key === 'note' ? SHARE_RECEIPT_LIMITS.note : SHARE_RECEIPT_LIMITS.field}
                  multiline={key === 'note'}
                  onChangeText={(value) => setData((current) => current && { ...current, [key]: value })}
                  style={styles.fieldInput}
                  value={data[key]}
                />
              </View>
            ))}
          </ScrollView>
        </Sheet>
      )}
    </>
  );
}

/** The cost first, then what is known, then one line for what is missing. */
function Result({ data }: { data: ShareReceiptData }) {
  const { theme } = useMobileTheme();
  const ui = useUiStyles();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const known = (value: string) => value.trim() !== '' && !UNKNOWN.test(value.trim());
  const missing = [
    !known(data.currentModel) && 'which model it used',
    !known(data.estimatedCost) && 'a cost',
    !known(data.estimatedTokens) && 'how many tokens it used',
  ].filter((item): item is string => item !== false);
  return (
    <View style={styles.result}>
      <Text style={known(data.estimatedCost) ? styles.cost : styles.noCost}>
        {known(data.estimatedCost) ? data.estimatedCost : 'No cost yet'}
      </Text>
      <Text style={ui.body}>
        {[data.conversation, data.currentModel, data.estimatedTokens].filter(known).join(' · ')}
      </Text>
      {missing.length > 0 && (
        <Text style={ui.note}>
          The AI could not tell {missing.join(' or ')}. Tap Correct a detail if you know.
        </Text>
      )}
      {known(data.alternativeModel) && known(data.alternativeCost) && (
        <Text style={ui.body}>
          Same chat with {data.alternativeModel}: {data.alternativeCost}
        </Text>
      )}
      <Text style={ui.note}>{data.note}</Text>
    </View>
  );
}

/** The picture that is shared: brand colors whatever the phone's theme, nothing under 9 points. */
function ReceiptPicture({
  data,
  pictureRef,
}: {
  data: ShareReceiptData;
  pictureRef: React.RefObject<HostInstance | null>;
}) {
  return (
    <View
      accessibilityLabel={`PromptSpend Receipt. ${receiptText(data)}`}
      accessibilityRole="image"
      accessible
      style={picture.frame}
    >
      <View collapsable={false} ref={pictureRef} style={picture.paper}>
        <Logo fixed markSize={26} textSize={16} />
        <Text allowFontScaling={false} style={picture.title}>
          What this chat cost
        </Text>
        <Text allowFontScaling={false} style={picture.cost}>
          {data.estimatedCost}
        </Text>
        {FIELDS.filter(({ key }) => key !== 'estimatedCost' && key !== 'note').map(({ key, label }) => (
          <View key={key} style={picture.row}>
            <Text allowFontScaling={false} style={picture.label}>
              {label}
            </Text>
            <Text allowFontScaling={false} style={picture.value}>
              {data[key]}
            </Text>
          </View>
        ))}
        <Text allowFontScaling={false} style={picture.note}>
          {data.note}
        </Text>
        <Text allowFontScaling={false} style={picture.url}>
          promptspend.com
        </Text>
      </View>
    </View>
  );
}

function receiptText(data: ShareReceiptData): string {
  return `PromptSpend Receipt\n\nConversation: ${data.conversation}\nEstimated tokens: ${data.estimatedTokens}\nCurrent model: ${data.currentModel}\nEstimated cost: ${data.estimatedCost}\nLower-cost model to test: ${data.alternativeModel}\nAlternative cost: ${data.alternativeCost}\nPrice difference: ${data.priceDifference}\n\n${data.note}\n\nEstimate, not invoice. promptspend.com`;
}

function createStyles(theme: MobileTheme) {
  return StyleSheet.create({
    safeArea: { backgroundColor: theme.background, flex: 1 },
    content: {
      alignSelf: 'center',
      gap: 20,
      maxWidth: 640,
      paddingBottom: 40,
      paddingHorizontal: 20,
      width: '100%',
    },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    grow: { flexGrow: 1 },
    input: {
      backgroundColor: theme.surfaceRaised,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 15,
      lineHeight: 21,
      minHeight: 96,
      padding: 12,
      textAlignVertical: 'top',
    },
    notice: { color: theme.text, fontSize: 15, lineHeight: 22 },
    result: { gap: 6 },
    cost: {
      color: theme.text,
      fontSize: 36,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      lineHeight: 44,
    },
    noCost: { color: theme.text, fontSize: 24, fontWeight: '700', lineHeight: 30 },
    fields: { gap: 14, padding: 20 },
    field: { gap: 6 },
    fieldInput: {
      backgroundColor: theme.surface,
      borderColor: theme.borderStrong,
      borderRadius: 12,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
  });
}

const picture = StyleSheet.create({
  frame: { alignItems: 'center', backgroundColor: '#EBEFF5', borderRadius: 12, padding: 12 },
  paper: { backgroundColor: '#FFFFFF', borderRadius: 12, gap: 8, maxWidth: 420, padding: 20, width: '100%' },
  title: { color: BRAND_COLORS.word, fontSize: 18, fontWeight: '700', lineHeight: 24, marginTop: 8 },
  cost: {
    color: BRAND_COLORS.word,
    fontSize: 34,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    lineHeight: 42,
  },
  row: { borderTopColor: '#DCE2EB', borderTopWidth: 1, gap: 2, paddingTop: 8 },
  label: { color: '#5F6B78', fontSize: 11, lineHeight: 15 },
  value: { color: BRAND_COLORS.word, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  note: { color: '#5F6B78', fontSize: 11, lineHeight: 16 },
  url: { color: BRAND_COLORS.word, fontSize: 12, fontWeight: '700', lineHeight: 16 },
});
