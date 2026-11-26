export const BRANDING_NAME_MAX_LENGTH = 80;
export const BRANDING_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const BRANDING_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export interface BrandingConfig {
  name: string | null;
  logoUrl: string | null;
  iconUrl: string | null;
  hasStoreIcon: boolean;
}
