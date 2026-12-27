import type { Address, PrismaClient } from '@repo/db';
import type { AddressInput } from '@repo/shared';
import {
  NotFoundError,
  NotServiceableError,
  ValidationError,
} from '../../common/errors/domain-errors';
import type { ServiceabilityService } from '../shipping/serviceability.service';
import {
  AddressesService,
  MAX_ADDRESSES_PER_USER,
  toAddressSnapshot,
} from './addresses.service';

const NOW = new Date('2026-12-01T00:00:00.000Z');

function address(over: Partial<Address> = {}): Address {
  return {
    id: 'addr_1',
    userId: 'user_1',
    receiverName: 'Riya Sen',
    receiverPhone: '9876543210',
    house: '12B',
    street: 'Park Street',
    area: 'Park Street',
    landmark: 'Near the post office',
    city: 'Kolkata',
    state: 'West Bengal',
    pincode: '700016',
    formatted: null,
    lat: 22.55,
    lng: 88.35,
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
}

const input = (over: Partial<AddressInput> = {}): AddressInput => ({
  receiverName: 'Riya Sen',
  receiverPhone: '9876543210',
  house: '12B',
  city: 'Kolkata',
  state: 'West Bengal',
  pincode: '700016',
  isDefault: false,
  ...over,
});

function setup() {
  const db = {
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve(address(data as Partial<Address>)),
    ),
    update: jest.fn(
      ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) =>
        Promise.resolve(
          address({ id: where.id, ...(data as Partial<Address>) }),
        ),
    ),
    updateMany: jest.fn(),
    delete: jest.fn(),
  };
  const prisma = {
    address: db,
    $transaction: jest.fn((fn: (tx: { address: typeof db }) => unknown) =>
      Promise.resolve(fn({ address: db })),
    ),
  };
  const serviceability = {
    check: jest
      .fn()
      .mockResolvedValue({ pincode: '700016', serviceable: true }),
    assertServiceable: jest.fn().mockResolvedValue({ serviceable: true }),
  };
  const service = new AddressesService(
    prisma as unknown as PrismaClient,
    serviceability as unknown as ServiceabilityService,
  );
  return { service, db, serviceability };
}

