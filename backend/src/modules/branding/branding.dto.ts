import { BRANDING_NAME_MAX_LENGTH } from '@lingdian/contracts';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';

export class UpdatePlatformBrandingDto {
  @ValidateIf((_body, value) => value !== undefined)
  @IsString({ message: '名称必须为文字。' })
  @MaxLength(BRANDING_NAME_MAX_LENGTH, { message: `名称最多 ${BRANDING_NAME_MAX_LENGTH} 个字符。` })
  name?: string;

  @ValidateIf((_body, value) => value !== undefined)
  @IsIn(['true'])
  removeLogo?: 'true';

  @ValidateIf((_body, value) => value !== undefined)
  @IsIn(['true'])
  removeIcon?: 'true';
}
