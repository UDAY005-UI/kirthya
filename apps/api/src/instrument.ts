import * as Sentry from '@sentry/nestjs';
import { loadEnvFiles } from './common/config/env.schema';

loadEnvFiles();

const REMOVED_HEADERS = [
  'authorization',
  'cookie',
  'x-api-key',
  'x-razorpay-signature',
  'svix-signature',
];

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE ?? process.env.npm_package_version,
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        if (event.request.headers) {
          for (const name of REMOVED_HEADERS)
            delete event.request.headers[name];
        }
      }
      return event;
    },
  });
}
