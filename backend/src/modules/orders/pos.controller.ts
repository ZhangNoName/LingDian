import type { MenuContract, OrderDetailContract, PosQuote } from '@lingdian/contracts';
import { Body, Controller, Get, Header, Headers, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { MerchantGuard } from '../../common/auth/merchant.guard';
import { MerchantStoreScope } from '../merchant/merchant-store-scope';
import { ProductsService } from '../products/products.service';
import { PosOrderDto, PosQuoteDto } from './dto/pos-order.dto';
import { OrdersService } from './orders.service';

@ApiTags('Merchant POS')
@UseGuards(AccessTokenGuard, MerchantGuard)
@Controller('merchant/pos')
export class PosController {
  constructor(
    private readonly stores: MerchantStoreScope,
    private readonly products: ProductsService,
    private readonly orders: OrdersService,
  ) {}

  @ApiOperation({ summary: 'Get the selected store’s POS menu' })
  @Header('Cache-Control', 'no-store')
  @Get('menu')
  async menu(@CurrentUser() user: AuthenticatedUser, @Headers('x-store-id') storeId?: string): Promise<MenuContract> {
    const [store] = this.stores.forRequest(user, storeId);
    const menu = await this.products.getCurrentMenu(store);
    return { ...menu, paymentRequired: true };
  }

  @ApiOperation({ summary: 'Price a POS cart without creating an order or holding ingredients' })
  @HttpCode(200)
  @Post('quote')
  quote(
    @Body() body: PosQuoteDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-store-id') storeId?: string,
  ): Promise<PosQuote> {
    const [store] = this.stores.forRequest(user, storeId);
    return this.orders.quotePosOrder(store, body);
  }

  @ApiOperation({ summary: 'Submit an idempotent POS order for collection' })
  @Post('orders')
  create(
    @Body() body: PosOrderDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-store-id') storeId?: string,
  ): Promise<OrderDetailContract> {
    const [store] = this.stores.forRequest(user, storeId);
    return this.orders.createPosOrder(store, body, user.userId);
  }
}
