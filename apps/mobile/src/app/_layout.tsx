import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ReminderSync } from '@/lockdown';
import { StoreProvider } from '@/store';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <StoreProvider>
      <StatusBar style="light" />
      <ReminderSync />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
        }}>
        <Stack.Screen name="salaries" options={{ headerShown: true, title: 'Salaries' }} />
      </Stack>
    </StoreProvider>
  );
}
