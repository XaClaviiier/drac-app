import { useState } from 'react';
import { cleanComplaintTemplates, readStoredComplaintTemplates, writeStoredComplaintTemplates } from '../../lib/complaintTemplates';
import { DEFAULT_COMPLAINT_TEMPLATES } from '../../lib/workOrderRules';

/** Template keluhan WO yang disimpan per perangkat di localStorage. */
export default function useComplaintTemplates() {
  const [complaintTemplates, setComplaintTemplates] = useState<string[]>(
    () => readStoredComplaintTemplates(() => localStorage, DEFAULT_COMPLAINT_TEMPLATES),
  );

  const saveComplaintTemplates = (next: string[]) => {
    const cleaned = cleanComplaintTemplates(next);
    setComplaintTemplates(cleaned);
    writeStoredComplaintTemplates(() => localStorage, cleaned);
  };

  return { complaintTemplates, saveComplaintTemplates };
}
