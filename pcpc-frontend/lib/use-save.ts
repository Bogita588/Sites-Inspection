'use client';

import { useCallback } from 'react';

import { errorMessage } from '@/lib/errors';
import { useToast } from '@/lib/toast';

/** What a save may report back when it succeeded only in part (for example: saved, photo failed). */
export interface PartialResult {
  warning: string;
}

/**
 * Runs a save, tells the person how it went, and rethrows on failure so the form that asked
 * for the save stays open with everything still typed in it.
 */
export function useSave() {
  const toast = useToast();
  return useCallback(
    async (work: () => Promise<void | PartialResult>, success: string | (() => string)): Promise<void> => {
      try {
        const result = await work();
        if (result && 'warning' in result) toast.error(result.warning);
        else toast.success(typeof success === 'function' ? success() : success);
      } catch (error) {
        toast.error(errorMessage(error));
        throw error;
      }
    },
    [toast],
  );
}
