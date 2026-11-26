ALTER TABLE `system_logs`
  ADD INDEX `system_logs_requestId_createdAt_idx` (`requestId`, `createdAt`),
  ALGORITHM=INPLACE, LOCK=NONE;
