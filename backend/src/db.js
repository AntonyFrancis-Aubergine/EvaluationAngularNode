const mongoose = require('mongoose');
const config = require('./config');

async function connect(url = config.mongoUrl) {
  await mongoose.connect(url);
  return mongoose.connection;
}

async function disconnect() {
  await mongoose.disconnect();
}

module.exports = { connect, disconnect };
