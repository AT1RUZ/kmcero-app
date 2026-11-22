import { registerRootComponent } from 'expo';

import App from './App';
import { installNativeSecurityProviders } from './src/security/nativeKeystore';

// PoP / app-key: enlaza PopSigner + AppKeyProvider al Keystore nativo si hay development build.
installNativeSecurityProviders();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
