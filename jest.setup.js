jest.mock('expo/build/winter/winter/runtime.native', () => ({
  get: jest.fn(),
  set: jest.fn(),
}));