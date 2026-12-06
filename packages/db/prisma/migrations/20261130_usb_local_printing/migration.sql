-- CreateTable
CREATE TABLE `local_printers` (
    `storeId` VARCHAR(191) NOT NULL,
    `deviceHash` CHAR(64) NULL,
    `pairingHash` CHAR(64) NULL,
    `pairingExpires` DATETIME(3) NULL,
    `printerName` VARCHAR(191) NULL,
    `lastSeenAt` DATETIME(3) NULL,
    `autoPrint` BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY (`storeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `local_print_jobs` (
    `id` VARCHAR(191) NOT NULL,
    `storeId` VARCHAR(191) NOT NULL,
    `requestKey` VARCHAR(128) NOT NULL,
    `kind` VARCHAR(12) NOT NULL,
    `orderId` VARCHAR(191) NULL,
    `orderNo` VARCHAR(191) NULL,
    `receipt` MEDIUMTEXT NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    `claimedBy` CHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `local_print_jobs_storeId_status_createdAt_idx`(`storeId`, `status`, `createdAt`),
    UNIQUE INDEX `local_print_jobs_storeId_requestKey_key`(`storeId`, `requestKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `local_printers` ADD CONSTRAINT `local_printers_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `local_print_jobs` ADD CONSTRAINT `local_print_jobs_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `local_printers`(`storeId`) ON DELETE CASCADE ON UPDATE CASCADE;

