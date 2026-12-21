import { Module } from "@nestjs/common";
import { MediaModule } from "../media/media.module";
import { UsersModule } from "../users/users.module";
import { AdminCustomizationController } from "./admin-customization.controller";
import { CustomizationExpiryService } from "./customization-expiry.service";
import { CustomizationController } from "./customization.controller";
import { CustomizationService } from "./customization.service";

@Module({
  imports: [UsersModule, MediaModule],
  controllers: [CustomizationController, AdminCustomizationController],
  providers: [CustomizationService, CustomizationExpiryService],
  exports: [CustomizationService],
})
export class CustomizationModule {}