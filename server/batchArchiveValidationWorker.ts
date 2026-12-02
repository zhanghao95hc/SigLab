import { parentPort, workerData } from 'node:worker_threads';
import { openValidatedBatchDatabase } from './workbenchBatchArchive.ts';

try {
 const {db,summary}=openValidatedBatchDatabase(workerData.filename);
 db.close();parentPort!.postMessage({summary});
}catch(error){parentPort!.postMessage({error:error instanceof Error?error.message:'批次归档校验失败'});}
