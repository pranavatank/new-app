import { createContext, useContext } from 'react';

export const LedgerAccountContext = createContext(null);
export const useLedgerAccount = () => useContext(LedgerAccountContext);
