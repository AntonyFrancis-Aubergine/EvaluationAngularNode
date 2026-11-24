const config = require('./config');
const db = require('./db');
const { createApp } = require('./app');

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
