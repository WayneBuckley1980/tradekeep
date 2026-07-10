import {
  EntityTypes,
  ExpoCalendar,
  ExpoCalendarEvent,
  getCalendars,
  requestCalendarPermissions,
} from 'expo-calendar';
import { Platform } from 'react-native';

export type JobCalendarEventInput = {
  title: string;
  startDate: Date;
  durationMinutes?: number;
  notes?: string;
  location?: string;
};

export async function ensureCalendarPermissions(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  const { status } = await requestCalendarPermissions();
  return status === 'granted';
}

async function getDefaultCalendar(): Promise<ExpoCalendar | null> {
  const calendars = await getCalendars(EntityTypes.EVENT);
  const editable = calendars.find((c) => c.allowsModifications);
  return editable ?? calendars[0] ?? null;
}

export async function removeCalendarEvent(eventId: string | null | undefined): Promise<void> {
  if (!eventId || Platform.OS !== 'ios') return;
  try {
    const event = await ExpoCalendarEvent.get(eventId);
    await event.delete();
  } catch (error) {
    console.error('Failed to remove calendar event', error);
  }
}

export async function addJobEventToCalendar(options: JobCalendarEventInput): Promise<string | null> {
  const granted = await ensureCalendarPermissions();
  if (!granted) return null;

  const calendar = await getDefaultCalendar();
  if (!calendar) return null;

  const endDate = new Date(options.startDate);
  endDate.setMinutes(endDate.getMinutes() + (options.durationMinutes ?? 60));

  const event = await calendar.createEvent({
    title: options.title,
    startDate: options.startDate,
    endDate,
    notes: options.notes,
    location: options.location,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });

  return event.id;
}

/** Remove a previous calendar entry (if any) and create the updated one. */
export async function replaceJobCalendarEvent(
  previousEventId: string | null | undefined,
  options: JobCalendarEventInput,
): Promise<string | null> {
  await removeCalendarEvent(previousEventId);
  return addJobEventToCalendar(options);
}
