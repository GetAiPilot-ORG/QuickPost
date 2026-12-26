import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import apiClient, { getActiveWorkspaceId, setActiveWorkspaceId } from '../utils/apiClient';
import { useAuth } from './AuthContext';

const DEFAULT_CAPABILITIES = Object.freeze({
  role: 'admin',
  can_edit: true,
  can_manage_workspace: true,
  can_connect: true,
  can_approve: true,
  review_only_access: false,
});

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { isAuthenticated, loading: authLoading, user, refreshAccounts } = useAuth();
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspace, setActiveWorkspace] = useState(null);
  const [ownerEntitlements, setOwnerEntitlements] = useState(null);
  const [pendingReviewCount, setPendingReviewCount] = useState(0);
  const [schemaReady, setSchemaReady] = useState(true);
  const [loading, setLoading] = useState(false);

  const refreshReviewCount = useCallback(async (wsId = null) => {
    const targetId = wsId || getActiveWorkspaceId();
    if (!isAuthenticated || !targetId) {
      setPendingReviewCount(0);
      return 0;
    }
    try {
      const { data } = await apiClient.get('/api/reviews', {
        params: { status: 'pending' },
        headers: targetId ? { 'X-Workspace-Id': targetId } : undefined,
      });
      const count = Number(data?.pendingCount || 0);
      setPendingReviewCount(count);
      return count;
    } catch {
      return 0;
    }
  }, [isAuthenticated]);

  const refreshWorkspaces = useCallback(async (preferredId = null) => {
    if (!isAuthenticated || !user?.userId) {
      setWorkspaces([]);
      setActiveWorkspace(null);
      setOwnerEntitlements(null);
      setPendingReviewCount(0);
      return null;
    }

    setLoading(true);
    try {
      const targetId = preferredId || getActiveWorkspaceId();
      const { data } = await apiClient.get('/api/workspaces', {
        headers: targetId ? { 'X-Workspace-Id': targetId } : undefined,
      });

      const list = Array.isArray(data?.workspaces) ? data.workspaces : [];
      const active = data?.activeWorkspace || list[0] || null;
      setWorkspaces(list);
      setActiveWorkspace(active);
      setOwnerEntitlements(data?.ownerEntitlements || null);
      setSchemaReady(data?.schemaReady !== false);

      if (active?.id) {
        setActiveWorkspaceId(active.id);
        void refreshReviewCount(active.id);
      }
      return active;
    } catch (err) {
      console.warn('[WorkspaceContext] Failed loading workspaces:', err?.message || err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.userId, refreshReviewCount]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setActiveWorkspaceId(null);
      setWorkspaces([]);
      setActiveWorkspace(null);
      setOwnerEntitlements(null);
      setPendingReviewCount(0);
      return;
    }
    void refreshWorkspaces();
  }, [authLoading, isAuthenticated, user?.userId, refreshWorkspaces]);

  const switchWorkspace = useCallback(async (workspaceId) => {
    if (!workspaceId) return null;
    setActiveWorkspaceId(workspaceId);
    const active = await refreshWorkspaces(workspaceId);
    await refreshAccounts?.();
    window.dispatchEvent(new CustomEvent('qp:workspace-changed', { detail: { workspaceId } }));
    return active;
  }, [refreshWorkspaces, refreshAccounts]);

  const createWorkspace = useCallback(async ({ name, color = '#ff5600', timezone = 'UTC' }) => {
    const { data } = await apiClient.post('/api/workspaces', { name, color, timezone });
    if (data?.workspace?.id) {
      await switchWorkspace(data.workspace.id);
    }
    return data?.workspace;
  }, [switchWorkspace]);

  const capabilities = useMemo(
    () => activeWorkspace?.capabilities || DEFAULT_CAPABILITIES,
    [activeWorkspace]
  );

  const value = useMemo(
    () => ({
      workspaces,
      activeWorkspace,
      activeWorkspaceId: activeWorkspace?.id || getActiveWorkspaceId() || null,
      capabilities,
      ownerEntitlements,
      pendingReviewCount,
      schemaReady,
      loading,
      refreshWorkspaces,
      refreshReviewCount,
      switchWorkspace,
      createWorkspace,
    }),
    [
      workspaces,
      activeWorkspace,
      capabilities,
      ownerEntitlements,
      pendingReviewCount,
      schemaReady,
      loading,
      refreshWorkspaces,
      refreshReviewCount,
      switchWorkspace,
      createWorkspace,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    return {
      workspaces: [],
      activeWorkspace: null,
      activeWorkspaceId: getActiveWorkspaceId() || null,
      capabilities: DEFAULT_CAPABILITIES,
      ownerEntitlements: null,
      pendingReviewCount: 0,
      schemaReady: true,
      loading: false,
      refreshWorkspaces: async () => null,
      refreshReviewCount: async () => 0,
      switchWorkspace: async () => null,
      createWorkspace: async () => null,
    };
  }
  return ctx;
}
