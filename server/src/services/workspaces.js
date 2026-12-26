import crypto from 'crypto';
import supabase from './supabase.js';
import { getEntitlements } from './entitlements.js';
import { supermailbox } from './supermailbox.js';

export const WORKSPACE_ROLES = ['admin', 'editor', 'approver', 'viewer'];
const INVITE_TTL_DAYS = 7;

export function isMissingWorkspaceSchemaError(error) {
  const msg = String(error?.message || error || '');
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    /relation .*workspaces.* does not exist/i.test(msg) ||
    /could not find the table .*workspaces/i.test(msg)
  );
}

export function computeWorkspaceCapabilities(role = 'admin', workspace = {}) {
  const normalizedRole = WORKSPACE_ROLES.includes(role) ? role : 'viewer';
  const reviewOnlyAccess =
    normalizedRole === 'approver' && Boolean(workspace?.approver_review_only);
  const canEdit = normalizedRole === 'admin' || normalizedRole === 'editor';
  const canManageWorkspace = normalizedRole === 'admin';
  const canConnect =
    !reviewOnlyAccess &&
    (normalizedRole === 'admin' ||
      normalizedRole === 'editor' ||
      normalizedRole === 'approver');
  const canApprove = normalizedRole === 'approver' || normalizedRole === 'admin';

  return {
    role: normalizedRole,
    can_edit: canEdit,
    can_manage_workspace: canManageWorkspace,
    can_connect: canConnect,
    can_approve: canApprove,
    review_only_access: reviewOnlyAccess,
  };
}

function withOwnerCapability(capabilities, workspace, actorUserId) {
  return {
    ...capabilities,
    is_owner: Boolean(
      actorUserId &&
      workspace?.owner_user_id &&
      String(workspace.owner_user_id) === String(actorUserId)
    ),
  };
}

function fallbackWorkspaceContext(user) {
  const workspace = {
    id: null,
    name: `${user.name || user.email?.split('@')[0] || 'Personal'} Workspace`,
    owner_user_id: user.userId,
    color: '#ff5600',
    timezone: 'UTC',
    require_client_review: false,
    approver_review_only: false,
    is_personal: true,
  };
  return {
    schemaReady: false,
    workspace,
    membership: { role: 'admin', status: 'active' },
    capabilities: withOwnerCapability(computeWorkspaceCapabilities('admin', {}), workspace, user?.userId),
  };
}

function hashInviteToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function generateInviteToken() {
  return `op_inv_${crypto.randomBytes(24).toString('base64url')}`;
}

