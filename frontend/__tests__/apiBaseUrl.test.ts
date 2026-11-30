const mockSourceCode: {
  scriptURL?: string;
  getConstants?: () => { scriptURL: string };
} = {};
const mockApiConfig = { developmentBaseUrl: '', productionBaseUrl: '' };
const mockPlatform = {OS: 'ios'};
// These cases exercise default resolution, independent of a developer's local override.
jest.mock('../src/services/api.config.json', () => mockApiConfig);

jest.mock('react-native', () => ({
  NativeModules: { SourceCode: mockSourceCode },
  Platform: mockPlatform,
}));

function backendUrl() {
  let url = '';
  jest.isolateModules(() => {
    url = require('../src/services/api').API_BASE_URL;
  });
  return url;
}

afterEach(() => {
  delete mockSourceCode.scriptURL;
  delete mockSourceCode.getConstants;
  mockApiConfig.developmentBaseUrl = '';
  mockApiConfig.productionBaseUrl = '';
  mockPlatform.OS = 'ios';
  (globalThis as unknown as {__DEV__: boolean}).__DEV__ = true;
});

test('physical iPhone uses the Metro host from New Architecture constants', () => {
  mockSourceCode.getConstants = () => ({
    scriptURL: 'http://192.168.1.178:8081/index.bundle?platform=ios',
  });
  expect(backendUrl()).toBe('http://192.168.1.178:8000/api');
});

test('legacy SourceCode constants still resolve the physical-device backend', () => {
  mockSourceCode.scriptURL = 'http://192.168.1.178:8081/index.bundle';
  expect(backendUrl()).toBe('http://192.168.1.178:8000/api');
});

test('simulator retains the localhost backend', () => {
  mockSourceCode.getConstants = () => ({
    scriptURL: 'http://localhost:8081/index.bundle',
  });
  expect(backendUrl()).toBe('http://localhost:8000/api');
});

test('an explicit local test-server override takes precedence over Metro discovery', () => {
  mockApiConfig.developmentBaseUrl = 'http://127.0.0.1:18000/api/';
  mockSourceCode.getConstants = () => ({
    scriptURL: 'http://192.168.1.178:8081/index.bundle',
  });
  expect(backendUrl()).toBe('http://127.0.0.1:18000/api');
});

test('Android emulator resolves Metro loopback to the host machine', () => {
  mockPlatform.OS = 'android';
  mockSourceCode.scriptURL = 'http://localhost:8081/index.bundle';
  expect(backendUrl()).toBe('http://10.0.2.2:8000/api');
});

test('hosted development override uses HTTPS independently of Metro', () => {
  mockApiConfig.developmentBaseUrl = 'https://synthetic-api.example/api/';
  expect(backendUrl()).toBe('https://synthetic-api.example/api');
});

test('release selects the production URL despite a local development override', () => {
  (globalThis as unknown as {__DEV__: boolean}).__DEV__ = false;
  mockApiConfig.productionBaseUrl = 'https://synthetic-api.example/api/';
  mockApiConfig.developmentBaseUrl = 'http://localhost:8000/api';
  expect(backendUrl()).toBe('https://synthetic-api.example/api');
});
