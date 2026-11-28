import { ENGINE_VERSION } from '@gridrival/engine';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { Button, Panel, ui } from '@/components/ui';
import { enableNotifications } from '@/lockdown';
import { DATA_URL, useStore } from '@/store';
import { colors } from '@/theme';

const HOURS = [1, 3, 6, 24];
const SOURCE = { bundled: 'built into the app', cached: 'last download (offline)', live: 'downloaded just now' };

export default function Settings() {
  const { reminder, update, projections, backtest, source, error, refresh, refreshing } = useStore();
  const [denied, setDenied] = useState(false);

  const toggle = async (on: boolean) => {
    if (on && !(await enableNotifications())) return setDenied(true);
    setDenied(false);
    update({ reminder: { ...reminder, enabled: on } });
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Text style={ui.h2}>LOCKDOWN REMINDER</Text>
      <Panel>
        {Platform.OS === 'web' ? (
          <Text style={ui.muted}>Reminders need the iOS or Android app; browsers get the countdown on Best Team only.</Text>
        ) : (
          <>
            <View style={ui.row}>
              <Text style={[ui.text, { flex: 1 }]}>Remind me before teams lock</Text>
              <Switch
                value={reminder.enabled}
                onValueChange={toggle}
                accessibilityLabel="Lockdown reminder"
                trackColor={{ true: colors.accent, false: colors.border }}
              />
            </View>
            {denied && <Text style={[ui.muted, { color: colors.yellow }]}>Notifications are blocked. Allow them in the system settings.</Text>}
            <View style={[ui.row, { flexWrap: 'wrap' }]}>
              {HOURS.map((h) => (
                <Pressable
                  key={h}
                  onPress={() => update({ reminder: { ...reminder, hoursBefore: h } })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: reminder.hoursBefore === h }}
                  style={[ui.button, { paddingVertical: 6 }, reminder.hoursBefore === h && { borderColor: colors.accent }]}>
                  <Text style={ui.buttonText}>{h}H BEFORE</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </Panel>

      <Text style={ui.h2}>DATA</Text>
      <Panel>
        <Text style={ui.text}>{projections.race.name}</Text>
        <Text style={ui.muted}>
          Projections from {new Date(projections.generatedAt).toLocaleString()} ({SOURCE[source]})
        </Text>
        <Text style={ui.muted}>Backtest from {new Date(backtest.generatedAt).toLocaleString()}</Text>
        {error && source !== 'live' && <Text style={[ui.muted, { color: colors.yellow }]}>Update failed: {error}</Text>}
        <Text style={ui.muted}>Source: {DATA_URL || 'same site'}</Text>
        <Button label={refreshing ? 'CHECKING…' : 'CHECK FOR NEW PROJECTIONS'} onPress={refresh} disabled={refreshing} />
      </Panel>

      <Text style={ui.h2}>ABOUT</Text>
      <Panel>
        <Text style={ui.num}>ENGINE v{ENGINE_VERSION}</Text>
        <Text style={ui.muted}>
          Data: Jolpica (results) and OpenF1 (practice). Projections are rebuilt by a scheduled GitHub Action. Salaries, team and
          contracts stay on this device. Not affiliated with GridRival or Formula 1.
        </Text>
      </Panel>
    </ScrollView>
  );
}
