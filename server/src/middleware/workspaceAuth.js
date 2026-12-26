export function requireWorkspaceCapability(capability, message = null) {
  return (req, res, next) => {
    const caps = req.user?.capabilities;
    if (!caps || !caps[capability]) {
      return res.status(403).json({
        success: false,
        code: 'WORKSPACE_ROLE_FORBIDDEN',
        error:
          message ||
          `Your current workspace role (${caps?.role || 'viewer'}) does not allow this action.`,
      });
    }
    next();
  };
}

export const requireWorkspaceEditor = requireWorkspaceCapability(
  'can_edit',
  'Approvers and viewers cannot create, edit, or publish posts.'
);

export const requireWorkspaceConnector = requireWorkspaceCapability(
  'can_connect',
  'Your current workspace role cannot connect or disconnect social accounts.'
);

export const requireWorkspaceAdmin = requireWorkspaceCapability(
  'can_manage_workspace',
  'Only workspace admins can manage members or workspace settings.'
);

export const requireWorkspaceApprover = requireWorkspaceCapability(
  'can_approve',
  'Only workspace approvers or admins can review posts.'
);
