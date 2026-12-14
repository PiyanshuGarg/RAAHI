/**
 * One-time, additive index setup for chat. Uses createIndexes() (never
 * syncIndexes()), so unrelated or existing indexes are never dropped.
 *   npm run db:indexes:chat
 */
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const Conversation = require("../src/models/Conversation");
const Message = require("../src/models/Message");
const ConversationReport = require("../src/models/ConversationReport");

async function main() {
  let code = 0;
  try {
    await connectDB();
    for (const model of [Conversation, Message, ConversationReport]) {
      await model.createIndexes();
      const names = (await model.collection.indexes()).map((i) => i.name);
      console.log(`${model.modelName}: ${names.join(", ")}`);
    }
    console.log("Chat indexes are in place.");
  } catch (err) {
    console.error(`Chat index setup failed: ${err.message}`);
    code = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
  process.exit(code);
}
main();
