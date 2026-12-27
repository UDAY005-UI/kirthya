import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaClient, type Address } from '@repo/db';
import type { AddressInput, AddressUpdateInput } from '@repo/shared';
import {
  NotFoundError,
  NotServiceableError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { ServiceabilityService } from '../shipping/serviceability.service';

export const MAX_ADDRESSES_PER_USER = 10;

type Db = Pick<PrismaClient, 'address'>;

export interface AddressSnapshot {
  addressId: string;
  receiverName: string;
  receiverPhone: string;
  house: string;
  street: string | null;
  area: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  formatted: string | null;
  lat: number | null;
  lng: number | null;
}

export function toAddressSnapshot(a: Address): AddressSnapshot {
  return {
    addressId: a.id,
    receiverName: a.receiverName,
    receiverPhone: a.receiverPhone,
    house: a.house,
    street: a.street,
    area: a.area,
    landmark: a.landmark,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    formatted: a.formatted,
    lat: a.lat,
    lng: a.lng,
  };
}

@Injectable()
export class AddressesService {
  private readonly logger = new Logger(AddressesService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly serviceability: ServiceabilityService,
  ) {}

  list(userId: string): Promise<Address[]> {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  get(userId: string, id: string): Promise<Address> {
    return this.getOwned(this.prisma, userId, id);
  }

  async getDefault(userId: string): Promise<Address | null> {
    return this.prisma.address.findFirst({
      where: { userId, isDefault: true },
    });
  }

  async create(userId: string, input: AddressInput): Promise<Address> {
    await this.checkPincode(input.pincode);

    return this.prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES_PER_USER) {
        throw new ValidationError(
          `You can save at most ${MAX_ADDRESSES_PER_USER} addresses`,
        );
      }

      const makeDefault = input.isDefault || count === 0;
      if (makeDefault) await this.clearDefault(tx, userId);

      return tx.address.create({
        data: { ...input, userId, isDefault: makeDefault },
      });
    });
  }

  async update(
    userId: string,
    id: string,
    input: AddressUpdateInput,
  ): Promise<Address> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.getOwned(tx, userId, id);

      if (input.pincode !== undefined && input.pincode !== existing.pincode) {
        await this.checkPincode(input.pincode);
      }

      const { isDefault, ...rest } = input;
      const promote = isDefault === true && !existing.isDefault;
      if (promote) await this.clearDefault(tx, userId);

      return tx.address.update({
        where: { id },
        data: { ...rest, ...(promote ? { isDefault: true } : {}) },
      });
    });
  }

  async setDefault(userId: string, id: string): Promise<Address> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.getOwned(tx, userId, id);
      if (existing.isDefault) return existing;

      await this.clearDefault(tx, userId);
      return tx.address.update({ where: { id }, data: { isDefault: true } });
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await this.getOwned(tx, userId, id);
      await tx.address.delete({ where: { id } });

      if (existing.isDefault) {
        const next = await tx.address.findFirst({
          where: { userId },
          orderBy: { updatedAt: 'desc' },
        });
        if (next)
          await tx.address.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
      }
    });
  }

  async getSnapshotForCheckout(
    userId: string,
    addressId: string,
  ): Promise<AddressSnapshot> {
    const address = await this.getOwned(this.prisma, userId, addressId);
    await this.serviceability.assertServiceable(address.pincode);
    return toAddressSnapshot(address);
  }

  private async getOwned(db: Db, userId: string, id: string): Promise<Address> {
    const address = await db.address.findFirst({ where: { id, userId } });
    if (!address) throw new NotFoundError('Address', id);
    return address;
  }

  private async clearDefault(db: Db, userId: string): Promise<void> {
    await db.address.updateMany({
      where: { userId, isDefault: true },
      data: { isDefault: false },
    });
  }

  private async checkPincode(pincode: string): Promise<void> {
    let serviceable: boolean;
    try {
      serviceable = (await this.serviceability.check(pincode)).serviceable;
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      this.logger.warn(
        `Serviceability check unavailable for ${pincode}; saving anyway`,
      );
      return;
    }
    if (!serviceable) throw new NotServiceableError(pincode);
  }
}
