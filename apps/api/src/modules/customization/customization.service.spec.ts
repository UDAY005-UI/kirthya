import type { PrismaClient } from "@repo/db";
import { IllegalTransitionError } from "@repo/shared";
import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/domain-errors";
import type { AuditService } from "../audit/audit.service";
import type { CloudinaryService } from "../media/cloudinary.service";
import type { OutboxService } from "../outbox/outbox.service";
import { CustomizationService, MAX_OPEN_REQUESTS_PER_USER } from "./customization.service";

const UUID = "11111111-2222-3333-4444-555555555555";
const validImage = `customizations/${UUID}`;
const HOUR = 3_600_000;

function row(over: Record<string, unknown> = {}) {
  return {
    id: "cust_1",
    userId: "user_1",
    productId: "prod_1",
    status: "PENDING",
    notes: "Make the border gold",
    images: [validImage],
    adminNotes: null,
    finalPrice: null,
    leadTime: null,
    expiresAt: null,
    decidedAt: null,
    createdAt: new Date("2026-12-10T00:00:00Z"),
    updatedAt: new Date("2026-12-10T00:00:00Z"),
    product: { name: "Test Lehenga", slug: "test-lehenga" },
    user: { id: "user_1", email: "riya@example.com", name: "Riya", phone: null },
    orderItems: [],
    ...over,
  };
}

function setup() {
  const db = {
    customizationRequest: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findUniqueOrThrow: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    product: { findUnique: jest.fn() },
  };
  const prisma = { ...db, $transaction: jest.fn(async (fn: (t: typeof db) => unknown) => fn(db)) };
  const audit = { record: jest.fn() };
  const outbox = { add: jest.fn() };
  const cloudinary = { isValidPublicId: (id: string) => /^customizations\/[0-9a-f-]{36}$/.test(id) };

  const service = new CustomizationService(
    prisma as unknown as PrismaClient,
    audit as unknown as AuditService,
    outbox as unknown as OutboxService,
    cloudinary as unknown as CloudinaryService,
  );
  return { service, db, audit, outbox };
}

const approval = { finalPrice: 1500000, leadTime: 21, validityHours: 48, adminNotes: "Gold zari border" };

