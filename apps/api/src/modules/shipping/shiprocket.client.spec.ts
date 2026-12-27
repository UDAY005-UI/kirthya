/* eslint-disable @typescript-eslint/require-await */
import type { AppConfigService } from '../../common/config/config.module';
import { ExternalServiceError } from '../../common/errors/domain-errors';
import type { RedisService } from '../../common/redis/redis.service';
import { ShiprocketClient } from './shiprocket.client';

const BASE = 'https://sr.test/v1/external';
const TOKEN_KEY = 'shiprocket:token';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const couriers = (...days: (string | number)[]) => ({
  status: 200,
  data: {
    available_courier_companies: days.map((d) => ({
      estimated_delivery_days: d,
    })),
  },
});

function setup() {
  const store = new Map<string, string>();
  const redis = {
    key: (...parts: (string | number)[]) => parts.join(':'),
    client: {
      get: jest.fn(async (k: string) => store.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => {
        store.set(k, v);
        return 'OK';
      }),
    },
  };

  const values: Record<string, unknown> = {
    SHIPROCKET_BASE_URL: BASE,
    SHIPROCKET_EMAIL: 'api@example.com',
    SHIPROCKET_PASSWORD: 'secret',
    SHIPROCKET_PICKUP_PINCODE: '700001',
  };
  const config = {
    get: (k: string) => values[k],
    getOrThrow: (k: string) => {
      if (values[k] === undefined) throw new Error(`Missing config: ${k}`);
      return values[k];
    },
  };

  const client = new ShiprocketClient(
    config as unknown as AppConfigService,
    redis as unknown as RedisService,
  );
  return { client, store, redis };
}

describe('ShiprocketClient', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let loginCalls: number;
  let serviceabilityCalls: string[]; // Authorization header of each call

  /** Routes by URL; `serviceability` decides the response for the auth header it received. */
  function mockApi(
    serviceability: (auth: string) => Response,
    login?: () => Response,
  ) {
    fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        loginCalls += 1;
        return login ? login() : json(200, { token: `token-${loginCalls}` });
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      serviceabilityCalls.push(auth);
      return serviceability(auth);
    });
  }

  beforeEach(() => {
    loginCalls = 0;
    serviceabilityCalls = [];
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it('logs in once and reuses the cached token', async () => {
    const { client, store } = setup();
    mockApi(() => json(200, couriers(4, '2', 5)));

    const first = await client.checkServiceability('560001', 500);
    await client.checkServiceability('110001', 500);

    expect(loginCalls).toBe(1);
    expect(store.get(TOKEN_KEY)).toBe('token-1');
    expect(serviceabilityCalls).toEqual(['Bearer token-1', 'Bearer token-1']);
    expect(first).toMatchObject({
      pincode: '560001',
      serviceable: true,
      estimatedDays: 2,
    });
  });

  it('uses a token already in Redis without logging in', async () => {
    const { client, store } = setup();
    store.set(TOKEN_KEY, 'cached-token');
    mockApi(() => json(200, couriers(3)));

    await client.checkServiceability('560001', 500);

    expect(loginCalls).toBe(0);
    expect(serviceabilityCalls).toEqual(['Bearer cached-token']);
  });

  it('re-logs in once on a 401 and retries with the new token', async () => {
    const { client, store } = setup();
    store.set(TOKEN_KEY, 'expired');
    mockApi((auth) =>
      auth === 'Bearer expired'
        ? json(401, { message: 'Unauthenticated' })
        : json(200, couriers(3)),
    );

    const result = await client.checkServiceability('560001', 500);

    expect(loginCalls).toBe(1);
    expect(serviceabilityCalls).toEqual(['Bearer expired', 'Bearer token-1']);
    expect(store.get(TOKEN_KEY)).toBe('token-1');
    expect(result.serviceable).toBe(true);
  });

  it('gives up after one retry when the fresh token is also rejected', async () => {
    const { client } = setup();
    mockApi(() => json(401, { message: 'Unauthenticated' }));

    await expect(
      client.checkServiceability('560001', 500),
    ).rejects.toBeInstanceOf(ExternalServiceError);
    expect(loginCalls).toBe(2);
    expect(serviceabilityCalls).toHaveLength(2);
  });

  it('shares one login between concurrent calls', async () => {
    const { client } = setup();
    mockApi(() => json(200, couriers(3)));

    await Promise.all([
      client.checkServiceability('560001', 500),
      client.checkServiceability('110001', 500),
    ]);

    expect(loginCalls).toBe(1);
  });

  it('treats a 404 as not serviceable', async () => {
    const { client } = setup();
    mockApi(() => json(404, { message: 'Sorry, we do not deliver here' }));

    await expect(client.checkServiceability('700000', 500)).resolves.toEqual({
      pincode: '700000',
      serviceable: false,
      estimatedDays: null,
      estimatedDeliveryDate: null,
    });
  });

  it('treats an empty courier list as not serviceable', async () => {
    const { client } = setup();
    mockApi(() => json(200, couriers()));
    await expect(
      client.checkServiceability('700000', 500),
    ).resolves.toMatchObject({ serviceable: false });
  });

  it('raises ExternalServiceError on a 5xx or network failure', async () => {
    const { client } = setup();
    mockApi(() => json(503, {}));
    await expect(
      client.checkServiceability('560001', 500),
    ).rejects.toBeInstanceOf(ExternalServiceError);

    fetchMock.mockRejectedValue(new Error('socket hang up'));
    await expect(
      client.checkServiceability('560001', 500),
    ).rejects.toBeInstanceOf(ExternalServiceError);
  });

  it('raises ExternalServiceError when login fails', async () => {
    const { client } = setup();
    mockApi(
      () => json(200, couriers(3)),
      () => json(403, { message: 'Invalid credentials' }),
    );

    await expect(
      client.checkServiceability('560001', 500),
    ).rejects.toBeInstanceOf(ExternalServiceError);
    expect(serviceabilityCalls).toHaveLength(0);
  });
});
