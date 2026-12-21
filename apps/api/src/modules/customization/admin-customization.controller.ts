import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { AdminOnly } from "../auth/roles.decorator";
import { UsersService } from "../users/users.service";
import {
  AdminCustomizationListQueryDto,
  CustomizationApprovalDto,
  CustomizationRejectionDto,
} from "./customization.dto";
import { CustomizationService, type AdminCustomizationDto, type Page } from "./customization.service";

@AdminOnly()
@Controller("admin/customizations")
export class AdminCustomizationController {
  constructor(
    private readonly customizations: CustomizationService,
    private readonly users: UsersService,
  ) {}

  @Get()
  list(@Query() query: AdminCustomizationListQueryDto): Promise<Page<AdminCustomizationDto>> {
    return this.customizations.adminList(query);
  }

  @Get(":id")
  get(@Param("id") id: string): Promise<AdminCustomizationDto> {
    return this.customizations.adminGet(id);
  }

  @Post(":id/approve")
  @HttpCode(200)
  async approve(
    @CurrentUser() auth: AuthUser,
    @Param("id") id: string,
    @Body() body: CustomizationApprovalDto,
  ): Promise<AdminCustomizationDto> {
    const admin = await this.users.ensureUser(auth.clerkId);
    return this.customizations.approve(admin.id, id, body);
  }

  @Post(":id/reject")
  @HttpCode(200)
  async reject(
    @CurrentUser() auth: AuthUser,
    @Param("id") id: string,
    @Body() body: CustomizationRejectionDto,
  ): Promise<AdminCustomizationDto> {
    const admin = await this.users.ensureUser(auth.clerkId);
    return this.customizations.reject(admin.id, id, body);
  }
}