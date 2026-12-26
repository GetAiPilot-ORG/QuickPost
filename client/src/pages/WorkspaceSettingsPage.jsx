import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../utils/apiClient';
import { useWorkspace } from '../context/WorkspaceContext';

const ROLE_OPTIONS = [
  {
    value: 'admin',
    label: 'Admin',
    summary: 'Full workspace control, team billing seats, channel connections, publishing & client approvals.',
  },
  {
    value: 'editor',
    label: 'Editor',
    summary: 'Create, schedule, edit drafts, reply in inbox, manage automations, and connect social accounts.',
  },
  {
    value: 'approver',
    label: 'Client / Approver',
    summary: 'Review drafts submitted for sign-off, approve posts, or request revisions before publishing.',
  },
  {
    value: 'viewer',
    label: 'Viewer',
    summary: 'Read-only access to workspace feeds, queue, analytics, and history without publish rights.',
  },
];

const WORKSPACE_COLORS = [
  '#ff5600',
  '#111111',
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#db2777',
  '#d97706',
  '#0891b2',
];

const TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Australia/Sydney',
];

function formatShortDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function WorkspaceSettingsPage() {
  const navigate = useNavigate();
  const {
    activeWorkspace,
    activeWorkspaceId,
    capabilities,
    schemaReady,
    refreshWorkspaces,
    switchWorkspace,
    workspaces,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Detail state
  const [detail, setDetail] = useState({
    workspace: null,
    capabilities: null,
    seats: {
      used: 1,
      active_members: 1,
      pending_invitations: 0,
      limit: 1,
      plan: 'free',
      approval_workflow_enabled: false,
    },
    members: [],
    invitations: [],
    audit: [],
  });

  // General form state
  const [name, setName] = useState('');
  const [color, setColor] = useState('#ff5600');
  const [timezone, setTimezone] = useState('UTC');
  const [requireClientReview, setRequireClientReview] = useState(false);
  const [approverReviewOnly, setApproverReviewOnly] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [inviting, setInviting] = useState(false);
  const [lastInviteUrl, setLastInviteUrl] = useState('');
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canManage = Boolean(detail.capabilities?.can_manage_workspace ?? capabilities?.can_manage_workspace);
  const isOwner = Boolean(detail.capabilities?.is_owner ?? capabilities?.is_owner);
  const hasTeamOrReviewEnabled = Boolean(
    (detail.workspace && !detail.workspace.is_personal) ||
    detail.members.length > 1 ||
    detail.invitations.some((inv) => inv.lifecycle_status === 'pending' || inv.lifecycle_status === 'accepted') ||
    detail.workspace?.require_client_review ||
    detail.workspace?.approver_review_only
  );

  const fetchDetail = useCallback(async () => {
    if (!activeWorkspaceId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/members`);
      const data = res?.data || {};
      setDetail({
        workspace: data.workspace || activeWorkspace,
        capabilities: data.capabilities || capabilities,
        seats: data.seats || {
          used: 1,
          active_members: 1,
          pending_invitations: 0,
          limit: 1,
          plan: 'free',
          approval_workflow_enabled: false,
        },
        members: Array.isArray(data.members) ? data.members : [],
        invitations: Array.isArray(data.invitations) ? data.invitations : [],
        audit: Array.isArray(data.audit) ? data.audit : [],
      });
      const ws = data.workspace || activeWorkspace;
      if (ws) {
        setName(ws.name || '');
        setColor(ws.color || '#ff5600');
        setTimezone(ws.timezone || 'UTC');
        setRequireClientReview(Boolean(ws.require_client_review));
        setApproverReviewOnly(Boolean(ws.approver_review_only));
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to load workspace settings');
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, activeWorkspace, capabilities]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const handleSaveGeneral = async (e) => {
    e.preventDefault();
    if (!activeWorkspaceId || !canManage) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiClient.patch(`/api/workspaces/${encodeURIComponent(activeWorkspaceId)}`, {
        name: name.trim(),
        color,
        timezone,
        require_client_review: requireClientReview,
        approver_review_only: approverReviewOnly,
      });
      await refreshWorkspaces();
      await fetchDetail();
      setNotice('Workspace settings updated.');
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Could not update workspace settings');
    } finally {
      setSaving(false);
    }
  };

  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    if (!activeWorkspaceId || !canManage) return;
    setInviting(true);
    setError('');
    setNotice('');
    setLastInviteUrl('');
    setCopiedInviteUrl(false);
    try {
      const res = await apiClient.post(`/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/invitations`, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      const url = res?.data?.inviteUrl || '';
      setLastInviteUrl(url);
      setInviteEmail('');
      setNotice(
        res?.data?.emailSent === false
          ? 'Invitation created. Copy and share the invite link below.'
          : 'Invitation created and email queued.'
      );
      await fetchDetail();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Could not send invitation');
    } finally {
      setInviting(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!lastInviteUrl) return;
    try {
      await navigator.clipboard.writeText(lastInviteUrl);
      setCopiedInviteUrl(true);
      setTimeout(() => setCopiedInviteUrl(false), 2500);
    } catch {
      setNotice('Copy manually from the invite box.');
    }
  };

  const handleResendInvite = async (invitationId) => {
    if (!activeWorkspaceId) return;
    setBusyId(invitationId);
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post(
        `/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/invitations/${encodeURIComponent(invitationId)}/resend`
      );
      if (res?.data?.inviteUrl) {
        setLastInviteUrl(res.data.inviteUrl);
      }
      setNotice('Fresh invite link generated.');
      await fetchDetail();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to resend invite');
    } finally {
      setBusyId('');
    }
  };

  const handleRevokeInvite = async (invitationId) => {
    if (!activeWorkspaceId) return;
    setBusyId(invitationId);
    setError('');
    setNotice('');
    try {
      await apiClient.delete(
        `/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/invitations/${encodeURIComponent(invitationId)}`
      );
      setNotice('Invitation revoked.');
      await fetchDetail();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to revoke invite');
    } finally {
      setBusyId('');
    }
  };

  const handleMemberRoleChange = async (memberId, nextRole) => {
    if (!activeWorkspaceId) return;
    setBusyId(memberId);
    setError('');
    setNotice('');
    try {
      await apiClient.patch(
        `/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/members/${encodeURIComponent(memberId)}`,
        { role: nextRole }
      );
      setNotice('Member role updated.');
      await fetchDetail();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to update role');
    } finally {
      setBusyId('');
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!activeWorkspaceId) return;
    setBusyId(memberId);
    setError('');
    setNotice('');
    try {
      await apiClient.delete(
        `/api/workspaces/${encodeURIComponent(activeWorkspaceId)}/members/${encodeURIComponent(memberId)}`
      );
      setNotice('Member removed from workspace.');
      await fetchDetail();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to remove member');
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!activeWorkspaceId || !isOwner || detail.workspace?.is_personal) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.delete(`/api/workspaces/${encodeURIComponent(activeWorkspaceId)}`);
      const next = workspaces.find((w) => w.id !== activeWorkspaceId);
      await refreshWorkspaces();
      if (next?.id) {
        await switchWorkspace(next.id);
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to delete workspace');
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  const seatPct = detail.seats.limit > 0
    ? Math.min(100, Math.round((detail.seats.used / detail.seats.limit) * 100))
    : 100;

  return (
    <div className="min-h-full bg-[#f5f1ec] text-[#111111] px-6 py-7">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#d3cec6]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#ff5600] mb-1">
              Workspace & Team
            </p>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
              <span
                className="inline-block w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: color || '#ff5600' }}
              />
              <span>{detail.workspace?.name || activeWorkspace?.name || 'Workspace Settings'}</span>
            </h1>
            <p className="text-xs text-[#615c54] mt-1">
              {hasTeamOrReviewEnabled
                ? 'Manage workspace branding, client review gates, member roles, and team invitations.'
                : 'Manage workspace branding, timezone, and team invitations.'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#d3cec6] font-medium">
              Your role: <strong className="capitalize">{detail.capabilities?.role || capabilities?.role || 'admin'}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#d3cec6] font-medium">
              Seats: <strong>{detail.seats.used}</strong> / {detail.seats.limit}
            </span>
          </div>
        </div>

        {!schemaReady && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Workspace database tables are not applied yet. Run{' '}
            <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
              supabase/migrations/202612240001_workspaces_and_team.sql
            </code>{' '}
            in Supabase SQL Editor to persist multi-workspace isolation, invites, and reviews.
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            {notice}
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex items-center gap-2 border-b border-[#d3cec6]">
          {[
            { id: 'general', label: hasTeamOrReviewEnabled ? 'General & Review Rules' : 'General' },
            { id: 'members', label: `Members & Invites (${detail.members.length + detail.invitations.length})` },
            { id: 'audit', label: 'Access History' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#ff5600] text-[#111111]'
                    : 'border-transparent text-[#6f6960] hover:text-[#111111]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="mt-6 rounded-2xl border border-[#d3cec6] bg-white p-8 text-center text-sm text-[#6f6960]">
            Loading workspace settings...
          </div>
        ) : null}

        {!loading && activeTab === 'general' && (
          <form onSubmit={handleSaveGeneral} className="mt-6 space-y-6">
            <div className="rounded-2xl border border-[#d3cec6] bg-white p-6 space-y-5">
              <div>
                <h2 className="text-sm font-semibold">Workspace Identity</h2>
                <p className="text-xs text-[#6f6960] mt-0.5">
                  Each workspace isolates connected social accounts, queue, analytics, inbox, and AutoDM workflows.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#3b3732] mb-1.5">
                    Workspace Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    disabled={!canManage}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={80}
                    className="w-full rounded-xl border border-[#d3cec6] bg-[#faf8f5] px-3.5 py-2 text-sm focus:outline-none focus:border-[#111111] disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3b3732] mb-1.5">
                    Default Timezone
                  </label>
                  <select
                    value={timezone}
                    disabled={!canManage}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-xl border border-[#d3cec6] bg-[#faf8f5] px-3.5 py-2 text-sm focus:outline-none focus:border-[#111111] disabled:opacity-60"
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3b3732] mb-2">
                  Accent Dot Color
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {WORKSPACE_COLORS.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setColor(swatch)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                        color === swatch ? 'border-[#111111] scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: swatch }}
                      aria-label={`Select color ${swatch}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {hasTeamOrReviewEnabled && (
              <div className="rounded-2xl border border-[#d3cec6] bg-white p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold">Client Approval & Review Gate</h2>
                    <p className="text-xs text-[#6f6960] mt-0.5">
                      Control whether scheduled or immediate posts require sign-off from an Approver or Admin first.
                    </p>
                  </div>
                  {!detail.seats.approval_workflow_enabled && (
                    <Link
                      to="/dashboard/billing"
                      className="shrink-0 text-xs font-semibold text-[#ff5600] hover:underline"
                    >
                      Upgrade for Approvals →
                    </Link>
                  )}
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-[#e6e1d9] bg-[#faf8f5] p-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireClientReview}
                    disabled={!canManage || !detail.seats.approval_workflow_enabled}
                    onChange={(e) => setRequireClientReview(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#ff5600]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#111111]">
                      Require client approval before publishing
                    </p>
                    <p className="text-[11px] text-[#6f6960] mt-0.5">
                      Posts created or edited in this workspace stay blocked from publishing until approved in Review Inbox.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 rounded-xl border border-[#e6e1d9] bg-[#faf8f5] p-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={approverReviewOnly}
                    disabled={!canManage || !detail.seats.approval_workflow_enabled}
                    onChange={(e) => setApproverReviewOnly(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#ff5600]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#111111]">
                      Restrict Approvers to Review Inbox only
                    </p>
                    <p className="text-[11px] text-[#6f6960] mt-0.5">
                      Hides Inbox, AutoDM, InstaPilot, Analytics, and OAuth connection controls from client approvers.
                    </p>
                  </div>
                </label>
              </div>
            )}

            {canManage && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#111111] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#ff5600] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Workspace Settings'}
                </button>
              </div>
            )}

            {isOwner && detail.workspace && !detail.workspace.is_personal && (
              <div className="rounded-2xl border border-red-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-red-700">Delete Workspace</h2>
                  <p className="text-xs text-[#6f6960] mt-0.5">
                    Removes this workspace and its team memberships permanently. Connected tokens remain decoupled.
                  </p>
                </div>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="shrink-0 rounded-xl border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    Delete Workspace
                  </button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-[#d3cec6] px-3 py-2 text-xs font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDeleteWorkspace}
                      className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </form>
        )}

        {!loading && activeTab === 'members' && (
          <div className="mt-6 space-y-6">
            {/* Seat usage */}
            <div className="rounded-2xl border border-[#d3cec6] bg-white p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">Team Seat Allowance</h2>
                  <p className="text-xs text-[#6f6960] mt-0.5">
                    Plan <strong className="uppercase">{typeof detail.seats.plan === 'string' ? detail.seats.plan : (detail.seats.plan?.name || detail.seats.plan?.key || 'free')}</strong>: {detail.seats.active_members} active
                    {' · '}
                    {detail.seats.pending_invitations} pending invites ({detail.seats.used} of {detail.seats.limit} seats used)
                  </p>
                </div>
                {detail.seats.used >= detail.seats.limit && (
                  <Link
                    to="/dashboard/billing"
                    className="rounded-xl bg-[#ff5600] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    Upgrade Plan for More Seats
                  </Link>
                )}
              </div>
              <div className="mt-3 h-2 w-full rounded-full bg-[#ebe6de] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${seatPct}%`,
                    backgroundColor: detail.seats.used >= detail.seats.limit ? '#dc2626' : '#ff5600',
                  }}
                />
              </div>
            </div>

            {/* Invite form */}
            {canManage && (
              <form onSubmit={handleInviteSubmit} className="rounded-2xl border border-[#d3cec6] bg-white p-6 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold">Invite a Team Member or Client</h2>
                  <p className="text-xs text-[#6f6960] mt-0.5">
                    We generate a 7-day invitation link and attempt email delivery automatically.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@agency.com"
                    className="md:col-span-6 rounded-xl border border-[#d3cec6] bg-[#faf8f5] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#111111]"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="md:col-span-3 rounded-xl border border-[#d3cec6] bg-[#faf8f5] px-3 py-2.5 text-sm focus:outline-none focus:border-[#111111]"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={inviting || detail.seats.used >= detail.seats.limit}
                    className="md:col-span-3 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#ff5600] transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    {inviting ? 'Sending...' : 'Send Invite'}
                  </button>
                </div>

                <p className="text-[11px] text-[#6f6960]">
                  {ROLE_OPTIONS.find((r) => r.value === inviteRole)?.summary}
                </p>

                {lastInviteUrl && (
                  <div className="rounded-xl border border-[#d3cec6] bg-[#faf8f5] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#111111]">Direct Invite Link</p>
                      <p className="text-xs font-mono text-[#524d46] truncate">{lastInviteUrl}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="shrink-0 rounded-lg border border-[#111111] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedInviteUrl ? 'Copied!' : 'Copy Invite Link'}
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Active Members */}
            <div className="rounded-2xl border border-[#d3cec6] bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-[#ebe6de]">
                <h2 className="text-sm font-semibold">Workspace Members ({detail.members.length})</h2>
              </div>
              <div className="divide-y divide-[#ebe6de]">
                {detail.members.map((member) => {
                  const isRowOwner = Boolean(
                    member.is_owner ||
                      (detail.workspace?.owner_user_id && member.user_id === detail.workspace.owner_user_id)
                  );
                  const displayName = member.user?.name || member.user?.email || member.user_id;
                  return (
                    <div
                      key={member.id || member.user_id}
                      className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111111] truncate flex items-center gap-2">
                          <span>{displayName}</span>
                          {isRowOwner && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#111111] text-white">
                              Owner
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#6f6960] truncate">{member.user?.email || member.user_id}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canManage && !isRowOwner ? (
                          <>
                            <select
                              value={member.role}
                              disabled={busyId === member.id}
                              onChange={(e) => handleMemberRoleChange(member.id, e.target.value)}
                              className="rounded-lg border border-[#d3cec6] bg-[#faf8f5] px-2.5 py-1.5 text-xs font-medium"
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busyId === member.id}
                              onClick={() => handleRemoveMember(member.id)}
                              className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              Remove
                            </button>
                          </>
                        ) : (
                          <span className="text-xs font-semibold capitalize px-3 py-1 rounded-full bg-[#f5f1ec] border border-[#d3cec6]">
                            {member.role}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {detail.members.length === 0 && (
                  <p className="px-6 py-5 text-xs text-[#6f6960]">No members found.</p>
                )}
              </div>
            </div>

            {/* Pending Invitations */}
            <div className="rounded-2xl border border-[#d3cec6] bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-[#ebe6de]">
                <h2 className="text-sm font-semibold">Pending Invitations ({detail.invitations.length})</h2>
              </div>
              <div className="divide-y divide-[#ebe6de]">
                {detail.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111111] truncate">{inv.email}</p>
                      <p className="text-xs text-[#6f6960]">
                        Role: <strong className="capitalize">{inv.role}</strong> · Expires{' '}
                        {formatShortDate(inv.expires_at)}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleResendInvite(inv.id)}
                          className="rounded-lg border border-[#d3cec6] px-3 py-1.5 text-xs font-medium hover:bg-[#f5f1ec] cursor-pointer"
                        >
                          New Link
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleRevokeInvite(inv.id)}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {detail.invitations.length === 0 && (
                  <p className="px-6 py-5 text-xs text-[#6f6960]">No pending invitations.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === 'audit' && (
          <div className="mt-6 rounded-2xl border border-[#d3cec6] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#ebe6de]">
              <h2 className="text-sm font-semibold">Recent Workspace Events</h2>
            </div>
            <div className="divide-y divide-[#ebe6de]">
              {detail.audit.map((ev) => {
                const payload = ev.metadata || ev.detail;
                return (
                  <div key={ev.id} className="px-6 py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-[#111111]">
                        {ev.event_type}
                        {ev.target_email ? ` · ${ev.target_email}` : ''}
                        {ev.target_role ? ` (${ev.target_role})` : ''}
                      </p>
                      {payload && Object.keys(payload).length > 0 && (
                        <p className="text-[11px] text-[#6f6960] font-mono mt-0.5">
                          {JSON.stringify(payload)}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[#6f6960]">{formatShortDate(ev.created_at)}</span>
                  </div>
                );
              })}
              {detail.audit.length === 0 && (
                <p className="px-6 py-6 text-xs text-[#6f6960]">No recorded workspace events yet.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
