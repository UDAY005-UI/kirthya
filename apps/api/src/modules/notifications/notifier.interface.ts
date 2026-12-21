export const EMAIL_PROVIDER = Symbol("EMAIL_PROVIDER");

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ id: string }>;
}

export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EmailSendError";
  }
}

export type NotificationJob =
  | { kind: "order_confirmed"; orderId: string }
  | { kind: "customization_approved"; customizationId: string }
  | { kind: "customization_rejected"; customizationId: string }
  | { kind: "refund_processed"; refundId: string };

export type NotificationKind = NotificationJob["kind"];

export function notificationJobKey(job: NotificationJob): string {
  switch (job.kind) {
    case "order_confirmed":
      return `${job.kind}-${job.orderId}`;
    case "customization_approved":
    case "customization_rejected":
      return `${job.kind}-${job.customizationId}`;
    case "refund_processed":
      return `${job.kind}-${job.refundId}`;
  }
}

export const NOTIFICATION_JOB_OPTIONS = {
  attempts: 10,
  backoff: { type: "exponential" as const, delay: 300_000 },
};