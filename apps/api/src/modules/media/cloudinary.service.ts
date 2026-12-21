import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { v2 as cloudinary } from "cloudinary";
import { AppConfigService } from "../../common/config/config.module";
import type { MediaPurpose } from "./media.dto";

const FOLDERS: Record<MediaPurpose, string> = {
  product: "products",
  customization: "customizations",
};

const ALLOWED_FORMATS = "jpg,jpeg,png,webp";

export interface SignedUpload {
  uploadUrl: string;
  fields: {
    api_key: string;
    timestamp: number;
    signature: string;
    folder: string;
    public_id: string;
    allowed_formats: string;
  };
  publicId: string;
  expiresInSeconds: number;
}

const SIGNATURE_VALID_SECONDS = 600;

@Injectable()
export class CloudinaryService {
  constructor(private readonly config: AppConfigService) {}

  signUpload(purpose: MediaPurpose): SignedUpload {
    const cloudName = this.config.getOrThrow("CLOUDINARY_CLOUD_NAME");
    const apiKey = this.config.getOrThrow("CLOUDINARY_API_KEY");
    const apiSecret = this.config.getOrThrow("CLOUDINARY_API_SECRET");

    const folder = FOLDERS[purpose];
    const publicId = randomUUID();
    const timestamp = Math.floor(Date.now() / 1000);

    const toSign = { allowed_formats: ALLOWED_FORMATS, folder, public_id: publicId, timestamp };
    const signature = cloudinary.utils.api_sign_request(toSign, apiSecret);

    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      fields: {
        api_key: apiKey,
        timestamp,
        signature,
        folder,
        public_id: publicId,
        allowed_formats: ALLOWED_FORMATS,
      },
      publicId: `${folder}/${publicId}`,
      expiresInSeconds: SIGNATURE_VALID_SECONDS,
    };
  }

  isValidPublicId(publicId: string, purpose: MediaPurpose): boolean {
    const re = new RegExp(`^${FOLDERS[purpose]}/[0-9a-f-]{36}$`);
    return re.test(publicId);
  }

  imageUrl(publicId: string, width?: number): string {
    return cloudinary.url(publicId, {
      cloud_name: this.config.getOrThrow("CLOUDINARY_CLOUD_NAME"),
      secure: true,
      fetch_format: "auto",
      quality: "auto",
      ...(width ? { width, crop: "limit" } : {}),
    });
  }
}