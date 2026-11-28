import { isLocked, lockdownWindow, type ProjectionsFile } from '@gridrival/engine';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect, useState } from 'react';
import { Platform, Text } from 'react-native';
import { ui } from '@/components/ui';
import { useStore } from '@/store';
import { colors } from '@/theme';

export function windowFor(race: ProjectionsFile['race']) {
  return lockdownWindow(new Date(race.lockdownStart), new Date(race.date), race.saturdayRace ?? false);
}

export function formatSpan(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d > 0 ? `${d}d ${String(h).padStart(2, '0')}h` : `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** "LOCKS IN 1d 04h" before qualifying, "LOCKED · opens …" during the weekend. */
export function LockdownBanner() {
  const { projections } = useStore();
  const now = useNow();
  const w = windowFor(projections.race);
  const locked = isLocked(now, w);
  const before = now < w.start;
  const text = before
    ? `LOCKS IN ${formatSpan(w.start.getTime() - now.getTime())} · ${w.start.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
    : locked
      ? `LOCKED · opens ~${w.end.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
      : 'WEEKEND OVER · waiting for the next projections';
  return (
    <Text accessibilityRole="text" style={[ui.tag, { alignSelf: 'flex-start', color: before ? colors.green : colors.yellow, borderColor: before ? colors.green : colors.yellow }]}>
      {text}
    </Text>
  );
}

const REMINDER_ID = 'gridrival-lockdown';

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });

/** Ask for notification permission; true when granted. Web has no local notifications. */
export async function enableNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('lockdown', { name: 'Lockdown reminder', importance: AndroidImportance.HIGH });
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted;
}

/**
 * Keeps one scheduled local notification `hoursBefore` the next lockdown (on the device, because GitHub cron drifts).
 * Rescheduled whenever the race or the setting changes; cancelled when disabled.
 */
export function ReminderSync() {
  const { reminder, projections, loaded } = useStore();
  const start = projections.race.lockdownStart;
  const name = projections.race.name;
  useEffect(() => {
    if (!loaded || Platform.OS === 'web') return;
    (async () => {
      await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
      if (!reminder.enabled) return;
      const at = new Date(Date.parse(start) - reminder.hoursBefore * 3_600_000);
      if (at.getTime() <= Date.now()) return;
      await Notifications.scheduleNotificationAsync({
        identifier: REMINDER_ID,
        content: { title: `${name}: teams lock in ${reminder.hoursBefore}h`, body: 'Check Best Team and sign your contracts before qualifying.' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'lockdown' },
      });
    })().catch(() => {});
  }, [loaded, reminder.enabled, reminder.hoursBefore, start, name]);
  return null;
}
