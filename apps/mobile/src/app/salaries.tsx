import { parseSalaries, type ImportResult } from '@gridrival/engine';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, NumberField, Panel, ui } from '@/components/ui';
import { useNames, useStore } from '@/store';
import { colors } from '@/theme';

export default function Salaries() {
  const { salaries, update, projections, salariesRolled } = useStore();
  const { codeOf, nameOf, salaryOf } = useNames();
  const elements = [
    ...projections.drivers.map((d) => ({ id: d.id, kind: 'driver' as const, code: codeOf(d.id), name: nameOf(d.id) })),
    ...projections.constructors.map((c) => ({ id: c.id, kind: 'constructor' as const, name: nameOf(c.id) })),
  ];
  const [paste, setPaste] = useState('');
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const set = (id: string, v: number | undefined) => {
    const next = { ...salaries };
    if (v === undefined) delete next[id];
    else next[id] = v;
    update({ salaries: next });
  };
  const entered = elements.filter((e) => salaries[e.id] !== undefined).length;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Panel accent>
        <Text style={ui.title}>GRIDRIVAL SALARIES</Text>
        <Text style={ui.muted}>
          {entered}/{elements.length} entered. Empty fields use the estimate (grey), replayed from this season&apos;s results.
        </Text>
        <Text style={ui.muted}>
          Entered salaries update themselves after every race with GridRival&apos;s salary formula
          {salariesRolled > 0 ? ` (updated through ${salariesRolled} race${salariesRolled > 1 ? 's' : ''} so far)` : ''}. Paste a fresh list
          now and then to correct any drift.
        </Text>
      </Panel>

      <Text style={ui.h2}>PASTE FROM GRIDRIVAL</Text>
      <Panel>
        <TextInput
          value={paste}
          onChangeText={(t) => {
            setPaste(t);
            setPreview(null);
          }}
          multiline
          placeholder={'Copy the driver/constructor list from GridRival and paste it here, e.g.\nMax Verstappen  £28.4M'}
          placeholderTextColor={colors.muted}
          accessibilityLabel="Pasted salary list"
          style={[ui.input, { width: '100%', minHeight: 100, textAlign: 'left', textAlignVertical: 'top' }]}
        />
        {!preview ? (
          <Button label="READ PASTED TEXT" onPress={() => setPreview(parseSalaries(paste, elements))} disabled={!paste.trim()} />
        ) : (
          <>
            <Text style={ui.text}>Found {Object.keys(preview.salaries).length} salaries:</Text>
            <Text style={ui.num}>
              {Object.entries(preview.salaries)
                .map(([id, v]) => `${codeOf(id)} ${v.toFixed(1)}`)
                .join('  ·  ')}
            </Text>
            {preview.unmatched.length > 0 && (
              <Text style={[ui.muted, { color: colors.yellow }]}>Not understood: {preview.unmatched.join(' | ')}</Text>
            )}
            <View style={ui.row}>
              <Button
                primary
                label="APPLY"
                disabled={Object.keys(preview.salaries).length === 0}
                onPress={() => {
                  update({ salaries: { ...salaries, ...preview.salaries } });
                  setPaste('');
                  setPreview(null);
                }}
              />
              <Button label="CANCEL" onPress={() => setPreview(null)} />
            </View>
          </>
        )}
      </Panel>

      {(['driver', 'constructor'] as const).map((kind) => (
        <View key={kind} style={{ gap: 8 }}>
          <Text style={ui.h2}>{kind === 'driver' ? 'DRIVERS' : 'CONSTRUCTORS'}</Text>
          {elements
            .filter((e) => e.kind === kind)
            .map((e) => (
              <Panel key={e.id} style={{ paddingVertical: 8 }}>
                <View style={ui.row}>
                  <Text style={[ui.text, { flex: 1 }]}>{e.name}</Text>
                  <Text style={ui.muted}>£M</Text>
                  <NumberField
                    label={`${e.name} salary`}
                    value={salaries[e.id]}
                    placeholder={salaryOf(e.id, {}).value.toFixed(1)}
                    onChange={(v) => set(e.id, v)}
                    max={60}
                  />
                </View>
              </Panel>
            ))}
        </View>
      ))}
      {/* Two taps: typed salaries are tedious to re-enter. */}
      <Button
        label={confirmClear ? 'TAP AGAIN TO CLEAR ALL' : 'CLEAR ALL ENTERED SALARIES'}
        disabled={entered === 0}
        onPress={() => {
          if (!confirmClear) return setConfirmClear(true);
          update({ salaries: {} });
          setConfirmClear(false);
        }}
      />
    </ScrollView>
  );
}
