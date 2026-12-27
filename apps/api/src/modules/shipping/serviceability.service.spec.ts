import {
  NotServiceableError,
  ValidationError,
} from '../../common/errors/domain-errors';
import type { RedisService } from '../../common/redis/redis.service';
import { FakeShippingProvider } from './fake-shipping-provider';
import { ServiceabilityService } from './serviceability.service';

function setup(provider = new FakeShippingProvider()) {
  const store = new Map<string, unknown>();
  const redis = {
    key: (...parts: (string | number)[]) => parts.join(':'),
    cacheAside: jest.fn(
      async (key: string, _ttl: number, loader: () => Promise<unknown>) => {
        if (store.has(key)) return store.get(key);
        const value = await loader();
        store.set(key, value);
        return value;
      },
    ),
  };
  const service = new ServiceabilityService(
    provider,
    redis as unknown as RedisService,
  );
  return { service, provider, redis };
}

describe('ServiceabilityService', () => {
  it('calls the provider on a cache miss and not on a hit', async () => {
    const { service, provider } = setup();

    const first = await service.check('700001');
    const second = await service.check('700001');

    expect(first).toMatchObject({
      pincode: '700001',
      serviceable: true,
      estimatedDays: 3,
    });
    expect(second).toEqual(first);
    expect(provider.calls).toEqual(['700001']);
  });

  it('caches each pincode separately', async () => {
    const { service, provider } = setup();
    await service.check('700001');
    await service.check('560001');
    expect(provider.calls).toEqual(['700001', '560001']);
  });

  it('normalizes spaces before caching', async () => {
    const { service, provider } = setup();
    await service.check('700 001');
    await service.check('700001');
    expect(provider.calls).toEqual(['700001']);
  });

  it('reports a non-serviceable pincode without throwing', async () => {
    const { service } = setup();
    await expect(service.check('700000')).resolves.toMatchObject({
      serviceable: false,
      estimatedDays: null,
      estimatedDeliveryDate: null,
    });
  });

  it('assertServiceable throws for a non-serviceable pincode and passes for a serviceable one', async () => {
    const { service } = setup();
    await expect(service.assertServiceable('700000')).rejects.toBeInstanceOf(
      NotServiceableError,
    );
    await expect(service.assertServiceable('700001')).resolves.toMatchObject({
      serviceable: true,
    });
  });

  it('rejects an invalid pincode without calling the provider', async () => {
    const { service, provider } = setup();
    await expect(service.check('012345')).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(service.check('abc')).rejects.toBeInstanceOf(ValidationError);
    expect(provider.calls).toEqual([]);
  });

  it('does not cache a provider failure', async () => {
    const provider = new FakeShippingProvider();
    const spy = jest
      .spyOn(provider, 'checkServiceability')
      .mockRejectedValueOnce(new Error('shiprocket down'));
    const { service } = setup(provider);

    await expect(service.check('700001')).rejects.toThrow('shiprocket down');
    await expect(service.check('700001')).resolves.toMatchObject({
      serviceable: true,
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
