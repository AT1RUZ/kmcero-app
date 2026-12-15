module.exports = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage/async-storage|expo(nent)?|@expo(nent)?|@expo-google-fonts|react-navigation|@react-navigation|@unimodules|sentry-expo|native-base|react-native-svg|expo-modules-core|expo-secure-store|expo-linking|expo-.*|@expo/.*)/)',
  ],
  setupFilesAfterEnv: ['./jest.setup.js'],
  moduleNameMapper: {
    '^expo/build/winter/winter/(.*)$': '<rootDir>/__mocks__/expoWinterMock.js',
    '^kmcero-keystore$': '<rootDir>/__mocks__/kmceroKeystoreMock.js',
  },
  globals: {
    'ts-jest': {
      isolatedModules: true,
    },
  },
};