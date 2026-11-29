import { optimizeTeam, type TeamOption } from '@gridrival/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Panel, ui } from '@/components/ui';
import { LockdownBanner } from '@/lockdown';
import { useNames, useStore } from '@/store';
import { colors } from '@/theme';

/** New signings from "I signed this team" get this length; editable in My Team. */
const DEFAULT_CONTRACT_RACES = 3;

export default function BestTeam() {
  const { salaries, teamValue, contracts, loaded, update, projections, driverSlots } = useStore();
  const { codeOf, nameOf, salaryOf } = useNames();
  const [signed, setSigned] = useState(false);

  const options = useMemo(
    () =>
      optimizeTeam({
        drivers: projections.drivers.map((d) => ({ id: d.id, points: d.mean, salary: salaryOf(d.id, salaries).value })),
        constructors: projections.constructors.map((c) => ({ id: c.id, points: c.mean, salary: salaryOf(c.id, salaries).value })),
        teamValue,
        contracts,
        top: 5,
        driverSlots,
      }),
    // salaryOf only reads projections + salaries, both listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [salaries, teamValue, contracts, projections, driverSlots],
  );

  if (!loaded) return null;
  const best = options[0];
  if (!best)
    return (
      <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
        <Panel accent>
          <Text style={ui.title}>NO TEAM FITS</Text>
          <Text style={ui.muted}>No legal team fits a £{teamValue}M budget. Check the team value and contracts in My Team.</Text>
        </Panel>
      </ScrollView>
    );

  const ids = [...best.drivers, best.constructorId];
  const estimated = ids.filter((id) => salaryOf(id, salaries).estimated).length;
  const pointsOf = (id: string) =>
    (projections.drivers.find((d) => d.id === id) ?? projections.constructors.find((c) => c.id === id))!.mean;

  const signTeam = (o: TeamOption) => {
    const kept = contracts.filter((c) => o.keep.includes(c.elementId));
    const fresh = o.sign.map((id) => ({ elementId: id, signedSalary: salaryOf(id, salaries).value, racesLeft: DEFAULT_CONTRACT_RACES }));
    update({ contracts: [...kept, ...fresh], teamValue: o.budget, talentDriverId: o.talentDriverId });
    setSigned(true);
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Panel accent>
        <Text style={ui.title}>{projections.race.name.toUpperCase()}</Text>
        <LockdownBanner />
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <View>
            <Text style={ui.muted}>EXPECTED POINTS</Text>
            <Text style={[ui.title, { fontSize: 28 }]}>{best.points.toFixed(0)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={ui.muted}>COST / BUDGET</Text>
            <Text style={ui.num}>
              £{best.cost.toFixed(1)}M / £{best.budget.toFixed(1)}M
            </Text>
          </View>
        </View>
        {estimated > 0 && (
          <Text style={[ui.muted, { color: colors.yellow }]}>
            {estimated} of these salaries are estimates. Enter real GridRival salaries for a reliable pick.
          </Text>
        )}
      </Panel>

      {ids.map((id) => {
        const talent = id === best.talentDriverId;
        const s = salaryOf(id, salaries);
        const kept = best.keep.includes(id);
        return (
          <Panel key={id} style={{ paddingVertical: 10 }}>
            <View style={ui.row}>
              <Text style={[ui.tag, { color: kept ? colors.green : colors.accent, borderColor: kept ? colors.green : colors.accent }]}>
                {kept ? 'KEEP' : 'SIGN'}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={ui.text}>
                  {nameOf(id)}
                  {talent && <Text style={{ color: colors.purple }}> · TALENT 2×</Text>}
                </Text>
                <Text style={ui.muted}>
                  £{s.value.toFixed(1)}M{s.estimated ? ' est.' : ''}
                </Text>
              </View>
              <Text style={ui.num}>{(pointsOf(id) * (talent ? 2 : 1)).toFixed(0)}</Text>
            </View>
          </Panel>
        );
      })}

      {best.release.length > 0 && (
        <Panel>
          <Text style={[ui.text, { color: colors.yellow }]}>Release early: {best.release.map(nameOf).join(', ')}</Text>
          <Text style={ui.muted}>Costs 3% of their salary from team value (already in the budget above).</Text>
        </Panel>
      )}

      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Button primary label={signed ? 'SAVED TO MY TEAM' : 'I SIGNED THIS TEAM'} onPress={() => signTeam(best)} disabled={signed} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="EDIT SALARIES" onPress={() => router.push('/salaries')} />
        </View>
      </View>
      {signed && <Text style={ui.muted}>New contracts saved with {DEFAULT_CONTRACT_RACES} races; change lengths in My Team.</Text>}

      <Text style={ui.h2}>ALTERNATIVES</Text>
      {options.slice(1).map((o, i) => {
        const oIds = [...o.drivers, o.constructorId];
        const out = ids.filter((id) => !oIds.includes(id)).map(codeOf);
        const inn = oIds.filter((id) => !ids.includes(id)).map(codeOf);
        return (
          <Panel key={i} style={{ paddingVertical: 8 }}>
            <View style={ui.row}>
              <Text style={[ui.num, { flex: 1 }]}>
                {out.length ? `−${out.join(' −')}  +${inn.join(' +')}` : 'same team'}
                {o.talentDriverId !== best.talentDriverId ? `  (talent ${codeOf(o.talentDriverId ?? '-')})` : ''}
              </Text>
              <Text style={ui.num}>
                {o.points.toFixed(0)} · £{o.cost.toFixed(1)}M
              </Text>
            </View>
          </Panel>
        );
      })}
    </ScrollView>
  );
}
