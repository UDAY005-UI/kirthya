import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Webhook } from 'svix';
import type { AppConfigService } from '../../common/config/config.module';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import type { RedisService } from '../../common/redis/redis.service';
import { ClerkWebhookController } from './clerk-webhook.controller';
import type { UsersService } from './users.service';

const SECRET = `whsec_${Buffer.from('test-secret-for-clerk-webhooks-123').toString('base64')}`;

const userCreated = {
  type: 'user.created',
  data: {
    id: 'user_123',
    first_name: 'Riya',
    last_name: 'Sen',
    primary_email_address_id: 'em_1',
    primary_phone_number_id: 'ph_1',
    email_addresses: [{ id: 'em_1', email_address: 'Riya@Example.com' }],
    phone_numbers: [{ id: 'ph_1', phone_number: '+919876543210' }],
    public_metadata: {},
  },
};

function signed(payload: object, msgId = 'msg_1') {
  const body = JSON.stringify(payload);
  const ts = new Date();
  const signature = new Webhook(SECRET).sign(msgId, ts, body);
  return {
    req: { rawBody: Buffer.from(body) } as RawBodyRequest<Request>,
    headers: {
      'svix-id': msgId,
      'svix-timestamp': Math.floor(ts.getTime() / 1000).toString(),
      'svix-signature': signature,
    } as Record<string, string | undefined>,
  };
}

describe('ClerkWebhookController', () => {
  let users: { upsertFromClerk: jest.Mock; softDeleteByClerkId: jest.Mock };
  let store: Set<string>;
  let controller: ClerkWebhookController;

  beforeEach(() => {
    users = {
      upsertFromClerk: jest.fn().mockResolvedValue(null),
      softDeleteByClerkId: jest.fn(),
    };
    store = new Set();
    const redis = {
      key: (...parts: string[]) => parts.join(':'),
      client: {
        // eslint-disable-next-line @typescript-eslint/require-await
        exists: jest.fn(async (k: string) => (store.has(k) ? 1 : 0)),
        // eslint-disable-next-line @typescript-eslint/require-await
        set: jest.fn(async (k: string) => {
          store.add(k);
          return 'OK';
        }),
      },
    } as unknown as RedisService;
    const config = {
      get: (k: string) => (k === 'CLERK_WEBHOOK_SECRET' ? SECRET : undefined),
    } as unknown as AppConfigService;

    controller = new ClerkWebhookController(
      config,
      users as unknown as UsersService,
      redis,
    );
  });

  it('processes a correctly signed user.created event', async () => {
    const { req, headers } = signed(userCreated);
    await expect(controller.handle(req, headers)).resolves.toEqual({
      received: true,
    });
    expect(users.upsertFromClerk).toHaveBeenCalledWith({
      clerkId: 'user_123',
      email: 'riya@example.com',
      phone: '+919876543210',
      name: 'Riya Sen',
      role: 'CUSTOMER',
    });
  });

  it('rejects a bad signature', async () => {
    const { req, headers } = signed(userCreated);
    headers['svix-signature'] = 'v1,dGFtcGVyZWQ=';
    await expect(controller.handle(req, headers)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    expect(users.upsertFromClerk).not.toHaveBeenCalled();
  });

  it('rejects a tampered body', async () => {
    const { req, headers } = signed(userCreated);
    req.rawBody = Buffer.from(
      JSON.stringify({
        ...userCreated,
        data: { ...userCreated.data, id: 'user_evil' },
      }),
    );
    await expect(controller.handle(req, headers)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('rejects missing signature headers', async () => {
    const { req } = signed(userCreated);
    await expect(controller.handle(req, {})).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('treats a duplicate event as harmless', async () => {
    const first = signed(userCreated, 'msg_dup');
    const second = signed(userCreated, 'msg_dup');

    await expect(controller.handle(first.req, first.headers)).resolves.toEqual({
      received: true,
    });
    await expect(
      controller.handle(second.req, second.headers),
    ).resolves.toEqual({ received: true, duplicate: true });
    expect(users.upsertFromClerk).toHaveBeenCalledTimes(1);
  });

  it('does not mark an event done when processing fails, so Clerk can retry', async () => {
    users.upsertFromClerk.mockRejectedValueOnce(new Error('db down'));
    const { req, headers } = signed(userCreated, 'msg_retry');

    await expect(controller.handle(req, headers)).rejects.toThrow('db down');
    await expect(controller.handle(req, headers)).resolves.toEqual({
      received: true,
    });
    expect(users.upsertFromClerk).toHaveBeenCalledTimes(2);
  });

  it('soft-deletes on user.deleted', async () => {
    const { req, headers } = signed(
      { type: 'user.deleted', data: { id: 'user_123', deleted: true } },
      'msg_del',
    );
    await controller.handle(req, headers);
    expect(users.softDeleteByClerkId).toHaveBeenCalledWith('user_123');
  });
});
