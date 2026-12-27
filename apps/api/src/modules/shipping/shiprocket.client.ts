import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import { ExternalServiceError } from '../../common/errors/domain-errors';
import { RedisService } from '../../common/redis/redis.service';
import type {
  AssignedAwb,
  CreatedShipment,
  ShipmentGateway,
  ShipmentOrderInput,
  TrackingScan,
  TrackingSnapshot,
} from './shipment-gateway';
import { parseShiprocketDate } from './shipment-status';
import {
  estimateDeliveryDate,
  notServiceable,
  type ServiceabilityResult,
  type ShippingProvider,
} from './shipping-provider';

const TOKEN_TTL_SECONDS = 9 * 24 * 3600;
const REQUEST_TIMEOUT_MS = 10_000;
const NOT_SERVICEABLE_STATUSES = new Set([400, 404, 422]);

interface RawResponse {
  status: number;
  body: unknown;
}

interface RawCourier {
  estimated_delivery_days?: string | number;
}

interface RawServiceability {
  data?: { available_courier_companies?: RawCourier[] };
}

interface RawActivity {
  date?: string;
  status?: string;
  activity?: string;
  location?: string;
  'sr-status-label'?: string;
}

interface RawTracking {
  tracking_data?: {
    shipment_track?: { current_status?: string }[];
    shipment_track_activities?: RawActivity[];
    track_url?: string;
    etd?: string;
  };
}

