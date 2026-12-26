import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { computeWorkspaceCapabilities } from '../src/services/workspaces.js';
import {
  requireWorkspaceCapability,
  requireWorkspaceEditor,
  requireWorkspaceConnector,
  requireWorkspaceAdmin,
  requireWorkspaceApprover,
} from '../src/middleware/workspaceAuth.js';

function runMiddleware(middleware, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve({ nextCalled: false, statusCode: this.statusCode, body: payload });
      },
    };
    middleware(req, res, () => {
      resolve({ nextCalled: true, statusCode: 200, body: null });
    });
  });
}

test('computeWorkspaceCapabilities enforces OpenPost-style 4-role matrix', () => {
  const standardWs = { approver_review_only: false };
  const strictWs = { approver_review_only: true };

  assert.deepEqual(computeWorkspaceCapabilities('admin', standardWs), {
    role: 'admin',
    can_edit: true,
    can_manage_workspace: true,
    can_connect: true,
    can_approve: true,
    review_only_access: false,
  });

  assert.deepEqual(computeWorkspaceCapabilities('editor', standardWs), {
    role: 'editor',
    can_edit: true,
    can_manage_workspace: false,
    can_connect: true,
    can_approve: false,
    review_only_access: false,
  });

  assert.deepEqual(computeWorkspaceCapabilities('approver', standardWs), {
    role: 'approver',
    can_edit: false,
    can_manage_workspace: false,
    can_connect: true,
    can_approve: true,
    review_only_access: false,
  });

  assert.deepEqual(computeWorkspaceCapabilities('approver', strictWs), {
    role: 'approver',
    can_edit: false,
    can_manage_workspace: false,
    can_connect: false,
    can_approve: true,
    review_only_access: true,
  });

  assert.deepEqual(computeWorkspaceCapabilities('viewer', standardWs), {
    role: 'viewer',
    can_edit: false,
    can_manage_workspace: false,
    can_connect: false,
    can_approve: false,
    review_only_access: false,
  });
});

test('workspaceAuth middleware guards block unauthorized roles and allow valid roles', async () => {
  const viewerReq = { user: { capabilities: computeWorkspaceCapabilities('viewer', {}) } };
  const editorReq = { user: { capabilities: computeWorkspaceCapabilities('editor', {}) } };
  const strictApproverReq = {
    user: { capabilities: computeWorkspaceCapabilities('approver', { approver_review_only: true }) },
  };
  const adminReq = { user: { capabilities: computeWorkspaceCapabilities('admin', {}) } };

  const viewerEdit = await runMiddleware(requireWorkspaceEditor, viewerReq);
  assert.equal(viewerEdit.nextCalled, false);
  assert.equal(viewerEdit.statusCode, 403);
  assert.equal(viewerEdit.body.code, 'WORKSPACE_ROLE_FORBIDDEN');

  const editorEdit = await runMiddleware(requireWorkspaceEditor, editorReq);
  assert.equal(editorEdit.nextCalled, true);

  const editorAdmin = await runMiddleware(requireWorkspaceAdmin, editorReq);
  assert.equal(editorAdmin.nextCalled, false);
  assert.equal(editorAdmin.statusCode, 403);

  const approverApprove = await runMiddleware(requireWorkspaceApprover, strictApproverReq);
  assert.equal(approverApprove.nextCalled, true);

  const strictApproverConnect = await runMiddleware(requireWorkspaceConnector, strictApproverReq);
  assert.equal(strictApproverConnect.nextCalled, false);
  assert.equal(strictApproverConnect.statusCode, 403);

  const adminCustom = await runMiddleware(requireWorkspaceCapability('can_manage_workspace'), adminReq);
  assert.equal(adminCustom.nextCalled, true);
  assert.ok(express);
});