function buildInviteUrl(token) {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${clientUrl}/invite?token=${encodeURIComponent(token)}`;
}

async function logWorkspaceAudit({
  workspaceId,
  actorUserId,
  eventType,
  targetEmail = null,
  targetRole = null,
  metadata = {},
}) {
  try {
    await supabase.from('workspace_audit_events').insert([
      {
        workspace_id: workspaceId,
        actor_user_id: actorUserId || null,
        event_type: eventType,
        target_email: targetEmail,
        target_role: targetRole,
        metadata,
      },
    ]);
  } catch (err) {
    console.warn('⚠️ [WORKSPACE] Audit log skipped:', err?.message);
  }
}

export async function getWorkspaceOwnerEntitlements(workspace) {
  const ownerId = workspace?.owner_user_id;
  if (!ownerId) {
    return getEntitlements(null, null, null);
  }

  let email = null;
  try {
    const { data } = await supabase
      .from('users')
      .select('email')
      .eq('id', ownerId)
      .maybeSingle();
    email = data?.email || null;
  } catch {}

  return getEntitlements(ownerId, email, null);
}

async function backfillLegacyRowsForWorkspace(userId, workspaceId) {
  if (!userId || !workspaceId) return;
  const tables = [
    'social_tokens',
    'instagram_accounts',
    'broadcasts',
    'automations',
    'contacts',
    'inbox_conversations',
    'inbox_messages',
    'inbox_sync_state',
  ];

  await Promise.allSettled(
    tables.map((table) =>
      supabase
        .from(table)
        .update({ workspace_id: workspaceId })
        .eq('user_id', userId)
        .is('workspace_id', null)
    )
  );
}

export async function ensurePersonalWorkspace(user) {
  const userId = user?.userId;
  if (!userId) return fallbackWorkspaceContext(user || {});

  const { data: existingPersonal, error: existingErr } = await supabase
    .from('workspaces')
    .select('*')
    .eq('owner_user_id', userId)
    .eq('is_personal', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existingErr) {
    if (isMissingWorkspaceSchemaError(existingErr)) {
      return fallbackWorkspaceContext(user);
    }
    throw existingErr;
  }

  let workspace = existingPersonal;
  if (!workspace) {
    const baseName = user.name || user.email?.split('@')[0] || 'Personal';
    const { data: created, error: createErr } = await supabase
      .from('workspaces')
      .insert([
        {
          name: `${baseName} Workspace`,
          owner_user_id: userId,
          is_personal: true,
        },
      ])
      .select('*')
      .single();

    if (createErr) throw createErr;
    workspace = created;
  }

  await supabase
    .from('workspace_members')
    .upsert(
      [
        {
          workspace_id: workspace.id,
          user_id: userId,
          role: 'admin',
          status: 'active',
        },
      ],
      { onConflict: 'workspace_id,user_id' }
    );

  // Best-effort backfill of any unattached legacy rows for this owner
  void backfillLegacyRowsForWorkspace(userId, workspace.id);

  return {
    schemaReady: true,
    workspace,
    membership: { role: 'admin', status: 'active' },
    capabilities: computeWorkspaceCapabilities('admin', workspace),
  };
}

export async function listUserWorkspaces(user) {
  const personal = await ensurePersonalWorkspace(user);
  if (!personal.schemaReady) {
    return [
      {
        ...personal.workspace,
        role: personal.membership.role,
        status: personal.membership.status,
        capabilities: personal.capabilities,
      },
    ];
  }

  const { data: rows, error } = await supabase
    .from('workspace_members')
    .select('role, status, workspace:workspaces(*)')
    .eq('user_id', user.userId)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingWorkspaceSchemaError(error)) {
      return [
        {
          ...personal.workspace,
          role: 'admin',
          status: 'active',
          capabilities: personal.capabilities,
        },
      ];
    }
    throw error;
  }

  const validRows = (rows || []).filter((row) => row.workspace);
  const wsIds = validRows.map((r) => r.workspace.id).filter(Boolean);
  const memberCountByWs = new Map();
  if (wsIds.length > 0) {
    const { data: allMembers } = await supabase
      .from('workspace_members')
      .select('workspace_id')
      .in('workspace_id', wsIds)
      .eq('status', 'active');
    for (const m of allMembers || []) {
      memberCountByWs.set(m.workspace_id, (memberCountByWs.get(m.workspace_id) || 0) + 1);
    }
  }

  return validRows.map((row) => ({
    ...row.workspace,
    role: row.role,
    status: row.status,
    member_count: memberCountByWs.get(row.workspace.id) || 1,
    capabilities: withOwnerCapability(
      computeWorkspaceCapabilities(row.role, row.workspace),
      row.workspace,
      user.userId
    ),
  }));
}

export async function resolveWorkspaceContext(user, requestedWorkspaceId = null) {
  try {
    const workspaces = await listUserWorkspaces(user);
    const requested = requestedWorkspaceId ? String(requestedWorkspaceId).trim() : null;
    const match =
      (requested && workspaces.find((ws) => String(ws.id) === requested)) ||
      workspaces.find((ws) => ws.is_personal) ||
      workspaces[0];

    if (!match) {
      return fallbackWorkspaceContext(user);
    }

    return {
      schemaReady: Boolean(match.id),
      workspace: match,
      membership: { role: match.role || 'admin', status: match.status || 'active' },
      capabilities:
        match.capabilities || computeWorkspaceCapabilities(match.role || 'admin', match),
    };
  } catch (err) {
    if (isMissingWorkspaceSchemaError(err)) {
      return fallbackWorkspaceContext(user);
    }
    console.warn('⚠️ [WORKSPACE] Falling back after resolution error:', err?.message);
    return fallbackWorkspaceContext(user);
  }
}

export async function createWorkspace(user, { name, color = '#ff5600', timezone = 'UTC' }) {
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.length > 100) {
    const err = new Error('Workspace name must be between 1 and 100 characters');
    err.statusCode = 400;
    throw err;
  }

  const { data: workspace, error } = await supabase
    .from('workspaces')
    .insert([
      {
        name: cleanName,
        owner_user_id: user.userId,
        color: /^#[0-9a-f]{6}$/i.test(String(color || '')) ? color : '#ff5600',
        timezone: String(timezone || 'UTC').slice(0, 64),
        is_personal: false,
      },
    ])
    .select('*')
    .single();

  if (error) throw error;

  const { error: memberErr } = await supabase.from('workspace_members').insert([
    {
      workspace_id: workspace.id,
      user_id: user.userId,
      role: 'admin',
      status: 'active',
    },
  ]);

  if (memberErr) throw memberErr;

  await logWorkspaceAudit({
    workspaceId: workspace.id,
    actorUserId: user.userId,
    eventType: 'workspace_created',
    metadata: { name: workspace.name },
  });

  return {
    ...workspace,
    role: 'admin',
    status: 'active',
    capabilities: withOwnerCapability(
      computeWorkspaceCapabilities('admin', workspace),
      workspace,
      user.userId
    ),
  };
}

export async function updateWorkspace(user, workspaceId, patch = {}) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady || String(ctx.workspace.id) !== String(workspaceId)) {
    const err = new Error('Workspace not found');
    err.statusCode = 404;
    throw err;
  }
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can update workspace settings');
    err.statusCode = 403;
    throw err;
  }

  const updates = {};
  if (patch.name !== undefined) {
    const cleanName = String(patch.name || '').trim();
    if (!cleanName || cleanName.length > 100) {
      const err = new Error('Workspace name must be between 1 and 100 characters');
      err.statusCode = 400;
      throw err;
    }
    updates.name = cleanName;
  }
  if (patch.color !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(String(patch.color || ''))) {
      const err = new Error('Workspace color must be a valid hex code like #ff5600');
      err.statusCode = 400;
      throw err;
    }
    updates.color = patch.color;
  }
  if (patch.timezone !== undefined) {
    updates.timezone = String(patch.timezone || 'UTC').slice(0, 64);
  }
  if (patch.require_client_review !== undefined) {
    const enabling = Boolean(patch.require_client_review);
    if (enabling) {
      const ownerEntitlements = await getWorkspaceOwnerEntitlements(ctx.workspace);
      if (!ownerEntitlements.features?.approval_workflow) {
        const err = new Error('Client approval workflows require the Growth, GAP Core, or Enterprise plan');
        err.statusCode = 403;
        err.code = 'FEATURE_NOT_INCLUDED';
        throw err;
      }
    }
    updates.require_client_review = enabling;
  }
  if (patch.approver_review_only !== undefined) {
    updates.approver_review_only = Boolean(patch.approver_review_only);
  }

  if (Object.keys(updates).length === 0) {
    return ctx.workspace;
  }

  const { data: updated, error } = await supabase
    .from('workspaces')
    .update(updates)
    .eq('id', workspaceId)
    .select('*')
    .single();

  if (error) throw error;

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'workspace_settings_updated',
    metadata: updates,
  });

  return {
    ...updated,
    role: ctx.membership.role,
    status: ctx.membership.status,
    capabilities: withOwnerCapability(
      computeWorkspaceCapabilities(ctx.membership.role, updated),
      updated,
      user.userId
    ),
  };
}

export async function deleteWorkspace(user, workspaceId) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady || String(ctx.workspace.id) !== String(workspaceId)) {
    const err = new Error('Workspace not found');
    err.statusCode = 404;
    throw err;
  }
  if (ctx.workspace.is_personal) {
    const err = new Error('Your default personal workspace cannot be deleted');
    err.statusCode = 400;
    throw err;
  }
  if (String(ctx.workspace.owner_user_id) !== String(user.userId)) {
    const err = new Error('Only the workspace owner can delete this workspace');
    err.statusCode = 403;
    throw err;
  }

  const { error } = await supabase.from('workspaces').delete().eq('id', workspaceId);
  if (error) throw error;
  return { deleted: true, workspaceId };
}

export async function getWorkspaceTeam(user, workspaceId) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady || String(ctx.workspace.id) !== String(workspaceId)) {
    const err = new Error('Workspace not found');
    err.statusCode = 404;
    throw err;
  }
  if (ctx.capabilities.review_only_access) {
    const err = new Error('Members list is not available in review-only mode');
    err.statusCode = 403;
    throw err;
  }

  const [{ data: members, error: membersErr }, { data: invitations, error: invErr }, { data: audit, error: auditErr }, ownerEntitlements] =
    await Promise.all([
      supabase
        .from('workspace_members')
        .select('id, user_id, role, status, created_at, user:users(id, email, name, profile_picture)')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true }),
      ctx.capabilities.can_manage_workspace
        ? supabase
            .from('workspace_invitations')
            .select('id, email, role, expires_at, accepted_at, revoked_at, created_at')
            .eq('workspace_id', workspaceId)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      ctx.capabilities.can_manage_workspace
        ? supabase
            .from('workspace_audit_events')
            .select('id, event_type, target_email, target_role, metadata, created_at, actor:users!workspace_audit_events_actor_user_id_fkey(email, name)')
            .eq('workspace_id', workspaceId)
            .order('created_at', { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [], error: null }),
      getWorkspaceOwnerEntitlements(ctx.workspace),
    ]);

  if (membersErr) throw membersErr;
  if (invErr) throw invErr;
  if (auditErr) throw auditErr;

  const activeMembers = (members || []).filter((m) => m.status === 'active').length;
  const now = Date.now();
  const pendingInvitations = (invitations || []).filter(
    (inv) => !inv.accepted_at && !inv.revoked_at && new Date(inv.expires_at).getTime() > now
  ).length;

  return {
    workspace: ctx.workspace,
    capabilities: ctx.capabilities,
    seats: {
      used: activeMembers + pendingInvitations,
      active_members: activeMembers,
      pending_invitations: pendingInvitations,
      limit: ownerEntitlements.limits?.team_members ?? 1,
      plan: ownerEntitlements.plan,
      approval_workflow_enabled: Boolean(ownerEntitlements.features?.approval_workflow),
    },
    members: (members || []).map((member) => ({
      ...member,
      is_owner: Boolean(
        ctx.workspace?.owner_user_id &&
        String(member.user_id) === String(ctx.workspace.owner_user_id)
      ),
    })),
    invitations: (invitations || []).map((inv) => ({
      ...inv,
      lifecycle_status: inv.accepted_at
        ? 'accepted'
        : inv.revoked_at
          ? 'revoked'
          : new Date(inv.expires_at).getTime() <= now
            ? 'expired'
            : 'pending',
    })),
    audit: audit || [],
  };
}

export async function inviteWorkspaceMember(user, workspaceId, { email, role = 'editor' }) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady || String(ctx.workspace.id) !== String(workspaceId)) {
    const err = new Error('Workspace not found');
    err.statusCode = 404;
    throw err;
  }
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can invite members');
    err.statusCode = 403;
    throw err;
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    const err = new Error('Enter a valid email address');
    err.statusCode = 400;
    throw err;
  }

  const targetRole = WORKSPACE_ROLES.includes(role) ? role : 'editor';
  const ownerEntitlements = await getWorkspaceOwnerEntitlements(ctx.workspace);
  const seatLimit = ownerEntitlements.limits?.team_members ?? 1;

  const [{ data: existingMembers }, { data: existingInvites }] = await Promise.all([
    supabase
      .from('workspace_members')
      .select('id, status, user:users(email)')
      .eq('workspace_id', workspaceId),
    supabase
      .from('workspace_invitations')
      .select('id, email, accepted_at, revoked_at, expires_at')
      .eq('workspace_id', workspaceId),
  ]);

  const alreadyMember = (existingMembers || []).some(
    (m) => m.status === 'active' && m.user?.email?.toLowerCase() === normalizedEmail
  );
  if (alreadyMember) {
    const err = new Error('This user is already an active member of the workspace');
    err.statusCode = 409;
    throw err;
  }

  const now = Date.now();
  const activeCount = (existingMembers || []).filter((m) => m.status === 'active').length;
  const pendingCount = (existingInvites || []).filter(
    (inv) => !inv.accepted_at && !inv.revoked_at && new Date(inv.expires_at).getTime() > now
  ).length;

  if (Number.isFinite(seatLimit) && activeCount + pendingCount >= seatLimit) {
    const err = new Error(
      `Your plan allows up to ${seatLimit} team seat${seatLimit === 1 ? '' : 's'}. Upgrade to Growth or GAP Core to invite teammates.`
    );
    err.statusCode = 403;
    err.code = 'PLAN_LIMIT_REACHED';
    throw err;
  }

  const duplicatePending = (existingInvites || []).find(
    (inv) =>
      inv.email.toLowerCase() === normalizedEmail &&
      !inv.accepted_at &&
      !inv.revoked_at &&
      new Date(inv.expires_at).getTime() > now
  );
  if (duplicatePending) {
    const err = new Error('An active invitation for this email already exists. Use Resend to generate a fresh link.');
    err.statusCode = 409;
    throw err;
  }

  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const expiresAt = new Date(now + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: invitation, error } = await supabase
    .from('workspace_invitations')
    .insert([
      {
        workspace_id: workspaceId,
        email: normalizedEmail,
        role: targetRole,
        invited_by_user_id: user.userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    ])
    .select('id, email, role, expires_at, created_at')
    .single();

  if (error) throw error;

  const inviteUrl = buildInviteUrl(token);

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'invitation_created',
    targetEmail: normalizedEmail,
    targetRole,
  });

  // Best-effort email delivery via SupermailBox if configured
  supermailbox
    .sendEmail({
      to: normalizedEmail,
      templateKey: 'workspace_invitation',
      variables: {
        workspace_name: ctx.workspace.name,
        role: targetRole,
        invite_url: inviteUrl,
        invited_by: user.name || user.email,
      },
    })
    .catch(() => {});

  return {
    invitation: { ...invitation, lifecycle_status: 'pending' },
    inviteUrl,
  };
}

export async function resendWorkspaceInvitation(user, workspaceId, invitationId) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady || String(ctx.workspace.id) !== String(workspaceId)) {
    const err = new Error('Workspace not found');
    err.statusCode = 404;
    throw err;
  }
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can resend invitations');
    err.statusCode = 403;
    throw err;
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('workspace_invitations')
    .select('*')
    .eq('id', invitationId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!existing || existing.accepted_at || existing.revoked_at) {
    const err = new Error('Pending invitation not found');
    err.statusCode = 404;
    throw err;
  }

  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: updated, error } = await supabase
    .from('workspace_invitations')
    .update({ token_hash: tokenHash, expires_at: expiresAt })
    .eq('id', invitationId)
    .select('id, email, role, expires_at, created_at')
    .single();

  if (error) throw error;

  const inviteUrl = buildInviteUrl(token);
  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'invitation_resent',
    targetEmail: updated.email,
    targetRole: updated.role,
  });

  return {
    invitation: { ...updated, lifecycle_status: 'pending' },
    inviteUrl,
  };
}

export async function revokeWorkspaceInvitation(user, workspaceId, invitationId) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can revoke invitations');
    err.statusCode = 403;
    throw err;
  }

  const { data: updated, error } = await supabase
    .from('workspace_invitations')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', invitationId)
    .eq('workspace_id', workspaceId)
    .is('accepted_at', null)
    .select('id, email, role')
    .maybeSingle();

  if (error) throw error;
  if (!updated) {
    const err = new Error('Invitation not found');
    err.statusCode = 404;
    throw err;
  }

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'invitation_revoked',
    targetEmail: updated.email,
    targetRole: updated.role,
  });

  return { revoked: true };
}

export async function updateWorkspaceMember(user, workspaceId, memberId, { role, status }) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can manage members');
    err.statusCode = 403;
    throw err;
  }

  const { data: members, error: listErr } = await supabase
    .from('workspace_members')
    .select('id, user_id, role, status, user:users(email)')
    .eq('workspace_id', workspaceId);

  if (listErr) throw listErr;
  const target = (members || []).find((m) => String(m.id) === String(memberId));
  if (!target) {
    const err = new Error('Workspace member not found');
    err.statusCode = 404;
    throw err;
  }

  const nextRole = role !== undefined ? (WORKSPACE_ROLES.includes(role) ? role : null) : target.role;
  if (!nextRole) {
    const err = new Error('Invalid workspace role');
    err.statusCode = 400;
    throw err;
  }
  const nextStatus = status !== undefined ? (['active', 'inactive'].includes(status) ? status : null) : target.status;
  if (!nextStatus) {
    const err = new Error('Invalid member status');
    err.statusCode = 400;
    throw err;
  }

  const remainingActiveAdmins = (members || []).filter(
    (m) => m.id !== target.id && m.role === 'admin' && m.status === 'active'
  );
  if (target.role === 'admin' && target.status === 'active' && (nextRole !== 'admin' || nextStatus !== 'active') && remainingActiveAdmins.length === 0) {
    const err = new Error('Make someone else an admin before changing or disabling the last active admin');
    err.statusCode = 409;
    throw err;
  }

  const { data: updated, error } = await supabase
    .from('workspace_members')
    .update({ role: nextRole, status: nextStatus })
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
    .select('id, user_id, role, status')
    .single();

  if (error) throw error;

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'member_updated',
    targetEmail: target.user?.email || null,
    targetRole: nextRole,
    metadata: { status: nextStatus },
  });

  return updated;
}

export async function removeWorkspaceMember(user, workspaceId, memberId) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.capabilities.can_manage_workspace) {
    const err = new Error('Only workspace admins can remove members');
    err.statusCode = 403;
    throw err;
  }

  const { data: members, error: listErr } = await supabase
    .from('workspace_members')
    .select('id, user_id, role, status, user:users(email)')
    .eq('workspace_id', workspaceId);

  if (listErr) throw listErr;
  const target = (members || []).find((m) => String(m.id) === String(memberId));
  if (!target) {
    const err = new Error('Workspace member not found');
    err.statusCode = 404;
    throw err;
  }

  if (String(target.user_id) === String(ctx.workspace.owner_user_id)) {
    const err = new Error('The workspace owner cannot be removed');
    err.statusCode = 409;
    throw err;
  }

  const remainingAdmins = (members || []).filter(
    (m) => m.id !== target.id && m.role === 'admin' && m.status === 'active'
  );
  if (target.role === 'admin' && remainingAdmins.length === 0) {
    const err = new Error('Make someone else an admin before removing the last admin');
    err.statusCode = 409;
    throw err;
  }

  const { error } = await supabase
    .from('workspace_members')
    .delete()
    .eq('id', memberId)
    .eq('workspace_id', workspaceId);

  if (error) throw error;

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'member_removed',
    targetEmail: target.user?.email || null,
    targetRole: target.role,
  });

  return { removed: true };
}

export async function previewInvitation(token) {
  if (!token) {
    const err = new Error('Missing invitation token');
    err.statusCode = 400;
    throw err;
  }
  const tokenHash = hashInviteToken(token);
  const { data: inv, error } = await supabase
    .from('workspace_invitations')
    .select('id, email, role, expires_at, accepted_at, revoked_at, workspace:workspaces(id, name, color)')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) throw error;
  if (!inv) {
    const err = new Error('Invitation link is invalid or was rotated');
    err.statusCode = 404;
    throw err;
  }

  const expired = new Date(inv.expires_at).getTime() <= Date.now();
  return {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    workspace: inv.workspace,
    expires_at: inv.expires_at,
    accepted: Boolean(inv.accepted_at),
    revoked: Boolean(inv.revoked_at),
    expired,
    valid: !inv.accepted_at && !inv.revoked_at && !expired,
  };
}

export async function acceptInvitation(user, token) {
  if (!token) {
    const err = new Error('Missing invitation token');
    err.statusCode = 400;
    throw err;
  }
  const tokenHash = hashInviteToken(token);
  const { data: inv, error } = await supabase
    .from('workspace_invitations')
    .select('*, workspace:workspaces(*)')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) throw error;
  if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at).getTime() <= Date.now()) {
    const err = new Error('This invitation is expired, revoked, or already used. Ask a workspace admin for a new invite.');
    err.statusCode = 409;
    throw err;
  }

  if (inv.email && user.email && inv.email.toLowerCase() !== String(user.email).toLowerCase()) {
    const err = new Error(`This invitation was sent to ${inv.email}. Sign in with that email to join.`);
    err.statusCode = 403;
    throw err;
  }

  const { error: memberErr } = await supabase
    .from('workspace_members')
    .upsert(
      [
        {
          workspace_id: inv.workspace_id,
          user_id: user.userId,
          role: inv.role,
          status: 'active',
        },
      ],
      { onConflict: 'workspace_id,user_id' }
    );

  if (memberErr) throw memberErr;

  const { error: invUpdateErr } = await supabase
    .from('workspace_invitations')
    .update({
      accepted_by_user_id: user.userId,
      accepted_at: new Date().toISOString(),
    })
    .eq('id', inv.id);

  if (invUpdateErr) throw invUpdateErr;

  await logWorkspaceAudit({
    workspaceId: inv.workspace_id,
    actorUserId: user.userId,
    eventType: 'invitation_accepted',
    targetEmail: user.email,
    targetRole: inv.role,
  });

  return {
    joined: true,
    workspace: {
      ...inv.workspace,
      role: inv.role,
      status: 'active',
      capabilities: computeWorkspaceCapabilities(inv.role, inv.workspace),
    },
  };
}

// ---------------------------------------------------------------------------
// Client Review / Approval Workflow
// ---------------------------------------------------------------------------

export async function listWorkspaceReviews(user, workspaceId, { status = null } = {}) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady) {
    return { reviews: [], pendingCount: 0 };
  }

  let query = supabase
    .from('broadcast_reviews')
    .select(`
      *,
      broadcast:broadcasts(id, caption, media_type, media_url, media_urls, thumbnail_url, selected_channels, scheduled_for, status, approval_status, review_version, platform_data, created_at),
      requester:users!broadcast_reviews_requested_by_user_id_fkey(id, email, name),
      reviewer:users!broadcast_reviews_reviewer_user_id_fkey(id, email, name),
      decider:users!broadcast_reviews_decided_by_user_id_fkey(id, email, name)
    `)
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (status && ['pending', 'approved', 'changes_requested', 'cancelled'].includes(status)) {
    query = query.eq('status', status);
  }

  if (ctx.capabilities.review_only_access) {
    query = query.or(`reviewer_user_id.eq.${user.userId},reviewer_user_id.is.null`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const reviews = data || [];
  const pendingCount = reviews.filter((r) => r.status === 'pending').length;

  return { reviews, pendingCount };
}

export async function requestBroadcastReview(
  user,
  workspaceId,
  broadcastId,
  { reviewerUserId = null, note = '' } = {}
) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady) {
    const err = new Error('Workspace migration is required for approvals');
    err.statusCode = 400;
    throw err;
  }
  if (!ctx.capabilities.can_edit) {
    const err = new Error('Only workspace admins and editors can submit posts for review');
    err.statusCode = 403;
    throw err;
  }

  const ownerEntitlements = await getWorkspaceOwnerEntitlements(ctx.workspace);
  if (!ownerEntitlements.features?.approval_workflow) {
    const err = new Error('Approval workflows require the Growth, GAP Core, or Enterprise plan');
    err.statusCode = 403;
    err.code = 'FEATURE_NOT_INCLUDED';
    throw err;
  }

  const { data: broadcast, error: bcErr } = await supabase
    .from('broadcasts')
    .select('*')
    .eq('id', broadcastId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (bcErr) throw bcErr;
  if (!broadcast) {
    const err = new Error('Post not found in this workspace');
    err.statusCode = 404;
    throw err;
  }

  if (reviewerUserId) {
    const { data: member } = await supabase
      .from('workspace_members')
      .select('id, role, status')
      .eq('workspace_id', workspaceId)
      .eq('user_id', reviewerUserId)
      .eq('status', 'active')
      .maybeSingle();
    if (!member || !['approver', 'admin'].includes(member.role)) {
      const err = new Error('Selected reviewer must be an active approver or admin in this workspace');
      err.statusCode = 400;
      throw err;
    }
  }

  // Cancel any older pending reviews for this post
  await supabase
    .from('broadcast_reviews')
    .update({ status: 'cancelled' })
    .eq('broadcast_id', broadcastId)
    .eq('status', 'pending');

  const nextVersion = Number(broadcast.review_version || 1);

  const { data: review, error: revErr } = await supabase
    .from('broadcast_reviews')
    .insert([
      {
        workspace_id: workspaceId,
        broadcast_id: broadcastId,
        requested_by_user_id: user.userId,
        reviewer_user_id: reviewerUserId || null,
        status: 'pending',
        request_note: String(note || '').trim() || null,
        version: nextVersion,
      },
    ])
    .select('*')
    .single();

  if (revErr) throw revErr;

  const { error: updateErr } = await supabase
    .from('broadcasts')
    .update({ approval_status: 'pending', updated_at: new Date().toISOString() })
    .eq('id', broadcastId);

  if (updateErr) throw updateErr;

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: 'review_requested',
    metadata: { broadcastId, reviewId: review.id, reviewerUserId: reviewerUserId || null },
  });

  return review;
}

export async function decideBroadcastReview(
  user,
  workspaceId,
  reviewId,
  { decision, feedback = '' }
) {
  const ctx = await resolveWorkspaceContext(user, workspaceId);
  if (!ctx.schemaReady) {
    const err = new Error('Workspace migration is required');
    err.statusCode = 400;
    throw err;
  }
  if (!ctx.capabilities.can_approve) {
    const err = new Error('Only workspace approvers or admins can decide reviews');
    err.statusCode = 403;
    throw err;
  }

  if (!['approved', 'changes_requested'].includes(decision)) {
    const err = new Error('Decision must be approved or changes_requested');
    err.statusCode = 400;
    throw err;
  }

  const cleanFeedback = String(feedback || '').trim();
  if (decision === 'changes_requested' && !cleanFeedback) {
    const err = new Error('Please add feedback explaining the requested changes');
    err.statusCode = 400;
    throw err;
  }

  const { data: review, error: revErr } = await supabase
    .from('broadcast_reviews')
    .select('*')
    .eq('id', reviewId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (revErr) throw revErr;
  if (!review) {
    const err = new Error('Review request not found');
    err.statusCode = 404;
    throw err;
  }
  if (review.status !== 'pending') {
    const err = new Error('This review has already been decided');
    err.statusCode = 409;
    throw err;
  }
  if (
    review.reviewer_user_id &&
    String(review.reviewer_user_id) !== String(user.userId) &&
    ctx.membership.role !== 'admin'
  ) {
    const err = new Error('This review is assigned to a different reviewer');
    err.statusCode = 403;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const { data: updatedReview, error: updRevErr } = await supabase
    .from('broadcast_reviews')
    .update({
      status: decision,
      feedback: cleanFeedback || null,
      decided_by_user_id: user.userId,
      decided_at: nowIso,
    })
    .eq('id', reviewId)
    .select('*')
    .single();

  if (updRevErr) throw updRevErr;

  const { error: updBcErr } = await supabase
    .from('broadcasts')
    .update({
      approval_status: decision,
      updated_at: nowIso,
    })
    .eq('id', review.broadcast_id);

  if (updBcErr) throw updBcErr;

  await logWorkspaceAudit({
    workspaceId,
    actorUserId: user.userId,
    eventType: decision === 'approved' ? 'review_approved' : 'review_changes_requested',
    metadata: { broadcastId: review.broadcast_id, reviewId, feedback: cleanFeedback || null },
  });

  return updatedReview;
}
