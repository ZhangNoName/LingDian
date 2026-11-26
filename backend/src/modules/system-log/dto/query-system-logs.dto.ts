import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { SYSTEM_LOG_REQUEST_ID_PATTERN, type SystemLogLevel, type SystemLogSource } from '@lingdian/contracts';

export class QuerySystemLogsDto {
  @IsOptional()
  @IsIn(['SERVER', 'MINIAPP', 'MERCHANT_WEB', 'ADMIN_WEB'])
  source?: SystemLogSource;

  @IsOptional()
  @IsIn(['INFO', 'WARN', 'ERROR', 'FATAL'])
  level?: SystemLogLevel;

  @IsOptional()
  @Matches(SYSTEM_LOG_REQUEST_ID_PATTERN, { message: '请输入有效的请求 ID。' })
  requestId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
