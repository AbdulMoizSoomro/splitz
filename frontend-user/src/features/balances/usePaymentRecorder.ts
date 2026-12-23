import { newRequestKey } from "../../lib/requestKey";
import { useState } from "react";
import { settlementService, type CreateSettlementRequest } from "./settlementService";

/** Keep failed attempts available for retry until this form is removed. */
export function usePaymentRecorder() {
  const [createSettlement] = useState(() => {
    const attempts = new Map<string, { key: string; data: CreateSettlementRequest }>();
    return async (data: CreateSettlementRequest, intent = JSON.stringify(data)) => {
      // Background balances can change automatic allocations after response loss.
      // Retry the original payload until the user changes the form inputs.
      const attempt = attempts.get(intent) ?? { key: newRequestKey(), data };
      attempts.set(intent, attempt);
      const result = await settlementService.createSettlement(attempt.data, attempt.key);
      attempts.delete(intent);
      return result;
    };
  });
  return { ...settlementService, createSettlement };
}
