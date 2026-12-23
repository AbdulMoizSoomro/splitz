import axios from "axios";
import { newRequestKey } from "../../lib/requestKey";
import { useState } from "react";
import { settlementService, type CreateSettlementRequest } from "./settlementService";

/**
 * True when the payment service refused because a group is gone or one of the two is not in it (any
 * more). It looks up the request key before it checks the group, so nothing was saved under that
 * key. An answer without a reason may come from something in between, and then we cannot know.
 */
export const isGroupRefusal = (error: unknown): boolean =>
  axios.isAxiosError(error) &&
  [403, 404].includes(error.response?.status ?? 0) &&
  Boolean(error.response?.data?.detail);

/** Keep failed attempts available for retry until this form is removed. */
export function usePaymentRecorder() {
  const [createSettlement] = useState(() => {
    const attempts = new Map<string, { key: string; data: CreateSettlementRequest }>();
    return async (data: CreateSettlementRequest, intent = JSON.stringify(data)) => {
      // Background balances can change automatic allocations after response loss.
      // Retry the original payload until the user changes the form inputs.
      const attempt = attempts.get(intent) ?? { key: newRequestKey(), data };
      attempts.set(intent, attempt);
      try {
        const result = await settlementService.createSettlement(attempt.data, attempt.key);
        attempts.delete(intent);
        return result;
      } catch (error) {
        // Repeating it could never succeed, and the form may be able to allocate it differently.
        if (isGroupRefusal(error)) attempts.delete(intent);
        throw error;
      }
    };
  });
  return { ...settlementService, createSettlement };
}
