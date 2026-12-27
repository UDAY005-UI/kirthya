/* eslint-disable @typescript-eslint/require-await */
import type { PrismaClient } from '@repo/db';
import type { AppConfigService } from '../../common/config/config.module';
import type { ClerkUserSnapshot } from './clerk-webhook.types';
import { toTenDigitPhone, UsersService } from './users.service';

const snapshot = (
  over: Partial<ClerkUserSnapshot> = {},
): ClerkUserSnapshot => ({
  clerkId: 'user_1',
  email: 'riya@example.com',
  phone: null,
  name: 'Clerk Name',
  role: 'CUSTOMER',
  ...over,
});

function setup(existing: Record<string, unknown> | null = null) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(existing),
      upsert: jest.fn(
        async ({
          create,
        }: {
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => create,
      ),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'u1',
        ...data,
      })),
    },
  };
  const config = { get: () => undefined } as unknown as AppConfigService;
  return {
    service: new UsersService(prisma as unknown as PrismaClient, config),
    prisma,
  };
}

describe('UsersService.upsertFromClerk', () => {
  it('never overwrites the phone number or a chosen name when Clerk sends an update', async () => {
    const { service, prisma } = setup({
      id: 'u1',
      name: 'Riya Sen',
      phone: '9876543210',
      deletedAt: null,
    });

    await service.upsertFromClerk(
      snapshot({ name: 'Old Clerk Name', phone: null }),
    );

    const update = prisma.user.upsert.mock.calls[0][0].update;
    expect(update).toEqual({ email: 'riya@example.com', role: 'CUSTOMER' });
    expect(update).not.toHaveProperty('phone');
    expect(update).not.toHaveProperty('name');
  });

  it('fills in a missing name from Clerk, but only when there is none', async () => {
    const { service, prisma } = setup({
      id: 'u1',
      name: null,
      phone: null,
      deletedAt: null,
    });

    await service.upsertFromClerk(snapshot());

    expect(prisma.user.upsert.mock.calls[0][0].update).toMatchObject({
      name: 'Clerk Name',
    });
  });

  it('creates a new user with no phone, since sign-up is email only', async () => {
    const { service, prisma } = setup(null);

    await service.upsertFromClerk(snapshot());

    expect(prisma.user.upsert.mock.calls[0][0].create).toMatchObject({
      clerkId: 'user_1',
      email: 'riya@example.com',
      phone: null,
      name: 'Clerk Name',
    });
  });

  it('ignores events for a user who was deleted', async () => {
    const { service, prisma } = setup({ id: 'u1', deletedAt: new Date() });

    await expect(service.upsertFromClerk(snapshot())).resolves.toBeNull();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });
});

describe('UsersService.updateProfile', () => {
  it('stores the phone as 10 digits and changes only what was given', async () => {
    const { service, prisma } = setup();

    await service.updateProfile('u1', { phone: '+919876543210' });
    await service.updateProfile('u1', { name: 'Riya Sen' });

    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      phone: '9876543210',
    });
    expect(prisma.user.update.mock.calls[1][0].data).toEqual({
      name: 'Riya Sen',
    });
  });

  it('turns +91 numbers into 10 digits', () => {
    expect(toTenDigitPhone('+919876543210')).toBe('9876543210');
    expect(toTenDigitPhone('9876543210')).toBe('9876543210');
  });
});
