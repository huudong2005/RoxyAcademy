import { createContext, useContext } from 'react';

export const BlocksContext = createContext(null);

export function useBlocks() {
  const ctx = useContext(BlocksContext);
  if (!ctx) {
    throw new Error('useBlocks must be used within a BlocksProvider');
  }
  return ctx;
}
