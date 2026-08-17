import { Linking } from 'react-native';

/** Hosted privacy policy (GitHub Pages). */
export const PRIVACY_POLICY_URL = 'https://waynebuckley1980.github.io/tradekeep/privacy.html';

/** Apple Standard EULA — used because TradeKeep does not have a custom EULA. */
export const TERMS_OF_USE_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export async function openLegalUrl(url: string) {
  const supported = await Linking.canOpenURL(url);
  if (!supported) {
    throw new Error('Could not open this link on this device.');
  }
  await Linking.openURL(url);
}
