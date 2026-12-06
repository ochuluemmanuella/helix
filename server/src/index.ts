import { createApp } from './app';
import { config } from './config';
import { pool } from './db';

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Helix API listening on port ${config.port}`);
});

function shutdown() {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
