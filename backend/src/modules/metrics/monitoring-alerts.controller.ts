import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { SuperAdminGuard } from '../../common/auth/super-admin.guard';
import { ObservabilityClient } from '../system-log/observability-client';

@ApiTags('System monitoring')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, SuperAdminGuard)
@Controller('admin/alerts')
export class MonitoringAlertsController {
  constructor(private readonly observability: ObservabilityClient) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.observability.alerts();
  }
}
