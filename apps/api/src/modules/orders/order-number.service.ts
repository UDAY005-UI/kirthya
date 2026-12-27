import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@repo/db';

export const ORDER_NUMBER_PREFIX = 'KRT';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SUFFIX_LENGTH = 6;
const MAX_ATTEMPTS = 5;

export function istDateStamp(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  const yy = String(ist.getUTCFullYear()).slice(2);
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function formatOrderNumber(date: Date, suffix: string): string {
  return `${ORDER_NUMBER_PREFIX}-${istDateStamp(date)}-${suffix}`;
}

function randomSuffix(): string {
  let out = '';
  for (let i = 0; i < SUFFIX_LENGTH; i++)
    out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

@Injectable()
export class OrderNumberService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async next(now: Date = new Date()): Promise<string> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const candidate = formatOrderNumber(now, randomSuffix());
      const taken = await this.prisma.order.findUnique({
        where: { orderNumber: candidate },
        select: { id: true },
      });
      if (!taken) return candidate;
    }
    throw new Error('Could not generate a unique order number');
  }
}
