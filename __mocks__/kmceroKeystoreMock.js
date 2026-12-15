// Mock del módulo kmcero-keystore para Jest (CJS, el TS ESM real no se puede
// transformar). Espeja la degradación grácil de Expo Go / sin build nativo:
// isNativeAvailable() = false, hasBootstrapHmacSecret() = false,
// hasPbkdf2HmacSha256() = false; los métodos que dependen del nativo lanzan.
// pickBootstrapKid cae al fallback JS (guía 04 §5.13).
const DEV_BUILD_MSG =
  'KmceroKeystore requiere Development Build / EAS (no Expo Go). Usa `eas build --profile production` o `npx expo run:android`.';

const requireDevBuild = () => {
  throw new Error(DEV_BUILD_MSG);
};

module.exports = {
  KmceroKeystore: {
    isNativeAvailable: jest.fn(() => false),
    ensureSigningKey: jest.fn(async () => {
      requireDevBuild();
    }),
    getAttestationChain: jest.fn(async () => {
      requireDevBuild();
    }),
    signBase64Url: jest.fn(async () => {
      requireDevBuild();
    }),
    getSigningCertSha256Hex: jest.fn(async () => {
      requireDevBuild();
    }),
    pickBootstrapKid: jest.fn((serverKids) => serverKids[0] ?? 'legacy'),
    computeBootstrapMac: jest.fn(async () => {
      requireDevBuild();
    }),
    computeLegacyAppHmacHex: jest.fn(async () => {
      requireDevBuild();
    }),
    hasBootstrapHmacSecret: jest.fn(() => false),
    hasPbkdf2HmacSha256: jest.fn(() => false),
    pbkdf2HmacSha256: jest.fn(() => {
      requireDevBuild();
    }),
    getPlatformAttestationToken: jest.fn(async () => null),
  },
};
