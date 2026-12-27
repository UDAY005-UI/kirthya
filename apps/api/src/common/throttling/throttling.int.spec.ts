import {
  Controller,
  Get,
  HttpCode,
  INestApplication,
  Post,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  SkipThrottle,
  Throttle,
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import type { PrismaClient } from '@repo/db';
import { MAX_PENDING_ORDERS_PER_USER } from '@repo/shared';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { AddressesService } from '../../modules/addresses/addresses.service';
import type { QuoteService } from '../../modules/cart/quote.service';
import type { InventoryService } from '../../modules/orders/inventory.service';
import { CheckoutService } from '../../modules/orders/checkout.service';
import type { OrdersService } from '../../modules/orders/orders.service';
import { FakePaymentGateway } from '../../modules/payments/fake-payment.gateway';
import { RateLimitedError, ValidationError } from '../errors/domain-errors';
import { createThrottlers } from './throttler.config';

@Controller('t')
class TestController {
  @Get('read')
  read() {
    return { ok: true };
  }

  @Post('write')
  @HttpCode(200)
  write() {
    return { ok: true };
  }

  @Post('checkout')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  checkout() {
    return { ok: true };
  }
}

@SkipThrottle()
@Controller('webhooks')
class TestWebhookController {
  @Post('provider')
  @HttpCode(200)
  hook() {
    return { ok: true };
  }
}

describe('rate limits (HTTP)', () => {
  let app: INestApplication<App>;

  async function statuses(
    method: 'get' | 'post',
    path: string,
    times: number,
  ): Promise<number[]> {
    const codes: number[] = [];
    for (let i = 0; i < times; i++)
      codes.push((await request(app.getHttpServer())[method](path)).status);
    return codes;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: createThrottlers({
            default: { ttl: 60_000, limit: 5 },
            writes: { ttl: 60_000, limit: 4 },
          }),
        }),
      ],
      controllers: [TestController, TestWebhookController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('limits reads to the default limit', async () => {
    expect(await statuses('get', '/t/read', 7)).toEqual([
      200, 200, 200, 200, 200, 429, 429,
    ]);
  });

  it('limits any write route by the stricter write limit, even without a route limit', async () => {
    expect(await statuses('post', '/t/write', 6)).toEqual([
      200, 200, 200, 200, 429, 429,
    ]);
  });

  it("applies a route's own limit when it is stricter (like /checkout)", async () => {
    expect(await statuses('post', '/t/checkout', 5)).toEqual([
      200, 200, 200, 429, 429,
    ]);
  });

  it('never limits webhooks, however many arrive', async () => {
    const codes = await statuses('post', '/webhooks/provider', 20);
    expect(codes.every((c) => c === 200)).toBe(true);
  });
});

describe('pending order cap', () => {
  function setup(pending: number) {
    const gateway = new FakePaymentGateway();
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(pending),
      },
      cartItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const addresses = {
      getSnapshotForCheckout: jest
        .fn()
        .mockResolvedValue({ addressId: 'a', pincode: '700016' }),
    };
    const quotes = {
      quote: jest.fn().mockResolvedValue({ lines: [], issues: [], total: 0 }),
    };
    const service = new CheckoutService(
      prisma as unknown as PrismaClient,
      quotes as unknown as QuoteService,
      addresses as unknown as AddressesService,
      {} as unknown as OrdersService,
      {} as unknown as InventoryService,
      gateway,
    );
    return { service, addresses, gateway, prisma };
  }

  it('refuses a user who already has too many unpaid orders, before doing any work', async () => {
    const { service, addresses, gateway } = setup(MAX_PENDING_ORDERS_PER_USER);

    await expect(
      service.checkout('user_1', { addressId: 'a' }, 'key-12345678'),
    ).rejects.toBeInstanceOf(RateLimitedError);

    expect(addresses.getSnapshotForCheckout).not.toHaveBeenCalled();
    expect(gateway.orders.size).toBe(0);
  });

  it('lets a user below the cap continue', async () => {
    const { service, addresses } = setup(MAX_PENDING_ORDERS_PER_USER - 1);

    await expect(
      service.checkout('user_1', { addressId: 'a' }, 'key-12345678'),
    ).rejects.toBeInstanceOf(ValidationError); // empty cart

    expect(addresses.getSnapshotForCheckout).toHaveBeenCalled();
  });
});
