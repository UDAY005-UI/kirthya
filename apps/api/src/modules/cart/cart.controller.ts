import { Body, Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import type { CartQuoteResponse } from "@repo/shared";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser, OptionalUser } from "../auth/current-user.decorator";
import { Public } from "../auth/public.decorator";
import { UsersService } from "../users/users.service";
import { CartMergeDto, CartQuoteDto, CartUpdateDto } from "./cart.dto";
import { CartService } from "./cart.service";
import { QuoteService } from "./quote.service";

@Controller("cart")
export class CartController {
  constructor(
    private readonly carts: CartService,
    private readonly quotes: QuoteService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Post("quote")
  @HttpCode(200)
  async quote(@OptionalUser() auth: AuthUser | undefined, @Body() body: CartQuoteDto): Promise<CartQuoteResponse> {
    const userId = auth ? (await this.users.ensureUser(auth.clerkId)).id : undefined;
    return this.quotes.quote(body.items, userId);
  }

  @Get()
  async get(@CurrentUser() auth: AuthUser): Promise<CartQuoteResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.carts.get(user.id);
  }

  @Put()
  async replace(@CurrentUser() auth: AuthUser, @Body() body: CartUpdateDto): Promise<CartQuoteResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.carts.replace(user.id, body.items);
  }

  @Post("merge")
  @HttpCode(200)
  async merge(@CurrentUser() auth: AuthUser, @Body() body: CartMergeDto): Promise<CartQuoteResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.carts.merge(user.id, body.items);
  }
}