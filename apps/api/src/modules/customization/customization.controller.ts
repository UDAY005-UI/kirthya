import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { RequireFlag } from "../../common/flags/feature-flag.guard";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { CloudinaryService, type SignedUpload } from "../media/cloudinary.service";
import { UsersService } from "../users/users.service";
import { CustomizationListQueryDto, CustomizationRequestDto } from "./customization.dto";
import { CustomizationService, type CustomizationDto, type Page } from "./customization.service";

@Controller("customizations")
export class CustomizationController {
  constructor(
    private readonly customizations: CustomizationService,
    private readonly cloudinary: CloudinaryService,
    private readonly users: UsersService,
  ) {}

  @Post("media/sign")
  @HttpCode(200)
  @RequireFlag("customization")
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  sign(): SignedUpload {
    return this.cloudinary.signUpload("customization");
  }

  @Post()
  @RequireFlag("customization")
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async create(@CurrentUser() auth: AuthUser, @Body() body: CustomizationRequestDto): Promise<CustomizationDto> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.customizations.create(user.id, body);
  }

  @Get()
  async list(@CurrentUser() auth: AuthUser, @Query() query: CustomizationListQueryDto): Promise<Page<CustomizationDto>> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.customizations.listForUser(user.id, query.page, query.limit);
  }

  @Get(":id")
  async get(@CurrentUser() auth: AuthUser, @Param("id") id: string): Promise<CustomizationDto> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.customizations.getForUser(user.id, id);
  }
}