import type { AssessmentInput } from './types';
import type { AssessmentResult } from './index';
export function runInWorker(input: AssessmentInput): Promise<AssessmentResult> {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./assessment.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => { worker.terminate(); if (data.success)
            resolve(data.results);
        else
            reject(new Error(data.error)); };
        worker.onerror = event => { worker.terminate(); reject(new Error(event.message || 'Worker failed')); };
        try {
            worker.postMessage(input);
        }
        catch (error) {
            worker.terminate();
            reject(error);
        }
    });
}
