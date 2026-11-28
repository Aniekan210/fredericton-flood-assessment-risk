import { runAssessment } from './index';
import type { AssessmentInput } from './types';
self.onmessage = (event: MessageEvent<AssessmentInput>) => {
    try {
        self.postMessage({ success: true, results: runAssessment(event.data) });
    }
    catch (error) {
        self.postMessage({ success: false, error: error instanceof Error ? error.message : String(error) });
    }
};
