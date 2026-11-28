import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Panel, ui } from '@/components/ui';
import { useStore } from '@/store';
import { colors } from '@/theme';

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 130 }}>
      <Text style={ui.muted}>{label}</Text>
      <Text style={[ui.title, { fontSize: 22 }]}>{value}</Text>
      {sub && <Text style={ui.muted}>{sub}</Text>}
    </View>
  );
}

export default function Backtest() {
  const { backtest: data } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const code = (id: string) => data.names[id]?.code ?? id;
  const name = (id: string) => data.names[id]?.name ?? id;
  const s = data.summary;
  const capture = s.bestActual ? (s.teamActual / s.bestActual) * 100 : 0;
  const tuned = data.grid[0];
  const c = data.config;
  const shipped = data.grid.find(
    (g) => g.gridWeight === c.gridWeight && g.raceNoise === c.raceNoise && g.qualiNoise === c.qualiNoise && g.decay === c.decay,
  );

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Panel accent>
        <Text style={ui.title}>BACKTEST {data.evaluatedOn.join(', ')}</Text>
        <Text style={ui.muted}>
          {s.races} races projected blind (only data from before qualifying), then compared with what really happened.
        </Text>
        <View style={[ui.row, { flexWrap: 'wrap', marginTop: 6 }]}>
          <Stat label="DRIVER ERROR" value={`${s.driverMae.toFixed(1)} pts`} sub={`naive "same as last race": ${s.naiveMae.toFixed(1)}`} />
          <Stat label="RANK CORRELATION" value={s.spearman.toFixed(2)} sub="1 = perfect order" />
          <Stat label="TEAM POINTS / RACE" value={s.teamActual.toFixed(0)} sub={`best possible ${s.bestActual.toFixed(0)} (${capture.toFixed(0)}%)`} />
          <Stat label="CONSTRUCTOR ERROR" value={`${s.constructorMae.toFixed(1)} pts`} />
        </View>
      </Panel>

      <Text style={ui.h2}>RACE BY RACE</Text>
      {data.races.map((r) => {
        const key = `${r.year}-${r.round}`;
        const pct = r.bestActual ? r.team.actual / r.bestActual : 0;
        return (
          <Pressable
            key={key}
            onPress={() => setOpen(open === key ? null : key)}
            accessibilityRole="button"
            accessibilityLabel={`${r.name}: team scored ${r.team.actual.toFixed(0)} of best ${r.bestActual.toFixed(0)}`}>
            <Panel style={{ paddingVertical: 8 }}>
              <View style={ui.row}>
                <Text style={[ui.muted, { width: 24 }]}>R{r.round}</Text>
                <Text style={[ui.text, { flex: 1 }]}>{r.name.replace(' Grand Prix', '')}</Text>
                <Text style={[ui.num, { color: pct >= 0.85 ? colors.green : pct >= 0.7 ? colors.text : colors.yellow }]}>
                  {r.team.actual.toFixed(0)}
                </Text>
                <Text style={ui.muted}>/ {r.bestActual.toFixed(0)}</Text>
              </View>
              <View style={{ height: 4, backgroundColor: colors.bg, marginLeft: 34 }}>
                <View style={{ width: `${Math.min(1, pct) * 100}%`, height: 4, backgroundColor: colors.accent }} />
              </View>
              {open === key && (
                <View style={{ marginLeft: 34, gap: 2 }}>
                  <Text style={ui.muted}>
                    Pick: {r.team.drivers.map((id) => (id === r.team.talentDriverId ? `${code(id)}×2` : code(id))).join(' ')} · {name(r.team.constructorId)}
                  </Text>
                  <Text style={ui.muted}>
                    Projected {r.team.projected.toFixed(0)} · driver error {r.driverMae.toFixed(1)} · rank corr {r.spearman.toFixed(2)}
                  </Text>
                </View>
              )}
            </Panel>
          </Pressable>
        );
      })}

      {tuned && (
        <Text style={ui.muted}>
          Tuning on {data.tunedOn.join(', ')}: best setting (grid weight {tuned.gridWeight}, race noise {tuned.raceNoise}, quali noise{' '}
          {tuned.qualiNoise}, decay {tuned.decay}) scored {tuned.driverMae.toFixed(2)} pts error
          {shipped ? ` vs ${shipped.driverMae.toFixed(2)} for the settings in use` : ''}. Team picks use estimated salaries and a £100M
          budget.
        </Text>
      )}
    </ScrollView>
  );
}
