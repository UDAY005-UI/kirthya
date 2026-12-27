import type { PrismaClient } from '@repo/db';
import { FakeNotifier } from '../../modules/notifications/fake-notifier';
import type { ShipmentGateway } from '../../modules/shipping/shipment-gateway';
import type { AppConfigService } from '../config/config.module';
import type { RedisService } from '../redis/redis.service';
import type { AlertSignalService } from './alert-signal.service';
import { AlertsService, type AlertFinding } from './alerts.service';

function setup(config: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    SHIPPING_PROVIDER: 'shiprocket',
    WALLET_ALERT_INR: 500,
    STORE_NAME: 'Kirthya',
    ALERT_SLACK_WEBHOOK: 'https://hooks.slack.test/abc',
    ALERT_EMAIL_TO: 'owner@example.com',
    ...config,
  };
  const count = () => jest.fn().mockResolvedValue(0);
  const prisma = {
    order: { count: count() },
    payment: { count: count() },
    shipment: { count: count() },
    refund: { count: count() },
    paymentWebhookEvent: { count: count() },
    outboxEvent: { count: count() },
  };
  const queues = [
    {
      name: 'outbox',
      getJobCounts: jest.fn().mockResolvedValue({ waiting: 0, active: 0 }),
    },
  ];
  const gateway = { getWalletBalance: jest.fn().mockResolvedValue(5000) };
  const signals = {
    signatureFailures: jest
      .fn()
      .mockResolvedValue({ razorpay: 0, shiprocket: 0, clerk: 0 }),
  };
  const email = new FakeNotifier();

  const store = new Map<string, string>();
  const redis = {
    key: (...p: (string | number)[]) => p.join(':'),
    client: {
      set: jest.fn(
        (k: string, _v: string, _ex: string, _ttl: number, nx: string) => {
          const taken = nx === 'NX' && store.has(k);
          if (!taken) store.set(k, '1');
          return Promise.resolve(taken ? null : 'OK');
        },
      ),
      del: jest.fn((...keys: string[]) => {
        keys.forEach((k) => store.delete(k));
        return Promise.resolve(keys.length);
      }),
    },
  };

  const service = new AlertsService(
    prisma as unknown as PrismaClient,
    queues,
    gateway as unknown as ShipmentGateway,
    email,
    signals as unknown as AlertSignalService,
    redis as unknown as RedisService,
    { get: (k: string) => values[k] } as unknown as AppConfigService,
  );
  return { service, prisma, queues, gateway, signals, email, store };
}

type Mocks = ReturnType<typeof setup>;

const scenarios: [string, (m: Mocks) => void][] = [
  ['stuck_pending_orders', (m) => m.prisma.order.count.mockResolvedValue(2)],
  ['amount_mismatch', (m) => m.prisma.payment.count.mockResolvedValue(1)],
  [
    'shipments_pending_creation',
    (m) => m.prisma.shipment.count.mockResolvedValue(1),
  ],
  ['failed_refunds', (m) => m.prisma.refund.count.mockResolvedValue(1)],
  [
    'webhook_signature_failures',
    (m) =>
      m.signals.signatureFailures.mockResolvedValue({
        razorpay: 3,
        shiprocket: 0,
        clerk: 0,
      }),
  ],
  [
    'queue_backlog',
    (m) =>
      m.queues[0].getJobCounts.mockResolvedValue({ waiting: 101, active: 0 }),
  ],
  [
    'unprocessed_webhooks',
    (m) => m.prisma.paymentWebhookEvent.count.mockResolvedValue(1),
  ],
  [
    'failed_outbox_events',
    (m) => m.prisma.outboxEvent.count.mockResolvedValue(1),
  ],
  [
    'low_shiprocket_wallet',
    (m) => m.gateway.getWalletBalance.mockResolvedValue(100),
  ],
];