describe('AddressesService validation', () => {
  it('rejects a non-serviceable pincode and saves nothing', async () => {
    const { service, db, serviceability } = setup();
    serviceability.check.mockResolvedValue({
      pincode: '700000',
      serviceable: false,
    });

    await expect(
      service.create('user_1', input({ pincode: '700000' })),
    ).rejects.toBeInstanceOf(NotServiceableError);
    expect(db.create).not.toHaveBeenCalled();
  });

  it('passes an invalid pincode error through', async () => {
    const { service, db, serviceability } = setup();
    serviceability.check.mockRejectedValue(
      new ValidationError('Enter a valid 6-digit pincode'),
    );

    await expect(
      service.create('user_1', input({ pincode: '012345' })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(db.create).not.toHaveBeenCalled();
  });

  it('still saves when the shipping provider is down', async () => {
    const { service, db, serviceability } = setup();
    serviceability.check.mockRejectedValue(new Error('shiprocket down'));

    await expect(service.create('user_1', input())).resolves.toBeDefined();
    expect(db.create).toHaveBeenCalled();
  });

  it('only re-checks the pincode on update when it changed', async () => {
    const { service, db, serviceability } = setup();
    db.findFirst.mockResolvedValue(address({ pincode: '700016' }));

    await service.update('user_1', 'addr_1', { landmark: 'New landmark' });
    await service.update('user_1', 'addr_1', { pincode: '700016' });
    expect(serviceability.check).not.toHaveBeenCalled();

    await service.update('user_1', 'addr_1', { pincode: '560001' });
    expect(serviceability.check).toHaveBeenCalledWith('560001');
  });

  it('rejects the 11th address', async () => {
    const { service, db } = setup();
    db.count.mockResolvedValue(MAX_ADDRESSES_PER_USER);
    await expect(service.create('user_1', input())).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(db.create).not.toHaveBeenCalled();
  });
});

describe('AddressesService default address', () => {
  it('makes the first address the default without clearing anything else', async () => {
    const { service, db } = setup();
    db.count.mockResolvedValue(0);

    await service.create('user_1', input({ isDefault: false }));

    expect(db.create.mock.calls[0][0].data.isDefault).toBe(true);
  });

  it('clears the previous default when a new default is created', async () => {
    const { service, db } = setup();
    db.count.mockResolvedValue(2);

    await service.create('user_1', input({ isDefault: true }));

    expect(db.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user_1', isDefault: true },
      data: { isDefault: false },
    });
    expect(db.create.mock.calls[0][0].data.isDefault).toBe(true);
  });

  it('leaves the default alone when adding a non-default address', async () => {
    const { service, db } = setup();
    db.count.mockResolvedValue(2);

    await service.create('user_1', input({ isDefault: false }));

    expect(db.updateMany).not.toHaveBeenCalled();
    expect(db.create.mock.calls[0][0].data.isDefault).toBe(false);
  });

  it('moves the default with setDefault', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValue(address({ id: 'addr_2', isDefault: false }));

    const result = await service.setDefault('user_1', 'addr_2');

    expect(db.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user_1', isDefault: true },
      data: { isDefault: false },
    });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: 'addr_2' },
      data: { isDefault: true },
    });
    expect(result.isDefault).toBe(true);
  });

  it('does nothing when setDefault targets the current default', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValue(address({ isDefault: true }));

    await service.setDefault('user_1', 'addr_1');

    expect(db.updateMany).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it('cannot unset the default directly through update', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValue(address({ isDefault: true }));

    await service.update('user_1', 'addr_1', {
      isDefault: false,
      landmark: 'x',
    });

    expect(db.update.mock.calls[0][0].data).toEqual({ landmark: 'x' });
    expect(db.updateMany).not.toHaveBeenCalled();
  });

  it('promotes the most recent remaining address when the default is deleted', async () => {
    const { service, db } = setup();
    db.findFirst
      .mockResolvedValueOnce(address({ id: 'addr_1', isDefault: true }))
      .mockResolvedValueOnce(address({ id: 'addr_2' }));

    await service.remove('user_1', 'addr_1');

    expect(db.delete).toHaveBeenCalledWith({ where: { id: 'addr_1' } });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: 'addr_2' },
      data: { isDefault: true },
    });
  });

  it('does not promote anything when a non-default address is deleted', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValue(address({ isDefault: false }));

    await service.remove('user_1', 'addr_1');

    expect(db.delete).toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe('AddressesService ownership and snapshots', () => {
  it('returns NotFound for an address that belongs to someone else', async () => {
    const { service, db } = setup();
    db.findFirst.mockResolvedValue(null);

    await expect(
      service.get('user_1', 'addr_of_user_2'),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(db.findFirst).toHaveBeenCalledWith({
      where: { id: 'addr_of_user_2', userId: 'user_1' },
    });
    await expect(
      service.update('user_1', 'addr_of_user_2', { house: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.remove('user_1', 'addr_of_user_2'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('builds a snapshot without user or default fields', () => {
    const snap = toAddressSnapshot(address());
    expect(snap).toMatchObject({
      addressId: 'addr_1',
      pincode: '700016',
      city: 'Kolkata',
      lat: 22.55,
    });
    expect(snap).not.toHaveProperty('userId');
    expect(snap).not.toHaveProperty('isDefault');
  });

  it('checkout snapshot runs the strict serviceability check', async () => {
    const { service, db, serviceability } = setup();
    db.findFirst.mockResolvedValue(address());

    await expect(
      service.getSnapshotForCheckout('user_1', 'addr_1'),
    ).resolves.toMatchObject({ addressId: 'addr_1' });
    expect(serviceability.assertServiceable).toHaveBeenCalledWith('700016');

    serviceability.assertServiceable.mockRejectedValue(
      new NotServiceableError('700016'),
    );
    await expect(
      service.getSnapshotForCheckout('user_1', 'addr_1'),
    ).rejects.toBeInstanceOf(NotServiceableError);
  });
});
