CREATE TABLE `platform_branding` (
  `id` INTEGER NOT NULL,
  `name` VARCHAR(80) NULL,
  `logo` MEDIUMBLOB NULL,
  `logoVersion` CHAR(64) NULL,
  `icon` MEDIUMBLOB NULL,
  `iconVersion` CHAR(64) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `platform_branding` (`id`) VALUES (1);

CREATE TABLE `store_branding` (
  `storeId` VARCHAR(191) NOT NULL,
  `icon` MEDIUMBLOB NOT NULL,
  `iconVersion` CHAR(64) NOT NULL,
  PRIMARY KEY (`storeId`),
  CONSTRAINT `store_branding_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
