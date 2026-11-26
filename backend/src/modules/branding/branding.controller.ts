import {
  BadRequestException, Body, Controller, Delete, Get, Header, NotFoundException, Param,
  Patch, Put, Query, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../../common/auth/access-token.guard';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.type';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { MerchantGuard } from '../../common/auth/merchant.guard';
import { SuperAdminGuard } from '../../common/auth/super-admin.guard';
import { StoreContextQueryDto } from '../stores/dto/store-context.dto';
import { UpdatePlatformBrandingDto } from './branding.dto';
import { brandingUploadOptions, type BrandingImageFile } from './branding-image';
import { BrandingService } from './branding.service';

type ImageResponse = {
  setHeader(name: string, value: string): void;
  send(body: Buffer): void;
};

function sendImage(response: ImageResponse, bytes: Uint8Array | null | undefined, contentType: string) {
  if (!bytes) throw new NotFoundException();
  response.setHeader('Content-Type', contentType);
  response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.send(Buffer.from(bytes));
}

@ApiTags('Branding')
@Controller('branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  platform() {
    return this.branding.platform();
  }

  @Get('store')
  @Header('Cache-Control', 'no-store')
  store(@Query() query: StoreContextQueryDto) {
    return this.branding.store(query.storeId);
  }

  @Get('assets/:kind/:version')
  async asset(@Param('kind') kind: string, @Param('version') version: string, @Res() response: ImageResponse) {
    if (kind !== 'logo' && kind !== 'icon') throw new NotFoundException();
    const bytes = await this.branding.asset(kind, version);
    sendImage(response, bytes, kind === 'icon' ? 'image/png' : 'image/webp');
  }

  @Get('stores/:storeId/icon/:version')
  async storeIcon(@Param('storeId') storeId: string, @Param('version') version: string, @Res() response: ImageResponse) {
    sendImage(response, await this.branding.asset('icon', version, storeId), 'image/png');
  }
}

@ApiTags('Branding')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, SuperAdminGuard)
@Controller('admin/branding')
export class AdminBrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Patch()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'logo', maxCount: 1 }, { name: 'icon', maxCount: 1 }], brandingUploadOptions))
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdatePlatformBrandingDto,
    @UploadedFiles() files?: { logo?: BrandingImageFile[]; icon?: BrandingImageFile[] },
  ) {
    return this.branding.updatePlatform(user, body, files?.logo?.[0], files?.icon?.[0]);
  }
}

@ApiTags('Branding')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, MerchantGuard)
@Controller('merchant/stores/:storeId/branding/icon')
export class MerchantBrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Put()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('icon', { ...brandingUploadOptions,
    limits: { fileSize: brandingUploadOptions.limits.fileSize, files: 1, fields: 0, parts: 2 },
  }))
  update(@CurrentUser() user: AuthenticatedUser, @Param('storeId') storeId: string, @UploadedFile() file?: BrandingImageFile) {
    if (!file) throw new BadRequestException('请选择网站图标。');
    return this.branding.setStoreIcon(user, storeId, file);
  }

  @Delete()
  remove(@CurrentUser() user: AuthenticatedUser, @Param('storeId') storeId: string) {
    return this.branding.setStoreIcon(user, storeId, null);
  }
}
