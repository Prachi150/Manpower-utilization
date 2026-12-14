import type { Metadata } from 'next';
import SettingsPage from '@/components/settings/SettingsPage';

export const metadata: Metadata = {
  title: 'Settings · Manpower Visibility',
  description: 'Shift, breaks, working days, standard test times, utilization colours and people shown, saved in IOsense user config',
};

export default function Page() {
  // A separate page: settings are kept in the user's IOsense UserConfig; the dashboard (/) does not read them yet.
  return <SettingsPage />;
}
