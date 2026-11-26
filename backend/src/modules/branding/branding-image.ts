import { BadRequestException } from '@nestjs/common';
import { BRANDING_IMAGE_MAX_BYTES, BRANDING_IMAGE_TYPES } from '@lingdian/contracts';
import { createHash } from 'node:crypto';

const sharp = require('sharp') as typeof import('sharp').default;
const formats = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };

export type BrandingImageKind = 'logo' | 'icon';
export type BrandingImageFile = { buffer: Buffer; mimetype: string };

export const brandingUploadOptions = {
  limits: { fileSize: BRANDING_IMAGE_MAX_BYTES, files: 2, fields: 3, fieldSize: 512, parts: 6 },
  fileFilter: (_request: unknown, file: BrandingImageFile, callback: (error: Error | null, accepted: boolean) => void) => {
    if (!BRANDING_IMAGE_TYPES.some((type) => type === file.mimetype)) {
      callback(new BadRequestException('请选择 PNG、JPG 或 WebP 图片。'), false);
      return;
    }
    callback(null, true);
  },
};

export async function normalizeBrandingImage(file: BrandingImageFile, kind: BrandingImageKind) {
  try {
    const pipeline = sharp(file.buffer, { failOn: 'error', limitInputPixels: 16_000_000 });
    const { format, pages } = await pipeline.metadata();
    if (!Object.prototype.hasOwnProperty.call(formats, file.mimetype) || format !== formats[file.mimetype as keyof typeof formats]
      || (pages ?? 1) > 1) {
      throw new BadRequestException('请选择有效的静态 PNG、JPG 或 WebP 图片。');
    }
    pipeline.rotate();
    const bytes = kind === 'logo'
      ? await pipeline.resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer()
      : await pipeline.resize(128, 128, { fit: 'contain', background: '#0000' }).png().toBuffer();
    return { bytes, version: createHash('sha256').update(bytes).digest('hex') };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException('图片无法读取，请重新选择。');
  }
}
