import { verifyExistingStoreSchema, hasStoreConfig } from '../../server/store.js';
import { createStorageCheckHandler } from '../../server/storage-check-handler.js';

export default createStorageCheckHandler({
  environment: 'production',
  checkConnection: verifyExistingStoreSchema,
  hasConfig: hasStoreConfig
});
