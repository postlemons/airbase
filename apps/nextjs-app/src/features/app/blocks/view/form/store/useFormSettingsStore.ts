import { create } from 'zustand';

interface IFormSettingsState {
  isOpen: boolean;
  selectedFieldId: string | null;
  activeTab: 'form' | 'field';
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setSelectedFieldId: (id: string | null) => void;
  setActiveTab: (tab: 'form' | 'field') => void;
}

export const useFormSettingsStore = create<IFormSettingsState>((set) => ({
  isOpen: true,
  selectedFieldId: null,
  activeTab: 'form',
  setOpen: (open) => set({ isOpen: open }),
  toggleOpen: () => set((state) => ({ isOpen: !state.isOpen })),
  setSelectedFieldId: (id) =>
    set({
      selectedFieldId: id,
      activeTab: id ? 'field' : 'form',
    }),
  setActiveTab: (tab) => set({ activeTab: tab }),
}));