interface RawPickupLocation {
  pickup_location?: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  address_2?: string;
  city?: string;
  state?: string;
  pin_code?: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

function formatOrderDate(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())} ${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}`;
}

function splitName(full: string): [string, string] {
  const parts = full.trim().split(/\s+/);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
}

function extractMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const b = body as { message?: unknown; errors?: unknown };
  if (typeof b.message === 'string' && b.message) return b.message;
  return b.errors ? JSON.stringify(b.errors).slice(0, 300) : '';
}

@Injectable()
export class ShiprocketClient implements ShippingProvider, ShipmentGateway {
  private readonly logger = new Logger(ShiprocketClient.name);
  private loginInFlight: Promise<string> | null = null;

  constructor(
    private readonly config: AppConfigService,
    private readonly redis: RedisService,
  ) {}

  async checkServiceability(
    pincode: string,
    weightGrams: number,
  ): Promise<ServiceabilityResult> {
    const params = new URLSearchParams({
      pickup_postcode: this.config.getOrThrow('SHIPROCKET_PICKUP_PINCODE'),
      delivery_postcode: pincode,
      weight: (weightGrams / 1000).toFixed(2),
      cod: '0',
    });

    const res = await this.request(
      'GET',
      `/courier/serviceability/?${params.toString()}`,
    );

    if (NOT_SERVICEABLE_STATUSES.has(res.status))
      return notServiceable(pincode);
    if (res.status !== 200)
      throw new ExternalServiceError(
        'Shiprocket',
        `serviceability returned HTTP ${res.status}`,
      );

    const couriers =
      (res.body as RawServiceability | null)?.data
        ?.available_courier_companies ?? [];
    if (couriers.length === 0) return notServiceable(pincode);

    const days = couriers
      .map((c) => Number(c.estimated_delivery_days))
      .filter((n) => Number.isFinite(n) && n > 0);
    const fastest = days.length ? Math.min(...days) : null;

    return {
      pincode,
      serviceable: true,
      estimatedDays: fastest,
      estimatedDeliveryDate:
        fastest === null ? null : estimateDeliveryDate(fastest),
    };
  }

  async createOrder(input: ShipmentOrderInput): Promise<CreatedShipment> {
    const [first, last] = splitName(input.customer.name);
    const res = await this.call<{ order_id?: number; shipment_id?: number }>(
      'POST',
      '/orders/create/adhoc',
      {
        order_id: input.channelOrderId,
        order_date: formatOrderDate(input.orderDate),
        pickup_location: input.pickupLocation,
        billing_customer_name: first,
        billing_last_name: last,
        billing_address: input.customer.address,
        billing_address_2: input.customer.address2 ?? '',
        billing_city: input.customer.city,
        billing_pincode: input.customer.pincode,
        billing_state: input.customer.state,
        billing_country: 'India',
        billing_email: input.customer.email,
        billing_phone: input.customer.phone,
        shipping_is_billing: true,
        order_items: this.orderItems(input),
        payment_method: 'Prepaid',
        shipping_charges: input.shippingChargesInr,
        giftwrap_charges: 0,
        transaction_charges: 0,
        total_discount: 0,
        sub_total: input.subTotalInr,
        length: input.parcel.lengthCm,
        breadth: input.parcel.breadthCm,
        height: input.parcel.heightCm,
        weight: input.parcel.weightKg,
      },
    );
    return this.toCreated(res);
  }

  async createReturnOrder(input: ShipmentOrderInput): Promise<CreatedShipment> {
    const warehouse = await this.getPickupLocation(input.pickupLocation);
    const [pFirst, pLast] = splitName(input.customer.name);
    const [wFirst, wLast] = splitName(warehouse.name ?? input.pickupLocation);

    const res = await this.call<{ order_id?: number; shipment_id?: number }>(
      'POST',
      '/orders/create/return',
      {
        order_id: input.channelOrderId,
        order_date: formatOrderDate(input.orderDate),
        pickup_customer_name: pFirst,
        pickup_last_name: pLast,
        pickup_address: input.customer.address,
        pickup_address_2: input.customer.address2 ?? '',
        pickup_city: input.customer.city,
        pickup_state: input.customer.state,
        pickup_country: 'India',
        pickup_pincode: input.customer.pincode,
        pickup_email: input.customer.email,
        pickup_phone: input.customer.phone,
        shipping_customer_name: wFirst,
        shipping_last_name: wLast,
        shipping_address: warehouse.address ?? '',
        shipping_address_2: warehouse.address_2 ?? '',
        shipping_city: warehouse.city ?? '',
        shipping_state: warehouse.state ?? '',
        shipping_country: 'India',
        shipping_pincode: warehouse.pin_code ?? '',
        shipping_email: warehouse.email ?? '',
        shipping_phone: warehouse.phone ?? '',
        order_items: this.orderItems(input),
        payment_method: 'Prepaid',
        total_discount: '0',
        sub_total: input.subTotalInr,
        length: input.parcel.lengthCm,
        breadth: input.parcel.breadthCm,
        height: input.parcel.heightCm,
        weight: input.parcel.weightKg,
      },
    );
    return this.toCreated(res);
  }

  async assignAwb(
    srShipmentId: string,
    opts: { isReturn?: boolean } = {},
  ): Promise<AssignedAwb> {
    const res = await this.call<{
      message?: string;
      response?: { data?: { awb_code?: string; courier_name?: string } };
    }>('POST', '/courier/assign/awb', {
      shipment_id: Number(srShipmentId),
      ...(opts.isReturn ? { is_return: 1 } : {}),
    });

    const data = res.response?.data;
    if (!data?.awb_code)
      throw new ExternalServiceError(
        'Shiprocket',
        res.message ?? 'AWB was not assigned',
      );
    return {
      awb: data.awb_code,
      courier: data.courier_name ?? null,
      trackingUrl: `https://shiprocket.co/tracking/${data.awb_code}`,
    };
  }

  async schedulePickup(srShipmentId: string): Promise<void> {
    try {
      const res = await this.call<{ pickup_status?: number }>(
        'POST',
        '/courier/generate/pickup',
        {
          shipment_id: [Number(srShipmentId)],
        },
      );
      if (res.pickup_status === 0)
        throw new ExternalServiceError(
          'Shiprocket',
          'pickup was not scheduled',
        );
    } catch (err) {
      // Scheduling twice is not an error for us
      if (
        err instanceof ExternalServiceError &&
        // eslint-disable-next-line @typescript-eslint/no-base-to-string
        /already/i.test(String(err.cause ?? ''))
      )
        return;
      throw err;
    }
  }

  async generateLabel(srShipmentId: string): Promise<{ labelUrl: string }> {
    const res = await this.call<{ label_url?: string }>(
      'POST',
      '/courier/generate/label',
      {
        shipment_id: [Number(srShipmentId)],
      },
    );
    if (!res.label_url)
      throw new ExternalServiceError('Shiprocket', 'label was not generated');
    return { labelUrl: res.label_url };
  }

  async generateManifest(
    srShipmentId: string,
  ): Promise<{ manifestUrl: string }> {
    const res = await this.call<{ manifest_url?: string }>(
      'POST',
      '/manifests/generate',
      {
        shipment_id: [Number(srShipmentId)],
      },
    );
    if (!res.manifest_url)
      throw new ExternalServiceError(
        'Shiprocket',
        'manifest was not generated',
      );
    return { manifestUrl: res.manifest_url };
  }

  async track(awb: string): Promise<TrackingSnapshot> {
    const res = await this.call<RawTracking>(
      'GET',
      `/courier/track/awb/${encodeURIComponent(awb)}`,
    );
    const data = res.tracking_data;
    const activities = data?.shipment_track_activities ?? [];

    const scans: TrackingScan[] = [];
    for (const a of activities) {
      const occurredAt = parseShiprocketDate(a.date);
      const label = a['sr-status-label'] || a.status || '';
      if (occurredAt && label) {
        scans.push({
          label,
          activity: a.activity ?? null,
          location: a.location ?? null,
          occurredAt,
        });
      }
    }

    return {
      currentStatus:
        data?.shipment_track?.[0]?.current_status ??
        activities[0]?.['sr-status-label'] ??
        '',
      trackUrl: data?.track_url ?? null,
      etd: parseShiprocketDate(data?.etd),
      scans,
    };
  }

  async cancelOrder(srOrderId: string): Promise<void> {
    await this.call('POST', '/orders/cancel', { ids: [Number(srOrderId)] });
  }

  async getWalletBalance(): Promise<number> {
    const res = await this.call<{
      data?: { balance_amount?: number | string };
    }>('GET', '/account/details/wallet-balance');
    const balance = Number(res.data?.balance_amount);
    if (!Number.isFinite(balance))
      throw new ExternalServiceError(
        'Shiprocket',
        'wallet balance missing in response',
      );
    return balance;
  }

  private async getPickupLocation(
    nickname: string,
  ): Promise<RawPickupLocation> {
    const res = await this.call<{
      data?: { shipping_address?: RawPickupLocation[] };
    }>('GET', '/settings/company/pickup');
    const found = res.data?.shipping_address?.find(
      (l) => l.pickup_location === nickname,
    );
    if (!found)
      throw new ExternalServiceError(
        'Shiprocket',
        `pickup location "${nickname}" not found`,
      );
    return found;
  }

  private orderItems(input: ShipmentOrderInput) {
    return input.items.map((i) => ({
      name: i.name,
      sku: i.sku,
      units: i.units,
      selling_price: i.sellingPriceInr,
      discount: '',
      tax: '',
      hsn: i.hsn ?? '',
    }));
  }

  private toCreated(res: {
    order_id?: number;
    shipment_id?: number;
  }): CreatedShipment {
    if (!res.order_id || !res.shipment_id)
      throw new ExternalServiceError(
        'Shiprocket',
        'order was created without ids',
      );
    return {
      srOrderId: String(res.order_id),
      srShipmentId: String(res.shipment_id),
    };
  }

  // ───────────── HTTP + auth ─────────────

  /** 2xx returns the body. 4xx keeps Shiprocket's own message in `cause`, so it reaches Shipment.lastError. */
  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await this.request(method, path, body);
    if (res.status >= 200 && res.status < 300) return (res.body ?? {}) as T;
    throw new ExternalServiceError(
      'Shiprocket',
      `HTTP ${res.status}: ${extractMessage(res.body)}`,
    );
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<RawResponse> {
    let token = await this.getToken();

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.send(method, path, token, body);
      if (res.status !== 401) return res;

      if (attempt === 0) {
        this.logger.warn('Shiprocket token rejected, logging in again');
        token = await this.getToken(true);
      }
    }
    throw new ExternalServiceError(
      'Shiprocket',
      'authentication rejected after re-login',
    );
  }

  private async send(
    method: string,
    path: string,
    token: string,
    body?: unknown,
  ): Promise<RawResponse> {
    let res: Response;
    try {
      res = await fetch(`${this.config.get('SHIPROCKET_BASE_URL')}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new ExternalServiceError('Shiprocket', err);
    }

    if (res.status >= 500)
      throw new ExternalServiceError('Shiprocket', `HTTP ${res.status}`);
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  private async getToken(forceRefresh = false): Promise<string> {
    const key = this.redis.key('shiprocket', 'token');

    if (!forceRefresh) {
      try {
        const cached = await this.redis.client.get(key);
        if (cached) return cached;
      } catch (err) {
        this.logger.warn(`Token cache read failed: ${(err as Error).message}`);
      }
    }

    if (!this.loginInFlight) {
      this.loginInFlight = this.login(key).finally(() => {
        this.loginInFlight = null;
      });
    }
    return this.loginInFlight;
  }

  private async login(cacheKey: string): Promise<string> {
    let res: Response;
    try {
      res = await fetch(
        `${this.config.get('SHIPROCKET_BASE_URL')}/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: this.config.getOrThrow('SHIPROCKET_EMAIL'),
            password: this.config.getOrThrow('SHIPROCKET_PASSWORD'),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch (err) {
      throw new ExternalServiceError('Shiprocket', err);
    }

    const body = (await res.json().catch(() => null)) as {
      token?: string;
    } | null;
    if (!res.ok || !body?.token)
      throw new ExternalServiceError(
        'Shiprocket',
        `login failed with HTTP ${res.status}`,
      );

    try {
      await this.redis.client.set(
        cacheKey,
        body.token,
        'EX',
        TOKEN_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.warn(`Token cache write failed: ${(err as Error).message}`);
    }
    return body.token;
  }
}
