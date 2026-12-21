import type { ErrorEvent } from "@sentry/nextjs";

const REMOVED_HEADERS = ["authorization", "cookie", "x-api-key", "x-razorpay-signature", "svix-signature"];

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers) {
      for (const name of REMOVED_HEADERS) delete event.request.headers[name];
    }
  }
  return event;
}