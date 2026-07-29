import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';

const STORAGE_PREFIX = '@tradekeep/review';
const KEYS = {
  promptCount: `${STORAGE_PREFIX}/prompt_count`,
  lastPromptAt: `${STORAGE_PREFIX}/last_prompt_at`,
  firstLaunchAt: `${STORAGE_PREFIX}/first_launch_at`,
  completedJobs: `${STORAGE_PREFIX}/completed_jobs`,
  appLaunches: `${STORAGE_PREFIX}/app_launches`,
} as const;

const APP_STORE_ID = '6784760558';
const MIN_COMPLETED_JOBS = 1;
const MIN_APP_LAUNCHES = 3;
const MIN_DAYS_SINCE_INSTALL = 3;
const MIN_DAYS_BETWEEN_PROMPTS = 120;
const MAX_PROMPT_COUNT = 3;
const REVIEW_DELAY_MS = 2000;

type ReviewTrigger = 'job_complete';

function daysBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24);
}

async function readNumber(key: string, fallback = 0): Promise<number> {
  const raw = await AsyncStorage.getItem(key);
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

async function readIsoDate(key: string): Promise<Date | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Call once on cold start to track engagement before asking for a review. */
export async function recordAppLaunch(): Promise<void> {
  const now = new Date().toISOString();
  const firstLaunchAt = await readIsoDate(KEYS.firstLaunchAt);
  if (!firstLaunchAt) {
    await AsyncStorage.setItem(KEYS.firstLaunchAt, now);
  }
  const launches = await readNumber(KEYS.appLaunches);
  await AsyncStorage.setItem(KEYS.appLaunches, String(launches + 1));
}

/** Call after a job is marked complete and payment received. */
export async function recordJobCompleted(): Promise<void> {
  const completedJobs = await readNumber(KEYS.completedJobs);
  await AsyncStorage.setItem(KEYS.completedJobs, String(completedJobs + 1));
}

async function canRequestReview(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;

  const [available, hasAction] = await Promise.all([
    StoreReview.isAvailableAsync(),
    StoreReview.hasAction(),
  ]);
  if (!available || !hasAction) return false;

  const now = new Date();
  const [promptCount, lastPromptAt, firstLaunchAt, completedJobs, appLaunches] = await Promise.all([
    readNumber(KEYS.promptCount),
    readIsoDate(KEYS.lastPromptAt),
    readIsoDate(KEYS.firstLaunchAt),
    readNumber(KEYS.completedJobs),
    readNumber(KEYS.appLaunches),
  ]);

  if (promptCount >= MAX_PROMPT_COUNT) return false;
  if (completedJobs < MIN_COMPLETED_JOBS) return false;
  if (appLaunches < MIN_APP_LAUNCHES) return false;

  if (firstLaunchAt && daysBetween(firstLaunchAt, now) < MIN_DAYS_SINCE_INSTALL) {
    return false;
  }

  if (lastPromptAt && daysBetween(lastPromptAt, now) < MIN_DAYS_BETWEEN_PROMPTS) {
    return false;
  }

  return true;
}

/**
 * Uses Apple's native SKStoreReviewController after a positive moment.
 * Do not call from a button — schedule via scheduleAppReviewIfEligible instead.
 */
export async function maybeRequestAppReview(_trigger: ReviewTrigger): Promise<boolean> {
  try {
    if (!(await canRequestReview())) return false;

    await StoreReview.requestReview();

    const promptCount = await readNumber(KEYS.promptCount);
    const now = new Date().toISOString();
    await AsyncStorage.setItem(KEYS.promptCount, String(promptCount + 1));
    await AsyncStorage.setItem(KEYS.lastPromptAt, now);

    return true;
  } catch (error) {
    console.error('App review request failed', error);
    return false;
  }
}

/** Wait until the user finishes a flow, then show Apple's native review prompt if eligible. */
export function scheduleAppReviewIfEligible(trigger: ReviewTrigger): void {
  setTimeout(() => {
    void maybeRequestAppReview(trigger);
  }, REVIEW_DELAY_MS);
}

/** Settings fallback — opens App Store write-review page (not SKStoreReviewController). */
export async function openAppStoreReviewPage(): Promise<void> {
  const url = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;
  await Linking.openURL(url);
}
