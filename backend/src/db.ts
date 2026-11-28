import mongoose from 'mongoose';
import config from './config.ts';

export async function connect(url = config.mongoUrl) {
  await mongoose.connect(url);
  // Wait for the indexes to exist before serving: the unique booking index is what stops a double booking (rule 8),
  // and if the database already holds a duplicate the build fails here, loudly, instead of being skipped.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return mongoose.connection;
}

export async function disconnect() {
  await mongoose.disconnect();
}
