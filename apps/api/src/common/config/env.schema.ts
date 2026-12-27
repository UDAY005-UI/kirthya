import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const optionalKey = z.string().trim().min(1).optional();

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'staging', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),

    SITE_URL: z
      .string()
      .url()
      .default('http://localhost:3000')
      .transform((s) => s.replace(/\/+$/, '')),
    STORE_NAME: z.string().trim().min(1).default('Kirthya'),

    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    REDIS_KEY_PREFIX: z.string().min(1).default('ecom'),

    CLERK_SECRET_KEY: optionalKey,
    CLERK_WEBHOOK_SECRET: optionalKey,

    PAYMENT_PROVIDER: z.enum(['razorpay', 'fake']).default('fake'),
    RAZORPAY_KEY_ID: optionalKey,
    RAZORPAY_KEY_SECRET: optionalKey,
    RAZORPAY_WEBHOOK_SECRET: optionalKey,
    RAZORPAY_WEBHOOK_SECRET_PREVIOUS: optionalKey,

    SHIPPING_PROVIDER: z.enum(['shiprocket', 'fake']).default('fake'),
    SHIPROCKET_BASE_URL: z
      .string()
      .url()
      .default('https://apiv2.shiprocket.in/v1/external'),
    SHIPROCKET_EMAIL: z.string().email().optional(),
    SHIPROCKET_PASSWORD: optionalKey,
    SHIPROCKET_WEBHOOK_TOKEN: optionalKey,
    SHIPROCKET_PICKUP_LOCATION: optionalKey,
    SHIPROCKET_PICKUP_PINCODE: z
      .string()
      .regex(/^[1-9][0-9]{5}$/, 'Must be a 6-digit pincode')
      .optional(),
    AUTO_SHIP_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),

    EMAIL_PROVIDER: z.enum(['resend', 'fake']).default('fake'),
    RESEND_API_KEY: optionalKey,
    EMAIL_FROM: optionalKey,

    CLOUDINARY_CLOUD_NAME: optionalKey,
    CLOUDINARY_API_KEY: optionalKey,
    CLOUDINARY_API_SECRET: optionalKey,

    SENTRY_DSN: z.string().url().optional(),
    SENTRY_RELEASE: optionalKey,

    ALERT_SLACK_WEBHOOK: z.string().url().optional(),
    ALERT_EMAIL_TO: z.string().email().optional(),
    WALLET_ALERT_INR: z.coerce.number().nonnegative().default(500),

    SELLER_NAME: optionalKey,
    SELLER_ADDRESS: optionalKey,
    SELLER_STATE: optionalKey,
    SELLER_GSTIN: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
        'Must be a valid 15-character GSTIN',
      )
      .optional(),
  })
  .superRefine((env, ctx) => {
    const deployed =
      env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
    const live = env.NODE_ENV === 'production';

    if (deployed) {
      const required = [
        'CLERK_SECRET_KEY',
        'CLERK_WEBHOOK_SECRET',
        'RAZORPAY_KEY_ID',
        'RAZORPAY_KEY_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
        'SHIPROCKET_EMAIL',
        'SHIPROCKET_PASSWORD',
        'SHIPROCKET_WEBHOOK_TOKEN',
        'SHIPROCKET_PICKUP_LOCATION',
        'SHIPROCKET_PICKUP_PINCODE',
        'RESEND_API_KEY',
        'EMAIL_FROM',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SELLER_NAME',
        'SELLER_ADDRESS',
        'SELLER_STATE',
      ] as const;
      for (const key of required) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `Required in ${env.NODE_ENV}`,
          });
      }
      if (env.SHIPPING_PROVIDER !== 'shiprocket') {
        ctx.addIssue({
          code: 'custom',
          path: ['SHIPPING_PROVIDER'],
          message: `Must be "shiprocket" in ${env.NODE_ENV}`,
        });
      }
      if (env.PAYMENT_PROVIDER !== 'razorpay') {
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_PROVIDER'],
          message: `Must be "razorpay" in ${env.NODE_ENV}`,
        });
      }
      if (env.EMAIL_PROVIDER !== 'resend') {
        ctx.addIssue({
          code: 'custom',
          path: ['EMAIL_PROVIDER'],
          message: `Must be "resend" in ${env.NODE_ENV}`,
        });
      }
    }

    if (live && !env.ALERT_SLACK_WEBHOOK && !env.ALERT_EMAIL_TO) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALERT_EMAIL_TO'],
        message:
          'Set ALERT_SLACK_WEBHOOK or ALERT_EMAIL_TO so alerts reach someone',
      });
    }

    if (env.SHIPPING_PROVIDER === 'shiprocket') {
      for (const key of [
        'SHIPROCKET_EMAIL',
        'SHIPROCKET_PASSWORD',
        'SHIPROCKET_PICKUP_PINCODE',
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required when SHIPPING_PROVIDER=shiprocket',
          });
      }
    }

    if (env.PAYMENT_PROVIDER === 'razorpay') {
      for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required when PAYMENT_PROVIDER=razorpay',
          });
      }
    }

    if (env.EMAIL_PROVIDER === 'resend') {
      for (const key of ['RESEND_API_KEY', 'EMAIL_FROM'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required when EMAIL_PROVIDER=resend',
          });
      }
    }

    if (env.RAZORPAY_KEY_ID) {
      const expected = live ? 'rzp_live_' : 'rzp_test_';
      if (!env.RAZORPAY_KEY_ID.startsWith(expected)) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_ID'],
          message: `Must start with ${expected} in ${env.NODE_ENV}`,
        });
      }
    }
    if (env.CLERK_SECRET_KEY) {
      const expected = live ? 'sk_live_' : 'sk_test_';
      if (!env.CLERK_SECRET_KEY.startsWith(expected)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CLERK_SECRET_KEY'],
          message: `Must start with ${expected} in ${env.NODE_ENV}`,
        });
      }
    }
    if (
      env.RAZORPAY_KEY_SECRET &&
      env.RAZORPAY_KEY_SECRET === env.RAZORPAY_WEBHOOK_SECRET
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_WEBHOOK_SECRET'],
        message: 'Must differ from RAZORPAY_KEY_SECRET',
      });
    }
    if (live && env.CORS_ORIGINS.some((o) => o.startsWith('http://'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Production origins must be HTTPS',
      });
    }
    if (live && !env.SITE_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['SITE_URL'],
        message: 'Production SITE_URL must be HTTPS',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnvFiles(): void {
  loadDotenv({
    path: [
      resolve(process.cwd(), '.env'),
      resolve(process.cwd(), '../../.env'),
    ],
  });
}

export function validateEnv(raw: NodeJS.ProcessEnv): Env {
  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== ''),
  );
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return Object.freeze(result.data);
}
