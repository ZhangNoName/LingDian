import { Module } from '@nestjs/common';
import { ObservabilityClient } from './observability-client';

@Module({ providers: [ObservabilityClient], exports: [ObservabilityClient] })
export class ObservabilityModule {}
