// Capacitor Configuration for Native iOS & Android App Packaging
// Run: cd client && npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
// Then: npm run build && npx cap add ios && npx cap add android && npx cap sync
const config = {
  appId: 'ke.co.couradeliveries.app',
  appName: 'Coura Deliveries',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#ffffff',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#ffffff',
    },
  },
};

export default config;