describe("CustomizationService.create", () => {
  const request = { productId: "prod_1", notes: "Make the border gold", images: [validImage] };
  const product = { id: "prod_1", isActive: true, isArchived: false, isCustomizable: true };

  it("creates a PENDING request with the given notes and images", async () => {
    const { service, db } = setup();
    db.product.findUnique.mockResolvedValue(product);
    db.customizationRequest.create.mockResolvedValue(row());

    const dto = await service.create("user_1", request);

    expect(db.customizationRequest.create.mock.calls[0][0].data).toEqual({
      userId: "user_1",
      productId: "prod_1",
      notes: "Make the border gold",
      images: [validImage],
    });
    expect(dto).toMatchObject({ status: "PENDING", finalPrice: null, expiresAt: null });
  });

  it("rejects a product that is not customizable, missing or archived", async () => {
    const { service, db } = setup();

    db.product.findUnique.mockResolvedValue({ ...product, isCustomizable: false });
    await expect(service.create("user_1", request)).rejects.toBeInstanceOf(ValidationError);

    db.product.findUnique.mockResolvedValue({ ...product, isArchived: true });
    await expect(service.create("user_1", request)).rejects.toBeInstanceOf(NotFoundError);

    db.product.findUnique.mockResolvedValue(null);
    await expect(service.create("user_1", request)).rejects.toBeInstanceOf(NotFoundError);
    expect(db.customizationRequest.create).not.toHaveBeenCalled();
  });

  it("rejects an image this app never signed an upload for", async () => {
    const { service, db } = setup();
    db.product.findUnique.mockResolvedValue(product);

    await expect(
      service.create("user_1", { ...request, images: ["products/not-ours", "https://evil.example/x.png"] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(db.customizationRequest.create).not.toHaveBeenCalled();
  });

  it("limits requests waiting for approval", async () => {
    const { service, db } = setup();
    db.product.findUnique.mockResolvedValue(product);
    db.customizationRequest.count.mockResolvedValue(MAX_OPEN_REQUESTS_PER_USER);

    await expect(service.create("user_1", request)).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("CustomizationService.approve", () => {
  it("PENDING -> APPROVED stores price, timeline and deadline, then audits and announces it", async () => {
    const { service, db, audit, outbox } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(row());
    db.customizationRequest.findUniqueOrThrow.mockResolvedValue(
      row({ status: "APPROVED", finalPrice: 1500000, leadTime: 21, expiresAt: new Date(Date.now() + 48 * HOUR) }),
    );

    const before = Date.now();
    const dto = await service.approve("admin_1", "cust_1", approval);

    const call = db.customizationRequest.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: "cust_1", status: "PENDING" });
    expect(call.data).toMatchObject({ status: "APPROVED", finalPrice: 1500000, leadTime: 21, adminNotes: "Gold zari border" });
    expect(call.data.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 48 * HOUR);
    expect(call.data.expiresAt.getTime()).toBeLessThan(Date.now() + 48 * HOUR + 1000);
    expect(dto.status).toBe("APPROVED");
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: "admin_1", action: "customization.approve", entityId: "cust_1" }),
      db,
    );
    expect(outbox.add).toHaveBeenCalledWith(
      db,
      "customization.approved",
      "cust_1",
      expect.objectContaining({ userId: "user_1", status: "APPROVED", finalPrice: 1500000 }),
    );
  });

  it.each(["APPROVED", "REJECTED", "EXPIRED"])("cannot approve a request that is %s", async (status) => {
    const { service, db, audit, outbox } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(row({ status }));

    await expect(service.approve("admin_1", "cust_1", approval)).rejects.toBeInstanceOf(IllegalTransitionError);
    expect(db.customizationRequest.updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it("reports a conflict when another admin decided first", async () => {
    const { service, db, outbox } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(row());
    db.customizationRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.approve("admin_1", "cust_1", approval)).rejects.toBeInstanceOf(ConflictError);
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it("returns NotFound for an unknown request", async () => {
    const { service, db } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(null);
    await expect(service.approve("admin_1", "nope", approval)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("CustomizationService.reject", () => {
  it("PENDING -> REJECTED keeps the reason for the customer", async () => {
    const { service, db, outbox } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(row());
    db.customizationRequest.findUniqueOrThrow.mockResolvedValue(row({ status: "REJECTED", adminNotes: "Not possible in silk" }));

    const dto = await service.reject("admin_1", "cust_1", { reason: "Not possible in silk" });

    expect(db.customizationRequest.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: "cust_1", status: "PENDING" },
      data: { status: "REJECTED", adminNotes: "Not possible in silk" },
    });
    expect(dto).toMatchObject({ status: "REJECTED", adminNotes: "Not possible in silk" });
    expect(outbox.add).toHaveBeenCalledWith(db, "customization.rejected", "cust_1", expect.objectContaining({ status: "REJECTED" }));
  });

  it.each(["APPROVED", "REJECTED", "EXPIRED"])("cannot reject a request that is %s", async (status) => {
    const { service, db } = setup();
    db.customizationRequest.findUnique.mockResolvedValue(row({ status }));

    await expect(service.reject("admin_1", "cust_1", { reason: "No" })).rejects.toBeInstanceOf(IllegalTransitionError);
    expect(db.customizationRequest.updateMany).not.toHaveBeenCalled();
  });
});

describe("CustomizationService reads", () => {
  it("only returns a request to its owner", async () => {
    const { service, db } = setup();
    db.customizationRequest.findFirst.mockResolvedValue(null);

    await expect(service.getForUser("user_1", "cust_of_user_2")).rejects.toBeInstanceOf(NotFoundError);
    expect(db.customizationRequest.findFirst.mock.calls[0][0].where).toEqual({ id: "cust_of_user_2", userId: "user_1" });
  });

  it("shows an approved quote past its deadline as EXPIRED before the cron has run", async () => {
    const { service, db } = setup();
    db.customizationRequest.findFirst.mockResolvedValue(
      row({ status: "APPROVED", finalPrice: 1500000, expiresAt: new Date(Date.now() - HOUR) }),
    );

    await expect(service.getForUser("user_1", "cust_1")).resolves.toMatchObject({ status: "EXPIRED" });
  });

  it("keeps a quote that was already bought as APPROVED", async () => {
    const { service, db } = setup();
    db.customizationRequest.findFirst.mockResolvedValue(
      row({ status: "APPROVED", finalPrice: 1500000, expiresAt: new Date(Date.now() - HOUR), orderItems: [{ id: "item_1" }] }),
    );

    await expect(service.getForUser("user_1", "cust_1")).resolves.toMatchObject({ status: "APPROVED" });
  });
});