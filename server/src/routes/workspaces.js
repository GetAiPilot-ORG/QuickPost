import express from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  acceptInvitation,
  createWorkspace,
  decideBroadcastReview,
  deleteWorkspace,
  getWorkspaceOwnerEntitlements,
  getWorkspaceTeam,
  inviteWorkspaceMember,
  listUserWorkspaces,
  listWorkspaceReviews,
  previewInvitation,
  removeWorkspaceMember,
  requestBroadcastReview,
  resendWorkspaceInvitation,
  resolveWorkspaceContext,
  revokeWorkspaceInvitation,
  updateWorkspace,
  updateWorkspaceMember,
} from '../services/workspaces.js';

const router = express.Router();

function handleWorkspaceError(res, error, fallback = 'Workspace request failed') {
  const status = error?.statusCode || 500;
  return res.status(status).json({
    success: false,
    error: error?.message || fallback,
    code: error?.code || undefined,
  });
}

// List all workspaces + active workspace context + owner entitlements
router.get('/workspaces', authenticateUser, async (req, res) => {
  try {
    const requestedId = req.headers['x-workspace-id'] || req.query.workspaceId || null;
    const [workspaces, current] = await Promise.all([
      listUserWorkspaces(req.user),
      resolveWorkspaceContext(req.user, requestedId),
    ]);
    const ownerEntitlements = await getWorkspaceOwnerEntitlements(current.workspace);

    res.json({
      success: true,
      schemaReady: current.schemaReady,
      workspaces,
      activeWorkspace: {
        ...current.workspace,
        role: current.membership.role,
        status: current.membership.status,
        capabilities: current.capabilities,
      },
      ownerEntitlements,
    });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to load workspaces');
  }
});

// Create a new workspace
router.post('/workspaces', authenticateUser, async (req, res) => {
  try {
    const workspace = await createWorkspace(req.user, req.body || {});
    res.status(201).json({ success: true, workspace });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to create workspace');
  }
});

// Update workspace settings (name, color, timezone, require_client_review, approver_review_only)
router.patch('/workspaces/:id', authenticateUser, async (req, res) => {
  try {
    const workspace = await updateWorkspace(req.user, req.params.id, req.body || {});
    res.json({ success: true, workspace });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to update workspace');
  }
});

// Delete non-personal workspace
router.delete('/workspaces/:id', authenticateUser, async (req, res) => {
  try {
    const result = await deleteWorkspace(req.user, req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to delete workspace');
  }
});

// List members, invitations, seat limits, and audit log
router.get('/workspaces/:id/members', authenticateUser, async (req, res) => {
  try {
    const team = await getWorkspaceTeam(req.user, req.params.id);
    res.json({ success: true, ...team });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to load workspace members');
  }
});

// Invite a teammate
router.post('/workspaces/:id/invitations', authenticateUser, async (req, res) => {
  try {
    const result = await inviteWorkspaceMember(req.user, req.params.id, req.body || {});
    res.status(201).json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to create workspace invitation');
  }
});

// Resend invitation (generates fresh invite link)
router.post('/workspaces/:id/invitations/:invitationId/resend', authenticateUser, async (req, res) => {
  try {
    const result = await resendWorkspaceInvitation(req.user, req.params.id, req.params.invitationId);
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to resend invitation');
  }
});

// Revoke invitation
router.delete('/workspaces/:id/invitations/:invitationId', authenticateUser, async (req, res) => {
  try {
    const result = await revokeWorkspaceInvitation(req.user, req.params.id, req.params.invitationId);
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to revoke invitation');
  }
});

// Update member role or status
router.patch('/workspaces/:id/members/:memberId', authenticateUser, async (req, res) => {
  try {
    const member = await updateWorkspaceMember(req.user, req.params.id, req.params.memberId, req.body || {});
    res.json({ success: true, member });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to update member');
  }
});

// Remove member
router.delete('/workspaces/:id/members/:memberId', authenticateUser, async (req, res) => {
  try {
    const result = await removeWorkspaceMember(req.user, req.params.id, req.params.memberId);
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to remove member');
  }
});

// Public preview of an invitation link
router.get('/invites/preview', async (req, res) => {
  try {
    const preview = await previewInvitation(req.query.token);
    res.json({ success: true, invitation: preview });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to load invitation');
  }
});

// Accept an invitation as authenticated user
router.post('/invites/accept', authenticateUser, async (req, res) => {
  try {
    const result = await acceptInvitation(req.user, req.body?.token || req.query.token);
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to accept invitation');
  }
});

// Client Review / Approval Inbox
router.get('/reviews', authenticateUser, async (req, res) => {
  try {
    const workspaceId = req.user.workspaceId;
    const result = await listWorkspaceReviews(req.user, workspaceId, {
      status: req.query.status || null,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to load reviews');
  }
});

router.post('/broadcasts/:id/request-review', authenticateUser, async (req, res) => {
  try {
    const review = await requestBroadcastReview(
      req.user,
      req.user.workspaceId,
      req.params.id,
      req.body || {}
    );
    res.status(201).json({ success: true, review });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to submit post for review');
  }
});

router.post('/reviews/:reviewId/approve', authenticateUser, async (req, res) => {
  try {
    const review = await decideBroadcastReview(
      req.user,
      req.user.workspaceId,
      req.params.reviewId,
      { decision: 'approved', feedback: req.body?.feedback || '' }
    );
    res.json({ success: true, review });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to approve post');
  }
});

router.post('/reviews/:reviewId/request-changes', authenticateUser, async (req, res) => {
  try {
    const review = await decideBroadcastReview(
      req.user,
      req.user.workspaceId,
      req.params.reviewId,
      { decision: 'changes_requested', feedback: req.body?.feedback || '' }
    );
    res.json({ success: true, review });
  } catch (error) {
    handleWorkspaceError(res, error, 'Failed to request changes');
  }
});

export default router;
