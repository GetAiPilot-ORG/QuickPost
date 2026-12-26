import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Users, ArrowRight, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import apiClient from '../utils/apiClient';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';

const ROLE_SUMMARIES = {
  admin: 'Full workspace control: publish posts, connect accounts, invite teammates, and configure approval rules.',
  editor: 'Create, schedule, and publish posts, manage AutoDM & Inbox, and submit drafts for client review.',
  approver: 'Review submitted posts in the Approval Inbox and connect client accounts without editing or publishing.',
  viewer: 'Read-only access to scheduled queue, post history, and analytics.',
};

export default function InviteAcceptPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { switchWorkspace } = useWorkspace();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPreview() {
      if (!token) {
        setError('Missing invitation token.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const { data } = await apiClient.get('/api/invites/preview', { params: { token } });
        if (active) setPreview(data?.invitation || null);
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.error || 'This invitation link is invalid or expired.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPreview();
    return () => {
      active = false;
    };
  }, [token]);

  const handleJoin = async () => {
    if (!token) return;
    setAccepting(true);
    setError('');
    try {
      const { data } = await apiClient.post('/api/invites/accept', { token });
      const joinedWorkspace = data?.workspace;
      if (joinedWorkspace?.id) {
        await switchWorkspace(joinedWorkspace.id);
      }
      localStorage.setItem('qp_onboarding_done', 'true');
      toast.success(`Joined ${joinedWorkspace?.name || 'workspace'}!`);
      if (joinedWorkspace?.role === 'approver') {
        navigate('/dashboard/review', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not accept this invitation.');
    } finally {
      setAccepting(false);
    }
  };

  const handleAuthRedirect = () => {
    if (token) {
      sessionStorage.setItem('qp_pending_invite_url', `/invite?token=${encodeURIComponent(token)}`);
    }
    navigate('/login');
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: 'var(--canvas, #f5f1ec)',
        color: 'var(--ink, #111111)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: '#ffffff',
          border: '1px solid #d3cec6',
          borderRadius: 16,
          padding: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: preview?.workspace?.color || '#ff5600',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Users size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7b7b78' }}>
              Workspace Invitation
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
              {preview?.workspace?.name ? `Join ${preview.workspace.name}` : 'Join Workspace'}
            </h1>
          </div>
        </div>

        {loading || authLoading ? (
          <p style={{ color: '#626260', fontSize: 14 }}>Checking invitation details…</p>
        ) : error ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: 12,
                borderRadius: 10,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: 13,
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate(isAuthenticated ? '/dashboard' : '/login')}
              style={{
                height: 40,
                borderRadius: 8,
                border: '1px solid #d3cec6',
                background: '#ffffff',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {isAuthenticated ? 'Go to Dashboard' : 'Go to Sign In'}
            </button>
          </div>
        ) : preview && !preview.valid ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: 13,
              }}
            >
              {preview.accepted
                ? 'This invitation has already been accepted.'
                : preview.revoked
                  ? 'This invitation was revoked by a workspace admin.'
                  : 'This invitation has expired. Ask a workspace admin for a new invite.'}
            </div>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              style={{
                height: 40,
                borderRadius: 8,
                border: 'none',
                background: '#111111',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Open Dashboard
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <div
              style={{
                padding: 14,
                borderRadius: 10,
                background: '#f5f1ec',
                border: '1px solid #e5e0d8',
                display: 'grid',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 13, color: '#626260' }}>
                Invited email: <strong style={{ color: '#111111' }}>{preview?.email}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#626260' }}>
                <ShieldCheck size={15} color="#ff5600" />
                Role: <strong style={{ color: '#111111', textTransform: 'capitalize' }}>{preview?.role}</strong>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#626260', lineHeight: 1.45 }}>
                {ROLE_SUMMARIES[preview?.role] || ROLE_SUMMARIES.editor}
              </p>
            </div>

            {isAuthenticated ? (
              <>
                {user?.email &&
                  preview?.email &&
                  user.email.toLowerCase() !== preview.email.toLowerCase() && (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: '#fff7ed',
                        border: '1px solid #fed7aa',
                        color: '#9a3412',
                        fontSize: 12.5,
                      }}
                    >
                      You are signed in as <strong>{user.email}</strong>, but this invite was sent to{' '}
                      <strong>{preview.email}</strong>. Sign in with {preview.email} to accept.
                    </div>
                  )}
                <button
                  type="button"
                  disabled={accepting}
                  onClick={handleJoin}
                  style={{
                    height: 42,
                    borderRadius: 8,
                    border: 'none',
                    background: '#111111',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: accepting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <CheckCircle2 size={16} />
                  {accepting ? 'Joining workspace…' : `Accept & Join ${preview?.workspace?.name || 'Workspace'}`}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleAuthRedirect}
                style={{
                  height: 42,
                  borderRadius: 8,
                  border: 'none',
                  background: '#ff5600',
                  color: '#ffffff',
                  fontWeight: 650,
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                Sign in or create account to join
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
