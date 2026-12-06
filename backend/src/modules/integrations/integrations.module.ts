import { LocalPrintersService } from '../local-printers/local-printers.service';
import { MerchantPrinterController, PrinterDeviceController } from '../local-printers/local-printers.controller';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MerchantModule } from '../merchant/merchant.module';
import { IntegrationCatalogService } from './integration-catalog.service';
import { IntegrationOutboxService } from './integration-outbox.service';
import { IntegrationsController } from './integrations.controller';
import { StoresModule } from '../stores/stores.module';

@Module({
  imports: [AuthModule, MerchantModule, StoresModule],
  controllers: [IntegrationsController, MerchantPrinterController, PrinterDeviceController],
  providers: [LocalPrintersService, IntegrationCatalogService, IntegrationOutboxService],
  exports: [LocalPrintersService, IntegrationCatalogService, IntegrationOutboxService],
})
export class IntegrationsModule {}
