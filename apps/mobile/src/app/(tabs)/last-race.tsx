import { optimizeTeam, salariesBefore } from '@gridrival/engine';
import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Panel, ui } from '@/components/ui';
import { useNames, useStore } from '@/store';
import { colors } from '@/theme';

/** Best 3 teams for the last finished race, picked with hindsight from its real fantasy points. */
export default function LastRace() {
  const { projections, enteredSalaries, salariesAsOf, teamValue, loaded } = useStore();
  const { codeOf, nameOf, salaryOf } = useNames();
  const event = projections.salaryEvents?.at(-1);

  const result = useMemo(() => {
    if (!event) return undefined;
    // Prices going into that race when they can be derived from the entered salaries; else today's prices.
    const before = salariesBefore(enteredSalaries, salariesAsOf, projections.salaryEvents!, projections.race.year, event.round);
    const price = (id: string) => before?.[id] ?? salaryOf(id).value;
    const exact = (id: string) => before?.[id] !== undefined;
    const ids = [...Object.keys(event.drivers), ...Object.keys(event.constructors)];
    const teams = optimizeTeam({
      drivers: Object.entries(event.drivers).map(([id, points]) => ({ id, points, salary: price(id) })),
      constructors: Object.entries(event.constructors).map(([id, points]) => ({ id, points, salary: price(id) })),
      teamValue,
      top: 3,
    });
    return { teams, price, allExact: ids.every(exact) };
    // salaryOf only reads projections + the current salaries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, enteredSalaries, salariesAsOf, projections, teamValue]);

  if (!loaded) return null;
  if (!event || !result)
    return (
      <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
        <Panel accent>
          <Text style={ui.title}>NO RACE YET</Text>
          <Text style={ui.muted}>The best teams in hindsight appear after the first race of the season.</Text>
        </Panel>
      </ScrollView>
    );

  const points = (id: string) => event.drivers[id] ?? event.constructors[id] ?? 0;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content}>
      <Panel accent>
        <Text style={ui.title}>{(event.name ?? `Round ${event.round}`).toUpperCase()}</Text>
        <Text style={ui.muted}>
          The best teams you could have picked with hindsight, from the real fantasy points, within your £{teamValue}M budget.
        </Text>
        {!result.allExact && (
          <Text style={[ui.muted, { color: colors.yellow }]}>
            Uses today&apos;s prices for some picks: real prices for this race are only known from the race you pasted salaries for.
          </Text>
        )}
      </Panel>

      {result.teams.length === 0 && <Text style={ui.muted}>No team fits a £{teamValue}M budget.</Text>}
      {result.teams.map((t, i) => (
        <Panel key={i} style={{ gap: 4 }}>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.title}>#{i + 1}</Text>
            <Text style={[ui.title, { fontSize: 22 }]}>{t.points.toFixed(0)} pts</Text>
          </View>
          <Text style={ui.muted}>Cost £{t.cost.toFixed(1)}M</Text>
          {[...t.drivers, t.constructorId].map((id) => {
            const talent = id === t.talentDriverId;
            return (
              <View key={id} style={ui.row}>
                <Text style={[ui.text, { flex: 1 }]}>
                  {t.drivers.includes(id) ? `${codeOf(id)} · ${nameOf(id)}` : nameOf(id)}
                  {talent && <Text style={{ color: colors.purple }}> · TALENT 2×</Text>}
                </Text>
                <Text style={ui.muted}>£{result.price(id).toFixed(1)}M</Text>
                <Text style={[ui.num, { width: 48, textAlign: 'right' }]}>{(points(id) * (talent ? 2 : 1)).toFixed(0)}</Text>
              </View>
            );
          })}
        </Panel>
      ))}
    </ScrollView>
  );
}
