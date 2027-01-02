import { checkStoreConnection, hasStoreConfig } from '../../server/store.js';
import { createStorageCheckHandler } from '../../server/storage-check-handler.js';

export default createStorageCheckHandler({
  environment: 'preview',
  checkConnection: checkStoreConnection,
  hasConfig: hasStoreConfig
});