describe('AlertsService.collect', () => {
  it('raises nothing when the system is healthy', async () => {
    await expect(setup().service.collect()).resolves.toEqual([]);
  });

  it.each(scenarios)('raises %s, and only that alert', async (key, arrange) => {
    const m = setup();
    arrange(m);

    const findings = await m.service.collect();

    expect(findings.map((f) => f.key)).toEqual([key]);
    expect(findings[0].title).not.toBe('');
    expect(findings[0].detail).not.toBe('');
  });

  it('stays quiet just below each threshold', async () => {
    const m = setup();
    m.signals.signatureFailures.mockResolvedValue({
      razorpay: 1,
      shiprocket: 1,
      clerk: 0,
    });
    m.queues[0].getJobCounts.mockResolvedValue({ waiting: 100, active: 50 });
    m.gateway.getWalletBalance.mockResolvedValue(500);

    await expect(m.service.collect()).resolves.toEqual([]);
  });

  it('adds up signature failures across providers', async () => {
    const m = setup();
    m.signals.signatureFailures.mockResolvedValue({
      razorpay: 1,
      shiprocket: 1,
      clerk: 1,
    });
    await expect(m.service.collect()).resolves.toEqual([
      expect.objectContaining({ key: 'webhook_signature_failures' }),
    ]);
  });

  it('skips the wallet check unless Shiprocket is the provider', async () => {
    const m = setup({ SHIPPING_PROVIDER: 'fake' });
    m.gateway.getWalletBalance.mockResolvedValue(0);

    await expect(m.service.collect()).resolves.toEqual([]);
    expect(m.gateway.getWalletBalance).not.toHaveBeenCalled();
  });

  it('keeps running the other checks when one of them breaks', async () => {
    const m = setup();
    m.prisma.order.count.mockRejectedValue(new Error('db hiccup'));
    m.prisma.outboxEvent.count.mockResolvedValue(1);

    const findings = await m.service.collect();

    expect(findings.map((f) => f.key)).toEqual(['failed_outbox_events']);
  });
});

describe('AlertsService.notify', () => {
  const finding: AlertFinding = {
    key: 'failed_refunds',
    title: '1 refund(s) failed or stuck',
    detail: 'Check Razorpay.',
  };
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('ok', { status: 200 }));
  });
  afterEach(() => fetchMock.mockRestore());

  it('sends a new alert to Slack and by email', async () => {
    const { service, email } = setup();

    await expect(service.notify([finding])).resolves.toEqual([finding]);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://hooks.slack.test/abc',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('1 refund(s) failed or stuck') as unknown,
      }),
    );
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({
      to: 'owner@example.com',
      subject: '[Alert] 1 issue(s) at Kirthya',
    });
    expect(email.sent[0].text).toContain('Check Razorpay.');
  });

  it('does not repeat an alert that is still firing', async () => {
    const { service, email } = setup();

    await service.notify([finding]);
    await expect(service.notify([finding])).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(email.sent).toHaveLength(1);
  });

  it('announces the problem again if it clears and then comes back', async () => {
    const { service, email } = setup();

    await service.notify([finding]);
    await service.notify([]); // fixed
    await expect(service.notify([finding])).resolves.toEqual([finding]);

    expect(email.sent).toHaveLength(2);
  });

  it('still sends the email when Slack is down', async () => {
    const { service, email } = setup();
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }));

    await service.notify([finding]);

    expect(email.sent).toHaveLength(1);
  });

  it('uses only the channels that are configured', async () => {
    const { service, email } = setup({
      ALERT_SLACK_WEBHOOK: undefined,
      ALERT_EMAIL_TO: undefined,
    });

    await expect(service.notify([finding])).resolves.toEqual([finding]);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(email.sent).toHaveLength(0);
  });

  it('escapes anything that ends up in the email html', async () => {
    const { service, email } = setup();

    await service.notify([
      { key: 'failed_refunds', title: '<b>x</b>', detail: 'a & b' },
    ]);

    expect(email.sent[0].html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(email.sent[0].html).toContain('a &amp; b');
  });
});
