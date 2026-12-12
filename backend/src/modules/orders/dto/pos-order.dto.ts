import type { PosOrderInput, PosQuoteInput, PosQuoteItem } from '@lingdian/contracts';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString,
  Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { OrderItemSelectionDto } from './create-order.dto';

class PosQuoteItemDto implements PosQuoteItem {
  @ApiProperty()
  @IsString() @Length(1, 191) @Matches(/\S/)
  skuId!: string;

  @ApiProperty({ minimum: 1, maximum: 99 })
  @IsInt() @Min(1) @Max(99)
  quantity!: number;

  @ApiPropertyOptional({ type: [OrderItemSelectionDto] })
  @IsOptional() @IsArray() @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => OrderItemSelectionDto)
  selections?: OrderItemSelectionDto[];

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(191)
  remark?: string;
}

class PosOrderItemDto extends PosQuoteItemDto {
  @ApiProperty({ description: 'Quoted unit amount in cents including selections' })
  @IsInt() @Min(0) @Max(9_999_999_999)
  expectedUnitCents!: number;
}

export class PosQuoteDto implements PosQuoteInput {
  @ApiProperty({ enum: ['dine_in', 'pickup'] })
  @IsIn(['dine_in', 'pickup'])
  orderType!: PosQuoteInput['orderType'];

  @ApiProperty({ type: [PosQuoteItemDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => PosQuoteItemDto)
  items!: PosQuoteItemDto[];
}

export class PosOrderDto extends PosQuoteDto implements PosOrderInput {
  @ApiProperty({ description: 'Stable per-store checkout request ID retained on retry' })
  @IsString() @Length(8, 64) @Matches(/\S/)
  clientRequestId!: string;

  @ApiProperty({ type: [PosOrderItemDto] })
  @Type(() => PosOrderItemDto)
  declare items: PosOrderItemDto[];

  @ApiProperty({ description: 'Quoted order amount in cents' })
  @IsInt() @Min(0) @Max(9_999_999_999)
  expectedPayableCents!: number;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(191)
  remark?: string;
}
