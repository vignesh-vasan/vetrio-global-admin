import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { dataService, type WorkspaceSnapshot } from '../services/dataService';
import { useAuth } from './AuthContext';

interface WorkspaceContextValue extends WorkspaceSnapshot {
  isLoading: boolean;
  error: string | null;
  reloadWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { business: authBusiness, isDemoMode } = useAuth();
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const reloadWorkspace = useCallback(async () => {
    if (!authBusiness) {
      setSnapshot(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await dataService.fetchWorkspaceSnapshot(authBusiness.id, isDemoMode);
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setIsLoading(false);
    }
  }, [authBusiness, isDemoMode]);

  useEffect(() => {
    reloadWorkspace();
  }, [reloadWorkspace]);

  const value: WorkspaceContextValue = {
    business: snapshot?.business ?? authBusiness!,
    products: snapshot?.products ?? [],
    orders: snapshot?.orders ?? [],
    invoices: snapshot?.invoices ?? [],
    payments: snapshot?.payments ?? [],
    expenses: snapshot?.expenses ?? [],
    customers: snapshot?.customers ?? [],
    stockMovements: snapshot?.stockMovements ?? [],
    isLoading,
    error,
    reloadWorkspace,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
