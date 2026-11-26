import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { appConfig } from './config/app.config';
import { validateEnv } from './config/env.validation';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { MenuModule } from './modules/menu/menu.module';
import { MerchantModule } from './modules/merchant/merchant.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ProductsModule } from './modules/products/products.module';
import { StoresModule } from './modules/stores/stores.module';
import { SystemLogModule } from './modules/system-log/system-log.module';
import { PrismaModule } from './prisma/prisma.module';
import { AdminUsersModule } from './modules/admin-users/admin-users.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { MobileInboxModule } from './modules/mobile-inbox/mobile-inbox.module';
import { BrandingModule } from './modules/branding/branding.module';
import { MonitoringModule } from './modules/metrics/monitoring.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [appConfig],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: 120 },
    ]),
    PrismaModule,
    MetricsModule,
    MonitoringModule,
    AdminUsersModule,
    AddressesModule,
    IntegrationsModule,
    AuthModule,
    MerchantModule,
    InventoryModule,
    MobileInboxModule,
    BrandingModule,
    HealthModule,
    StoresModule,
    MenuModule,
    ProductsModule,
    OrdersModule,
    PaymentsModule,
    SystemLogModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
