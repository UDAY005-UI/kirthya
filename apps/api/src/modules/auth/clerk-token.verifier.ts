import { Injectable } from "@nestjs/common";
import { verifyToken } from "@clerk/backend";
import { AppConfigService } from "../../common/config/config.module";
import { UnauthorizedError } from "../../common/errors/domain-errors";
import type { ClerkClaims } from "./auth.types";

@Injectable()
export class ClerkTokenVerifier {
  constructor(private readonly config: AppConfigService) {}

  async verify(token: string): Promise<ClerkClaims> {
    const secretKey = this.config.get("CLERK_SECRET_KEY");
    if (!secretKey) throw new UnauthorizedError("Authentication is not configured");

    const payload = await verifyToken(token, {
      secretKey,
      authorizedParties: this.config.get("CORS_ORIGINS"),
      clockSkewInMs: 5_000,
    });

    return payload as unknown as ClerkClaims;
  }
}