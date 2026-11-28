import config from './config.ts';
import * as db from './db.ts';
import { createApp } from './app.ts';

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
