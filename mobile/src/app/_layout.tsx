import * as SplashScreen from 'expo-splash-screen';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>Accueil</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="ma-journee">
          <NativeTabs.Trigger.Label>Ma journée</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="calendar" md="today" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="factures">
          <NativeTabs.Trigger.Label>Factures</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="doc.text.fill" md="receipt_long" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="clients">
          <NativeTabs.Trigger.Label>Clients</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person.2.fill" md="people" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="reglages">
          <NativeTabs.Trigger.Label>Réglages</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}
