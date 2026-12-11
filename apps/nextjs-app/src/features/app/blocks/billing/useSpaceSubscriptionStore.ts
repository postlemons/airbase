import type { BillingProductLevel } from '@teable/openapi';
import { create } from 'zustand';

interface ISpaceSubscriptionState {
  subscribeLevel?: BillingProductLevel;
  closeModal: () => void;
  openModal: (subscribeLevel: BillingProductLevel) => void;
}

export const useSpaceSubscriptionStore = create<ISpaceSubscriptionState>((set) => ({
  closeModal: () => {
    set((state) => ({
      ...state,
      subscribeLevel: undefined,
    }));
  },
  openModal: (_subscribeLevel: BillingProductLevel) => {
    // No-op: all spaces are enterprise unlocked
  },
}));
