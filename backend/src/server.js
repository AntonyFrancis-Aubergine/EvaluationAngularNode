import config from './config.js';
import * as db from './db.js';
import { createApp } from './app.js';

async function main() {
  await db.connect();
  createApp().listen(config.port, () => {
    console.log(`ClinicSlot API listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
