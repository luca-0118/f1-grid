import { DEFAULT_CONTRACTS, DEFAULT_SCORING, type Contract } from '@gridrival/engine';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, NumberField, Panel, ui } from '@/components/ui';
import { useNames, useStore } from '@/store';
import { colors } from '@/theme';

const { drivers: MAX_DRIVERS, constructors: MAX_CONSTRUCTORS, minContractRaces, maxContractRaces } = DEFAULT_CONTRACTS;
const { maxSalary: TALENT_MAX, multiplier: TALENT_X } = DEFAULT_SCORING.talent;

export default function MyTeam() {
  const { contracts, teamValue, salaries, loaded, update, projections, talentDriverId, driverSlots } = useStore();
  const short = driverSlots < MAX_DRIVERS;
  const { codeOf, isDriver, nameOf, salaryOf } = useNames();
  if (!loaded) return null;

  const setContract = (id: string, patch: Partial<Contract>) =>
    update({ contracts: contracts.map((c) => (c.elementId === id ? { ...c, ...patch } : c)) });
  const remove = (id: string) =>
    update({ contracts: contracts.filter((c) => c.elementId !== id), ...(id === talentDriverId ? { talentDriverId: undefined } : {}) });
  const add = (id: string) =>
    update({ contracts: [...contracts, { elementId: id, signedSalary: salaryOf(id, salaries).value, racesLeft: minContractRaces }] });

  const driverCount = contracts.filter((c) => isDriver(c.elementId)).length;
  const constructorCount = contracts.length - driverCount;
  const inTeam = new Set(contracts.map((c) => c.elementId));
  const spent = contracts.reduce((s, c) => s + c.signedSalary, 0);
  // Talent counts only on a full roster with a current salary under the limit (GridRival rules).
  const talentEligible = (id: string) => salaryOf(id).value <= TALENT_MAX;
  const talentActive = !short && !!talentDriverId && inTeam.has(talentDriverId) && driverCount === MAX_DRIVERS && talentEligible(talentDriverId);
  const mean = (id: string) => (projections.drivers.find((d) => d.id === id) ?? projections.constructors.find((t) => t.id === id))?.mean ?? 0;
  const expected = contracts.reduce((s, c) => s + mean(c.elementId) * (talentActive && c.elementId === talentDriverId ? TALENT_X : 1), 0);

  const picker = (kind: 'driver' | 'constructor') => {
    const list = kind === 'driver' ? projections.drivers : projections.constructors;
    const full = kind === 'driver' ? driverCount >= MAX_DRIVERS : constructorCount >= MAX_CONSTRUCTORS;
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {list
          .filter((e) => !inTeam.has(e.id))
          .map((e) => (
            <Pressable
              key={e.id}
              disabled={full}
              onPress={() => add(e.id)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${nameOf(e.id)}`}
              style={[ui.button, { paddingVertical: 6, paddingHorizontal: 8 }, full && { opacity: 0.3 }]}>
              <Text style={ui.buttonText}>{kind === 'driver' ? codeOf(e.id) : nameOf(e.id)}</Text>
            </Pressable>
          ))}
      </View>
    );
  };

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Panel accent>
        <Text style={ui.title}>MY TEAM</Text>
        <View style={ui.row}>
          <Text style={[ui.text, { flex: 1 }]}>Team value (£M)</Text>
          <NumberField label="Team value" value={teamValue} onChange={(v) => v && update({ teamValue: v })} min={50} max={300} />
        </View>
        <Text style={ui.muted}>
          {driverCount}/{MAX_DRIVERS} drivers · {constructorCount}/{MAX_CONSTRUCTORS} constructor · signed £{spent.toFixed(1)}M
        </Text>
        <View style={ui.row}>
          <Text style={[ui.text, { flex: 1 }]}>Drivers I field</Text>
          <Button label="−" onPress={() => update({ driverSlots: driverSlots - 1 })} disabled={driverSlots <= 1} />
          <Text style={[ui.num, { width: 36, textAlign: 'center' }]} accessibilityLabel={`${driverSlots} of ${MAX_DRIVERS} drivers`}>
            {driverSlots}/{MAX_DRIVERS}
          </Text>
          <Button label="+" onPress={() => update({ driverSlots: driverSlots + 1 })} disabled={driverSlots >= MAX_DRIVERS} />
        </View>
        {short && <Text style={ui.muted}>Best Team picks {driverSlots} driver{driverSlots > 1 ? 's' : ''} and no talent driver (that needs all {MAX_DRIVERS} slots). Stays until you change it.</Text>}
        {contracts.length > 0 && (
          <Text style={ui.text}>
            Expected next race: <Text style={ui.num}>{expected.toFixed(0)} pts</Text>
            {talentDriverId && !talentActive ? (
              <Text style={[ui.muted, { color: colors.yellow }]}>
                {short ? ` (no talent driver with ${driverSlots} drivers)` : ` (talent counts once you have ${MAX_DRIVERS} drivers)`}
              </Text>
            ) : null}
          </Text>
        )}
      </Panel>

      {contracts.length === 0 && (
        <Text style={ui.muted}>No contracts yet. Add your current GridRival team below, or tap &quot;I signed this team&quot; on Best Team.</Text>
      )}
      {contracts.map((c) => (
        <Panel key={c.elementId} style={{ paddingVertical: 8 }}>
          <View style={ui.row}>
            <Text style={[ui.text, { flex: 1 }]}>{nameOf(c.elementId)}</Text>
            {isDriver(c.elementId) && (
              <Pressable
                onPress={() => update({ talentDriverId: talentDriverId === c.elementId ? undefined : c.elementId })}
                disabled={!talentEligible(c.elementId)}
                accessibilityRole="switch"
                accessibilityState={{ checked: talentDriverId === c.elementId, disabled: !talentEligible(c.elementId) }}
                accessibilityLabel={`Talent driver (double points): ${nameOf(c.elementId)}`}
                hitSlop={6}
                style={{
                  borderWidth: 1,
                  borderColor: talentDriverId === c.elementId ? colors.purple : colors.border,
                  paddingVertical: 4,
                  paddingHorizontal: 8,
                  opacity: talentEligible(c.elementId) ? 1 : 0.3,
                }}>
                <Text style={[ui.buttonText, { color: talentDriverId === c.elementId ? colors.purple : colors.muted }]}>
                  {talentEligible(c.elementId) ? `${TALENT_X}×` : `>£${TALENT_MAX}M`}
                </Text>
              </Pressable>
            )}
            <Pressable onPress={() => remove(c.elementId)} accessibilityRole="button" accessibilityLabel={`Remove ${nameOf(c.elementId)}`} hitSlop={8}>
              <Text style={[ui.buttonText, { color: colors.muted }]}>✕</Text>
            </Pressable>
          </View>
          <View style={ui.row}>
            <Text style={[ui.muted, { flex: 1 }]}>Signed at £M</Text>
            <NumberField
              label={`${nameOf(c.elementId)} signed salary`}
              value={c.signedSalary}
              onChange={(v) => v && setContract(c.elementId, { signedSalary: v })}
              max={60}
            />
          </View>
          <View style={ui.row}>
            <Text style={[ui.muted, { flex: 1 }]}>Races left (incl. next)</Text>
            <Button label="−" onPress={() => setContract(c.elementId, { racesLeft: c.racesLeft - 1 })} disabled={c.racesLeft <= minContractRaces} />
            <Text style={[ui.num, { width: 20, textAlign: 'center' }]}>{c.racesLeft}</Text>
            <Button label="+" onPress={() => setContract(c.elementId, { racesLeft: c.racesLeft + 1 })} disabled={c.racesLeft >= maxContractRaces} />
          </View>
        </Panel>
      ))}

      <Text style={ui.h2}>ADD DRIVER</Text>
      {picker('driver')}
      <Text style={ui.h2}>ADD CONSTRUCTOR</Text>
      {picker('constructor')}

      <View style={{ marginTop: 8 }}>
        <Button label="EDIT SALARIES / PASTE IMPORT" onPress={() => router.push('/salaries')} />
      </View>
    </ScrollView>
  );
}
