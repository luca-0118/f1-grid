import type { ProjectionsFile } from '@gridrival/engine';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '@/store';
import { colors, mono } from '@/theme';
const LABELS: Record<string, string> = {
  qualifying: 'Qualifying',
  race: 'Race',
  sprint: 'Sprint',
  overtake: 'Overtakes',
  improvement: 'Improvement',
  teammate: 'Beat teammate',
  completion: 'Completion',
};

type Row = ProjectionsFile['constructors'][number] & { sub?: string };

export default function Projections() {
  const { projections: data } = useStore();
  const [tab, setTab] = useState<'drivers' | 'constructors'>('drivers');
  const [open, setOpen] = useState<string | null>(null);
  const { race } = data;

  const rows: Row[] =
    tab === 'drivers'
      ? data.drivers.map((d) => ({
          ...d,
          sub: `${data.names[d.constructorId]?.name ?? d.constructorId} · Q ${d.qualiPos.toFixed(1)} · R ${d.racePos.toFixed(1)} · DNF ${Math.round(d.dnfRate * 100)}%`,
        }))
      : data.constructors;
  const max = Math.max(...rows.map((r) => r.p90));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>{race.name.toUpperCase()}</Text>
        <Text style={styles.muted}>
          {race.year} · Round {race.round} · {new Date(race.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </Text>
        <View style={styles.tags}>
          {race.sprint && <Text style={[styles.tag, { color: colors.purple }]}>SPRINT</Text>}
          <Text style={[styles.tag, { color: race.qualifyingKnown ? colors.green : colors.yellow }]}>
            {race.qualifyingKnown ? 'REAL GRID' : 'GRID SIMULATED'}
          </Text>
          {race.practiceUsed.length > 0 && (
            <Text style={[styles.tag, { color: colors.green }]}>FP{race.practiceUsed.map((s) => s.replace('Practice ', '')).join('+')}</Text>
          )}
          {race.sprintKnown && <Text style={[styles.tag, { color: colors.green }]}>SPRINT DONE</Text>}
          <Text style={styles.tag}>{data.iterations.toLocaleString()} SIMS</Text>
        </View>
        <Text style={styles.muted}>Updated {new Date(data.generatedAt).toLocaleString()}</Text>
      </View>

      <View style={styles.segment} accessibilityRole="tablist">
        {(['drivers', 'constructors'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            style={[styles.segmentItem, tab === t && styles.segmentActive]}>
            <Text style={[styles.segmentText, tab === t && { color: colors.text }]}>{t.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      {rows.map((r, i) => {
        const expanded = open === r.id;
        return (
          <Pressable
            key={r.id}
            onPress={() => setOpen(expanded ? null : r.id)}
            accessibilityRole="button"
            accessibilityLabel={`${data.names[r.id]?.name ?? r.id}, ${r.mean.toFixed(0)} points expected, range ${r.p10} to ${r.p90}`}
            style={styles.row}>
            <View style={styles.rowTop}>
              <Text style={styles.pos}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{tab === 'drivers' ? data.names[r.id]?.code : data.names[r.id]?.name ?? r.id}</Text>
                {r.sub && <Text style={styles.muted}>{r.sub}</Text>}
              </View>
              <Text style={styles.points}>{r.mean.toFixed(0)}</Text>
            </View>
            {/* p10–p90 band with the mean marked */}
            <View style={styles.track}>
              <View style={[styles.band, { left: `${(r.p10 / max) * 100}%`, width: `${((r.p90 - r.p10) / max) * 100}%` }]} />
              <View style={[styles.mark, { left: `${(r.mean / max) * 100}%` }]} />
            </View>
            <Text style={styles.range}>
              {r.p10} – {r.p90}
            </Text>
            {expanded && (
              <View style={styles.breakdown}>
                {Object.entries(r.breakdown)
                  .filter(([, v]) => v > 0)
                  .map(([k, v]) => (
                    <View key={k} style={styles.line}>
                      <Text style={styles.muted}>{LABELS[k] ?? k}</Text>
                      <Text style={styles.value}>{v.toFixed(1)}</Text>
                    </View>
                  ))}
              </View>
            )}
          </Pressable>
        );
      })}
      <Text style={styles.muted}>Bar = 80% range (p10–p90), tick = expected points. Tap a row for the breakdown.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8 },
  header: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderLeftColor: colors.accent, borderLeftWidth: 3, padding: 16, gap: 4 },
  title: { ...mono, color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  tags: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  tag: { ...mono, color: colors.muted, fontSize: 11, fontWeight: '700', borderColor: colors.border, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  muted: { color: colors.muted, fontSize: 12 },
  segment: { flexDirection: 'row', borderColor: colors.border, borderWidth: 1 },
  segmentItem: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.panel, borderBottomColor: colors.accent, borderBottomWidth: 2 },
  segmentText: { ...mono, color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  row: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, padding: 12, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pos: { ...mono, color: colors.muted, width: 22, fontSize: 14 },
  name: { ...mono, color: colors.text, fontSize: 15, fontWeight: '700' },
  points: { ...mono, color: colors.text, fontSize: 22, fontWeight: '700' },
  track: { height: 6, backgroundColor: colors.bg, marginLeft: 34 },
  band: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.border },
  mark: { position: 'absolute', top: -2, bottom: -2, width: 2, backgroundColor: colors.accent },
  range: { ...mono, color: colors.muted, fontSize: 11, marginLeft: 34 },
  breakdown: { marginLeft: 34, marginTop: 4, gap: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  value: { ...mono, color: colors.text, fontSize: 12 },
});
