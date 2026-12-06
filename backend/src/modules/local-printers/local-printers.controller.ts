import { Body, Controller, Delete, Get, Header, Headers, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { MerchantGuard } from '../../common/auth/merchant.guard';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { StoreContextResolver } from '../stores/store-context.resolver';
import { MerchantStoreScope } from '../merchant/merchant-store-scope';
import { LocalPrintersService } from './local-printers.service';

class ManualPrintDto { @IsUUID('4') requestId!: string; }
class ReceiptFooterDto { @IsString() @MaxLength(200) footer!: string; }
class AutoPrintDto { @IsBoolean() enabled!: boolean; }
class EnrollPrinterDto {
  @Matches(/^[0-9a-f]{64}$/) ticket!: string;
  @IsString() @Length(1, 191) printerName!: string;
}
class FinishPrintDto { @IsIn(['SUBMITTED', 'PDF_SAVED', 'FAILED']) status!: 'SUBMITTED' | 'PDF_SAVED' | 'FAILED'; }

@UseGuards(AccessTokenGuard, MerchantGuard)
@Controller('merchant/stores/:storeId/local-printer')
export class MerchantPrinterController {
  constructor(private readonly printers: LocalPrintersService, private readonly scope: MerchantStoreScope) {}

  @Get()
  status(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser) {
    this.scope.assertIncludes(user, store);
    return this.printers.status(store);
  }

  @Post('pair')
  @Header('Cache-Control', 'no-store')
  pair(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser) {
    this.scope.assertIncludes(user, store);
    return this.printers.pair(store);
  }

  @Delete()
  disconnect(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser) {
    this.scope.assertIncludes(user, store);
    return this.printers.disconnect(store);
  }

  @Patch()
  auto(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser, @Body() body: AutoPrintDto) {
    this.scope.assertIncludes(user, store);
    return this.printers.setAuto(store, body.enabled);
  }

  @Patch('footer')
  footer(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser, @Body() body: ReceiptFooterDto) {
    this.scope.assertIncludes(user, store);
    return this.printers.setFooter(store, body.footer);
  }

  @Post('test')
  test(@Param('storeId') store: string, @CurrentUser() user: AuthenticatedUser, @Body() body: ManualPrintDto) {
    this.scope.assertIncludes(user, store);
    return this.printers.manual(store, body.requestId);
  }

  @Post('orders/:orderId/copy')
  copy(@Param('storeId') store: string, @Param('orderId') orderId: string, @CurrentUser() user: AuthenticatedUser, @Body() body: ManualPrintDto) {
    this.scope.assertIncludes(user, store);
    return this.printers.manual(store, body.requestId, orderId);
  }
}

@Controller('local-printers/:storeId')
export class PrinterDeviceController {
  constructor(private readonly printers: LocalPrintersService, private readonly stores: StoreContextResolver) {}

  @Post('enroll')
  enroll(@Param('storeId') store: string, @Headers('authorization') auth: string, @Body() body: EnrollPrinterDto) {
    return this.printers.enroll(this.stores.resolveRequestedStoreId(store), body.ticket, body.printerName, auth);
  }

  @Post('next')
  @Header('Cache-Control', 'no-store')
  next(@Param('storeId') store: string, @Headers('authorization') auth: string) {
    return this.printers.next(this.stores.resolveRequestedStoreId(store), auth);
  }

  @Post(':id/start')
  start(@Param('storeId') store: string, @Param('id') id: string, @Headers('authorization') auth: string) {
    return this.printers.start(this.stores.resolveRequestedStoreId(store), id, auth);
  }

  @Post(':id/finish')
  finish(@Param('storeId') store: string, @Param('id') id: string, @Headers('authorization') auth: string, @Body() body: FinishPrintDto) {
    return this.printers.finish(this.stores.resolveRequestedStoreId(store), id, body.status, auth);
  }
}
