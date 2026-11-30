import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import type { AuthAudience } from '../../../common/auth/authenticated-user.type';

export class RefreshDto {
  @ApiPropertyOptional({ enum: ['admin-api', 'merchant-api', 'user-api'] })
  @IsOptional() @IsIn(['admin-api', 'merchant-api', 'user-api'])
  audience?: AuthAudience;

  @ApiPropertyOptional({ description: 'Current session when renewing an existing login' })
  @IsOptional() @IsString() @Length(1, 191)
  sessionId?: string;
}
