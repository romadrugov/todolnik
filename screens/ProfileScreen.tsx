import React from 'react';
import { useStore } from '../context/AppContext';
import SettingsScreen from './settings/SettingsScreen';
import WelcomeScreen from './WelcomeScreen';

interface ProfileScreenProps {
  onBack: () => void;
  /** Desktop: settings open as a window over the home screen. */
  windowed?: boolean;
}

const ProfileScreen: React.FC<ProfileScreenProps> = ({ onBack, windowed = false }) => {
  const { user } = useStore();
  return user ? <SettingsScreen onBack={onBack} windowed={windowed} /> : <WelcomeScreen />;
};

export default ProfileScreen;
