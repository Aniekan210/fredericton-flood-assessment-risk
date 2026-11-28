import type { AssessmentInput, AssessmentOutput, DataWarning } from '../../types/assessment';
import type { RegionSelection } from '../../types/geography';

/** UI-only envelope. Never pass this object to the assessment worker. */
export type AssessmentSession = {
  selection: RegionSelection;
  input: AssessmentInput;
  output: AssessmentOutput;
  mode: 'preview' | 'assessment';
  dataKind: 'collected' | 'synthetic' | 'engine-fixture';
  dataWarnings: DataWarning[];
};
