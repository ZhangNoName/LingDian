import { Controller, Get, Header, Optional, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MONITORING_WINDOWS, type MonitoringWindow } from '@lingdian/contracts';
import { IsIn, IsOptional } from 'class-validator';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import { SuperAdminGuard } from '../../common/auth/super-admin.guard';
import { MetricsService } from './metrics.service';
import { ObservabilityClient } from '../system-log/observability-client';

class MonitoringQuery {
  @IsOptional()
  @IsIn(MONITORING_WINDOWS.map(String), { message: '请选择最近 15 分钟或最近 1 小时。' })
  minutes?: `${MonitoringWindow}`;
}

@ApiTags('System monitoring')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, SuperAdminGuard)
@Controller('admin/monitoring')
export class MonitoringController {
  constructor(private readonly metrics: MetricsService, @Optional() private readonly observability?: ObservabilityClient) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async get(@Query() { minutes }: MonitoringQuery) {
    const window = minutes === '60' ? 60 : 15;
    return (await this.observability?.monitoring(window)) ?? this.metrics.monitoring(window);
  }
}
