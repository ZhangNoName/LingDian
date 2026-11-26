import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MerchantModule } from '../merchant/merchant.module';
import { StoresModule } from '../stores/stores.module';
import { AdminBrandingController, BrandingController, MerchantBrandingController } from './branding.controller';
import { BrandingService } from './branding.service';

@Module({
  imports: [AuthModule, MerchantModule, StoresModule],
  controllers: [BrandingController, AdminBrandingController, MerchantBrandingController],
  providers: [BrandingService],
})
export class BrandingModule {}
