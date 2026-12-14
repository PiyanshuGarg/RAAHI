const mongoose=require('mongoose');
const {connectDB}=require('../src/config/db');
const {Payment,PaymentEvent}=require('../src/services/payments');
async function main(){try{await connectDB();for(const m of [Payment,PaymentEvent]){await m.createIndexes();console.log(`${m.modelName}: ${(await m.collection.indexes()).map(i=>i.name).join(', ')}`);}}catch{console.error('Payment index setup failed; no indexes were dropped. Check permissions and conflicts.');process.exitCode=1;}finally{await mongoose.disconnect().catch(()=>{process.exitCode=1;});}}
main();
