import mongoose from 'mongoose';
import config from './config.js';

export async function connect(url = config.mongoUrl) {
  await mongoose.connect(url);
  return mongoose.connection;
}

export async function disconnect() {
  await mongoose.disconnect();
}
