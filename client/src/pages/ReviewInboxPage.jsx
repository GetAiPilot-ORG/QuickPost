import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../utils/apiClient';
import { useWorkspace } from '../context/WorkspaceContext';

const STATUS_FILTERS = [
  { id: 'pending', label: 'Needs Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'changes_requested', label: 'Changes Requested' },
  { id: 'all', label: 'All' },
];

const STATUS_BADGE = {
  pending: { label: 'Awaiting Approval', cls: 'bg-amber-100 text-amber-900 border-amber-200' },
  approved: { label: 'Client Approved', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  changes_requested: { label: 'Changes Requested', cls: 'bg-rose-100 text-rose-900 border-rose-200' },
};

function formatDate(value) {
  if (!value) return 'Unscheduled';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Unscheduled';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ReviewInboxPage() {
  const { activeWorkspace, activeWorkspaceId, capabilities, refreshReviewCount } = useWorkspace();
  const [statusFilter, setStatusFilter] = useState('pending');
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [feedbackMap, setFeedbackMap] = useState({});
  const [busyId, setBusyId] = useState('');

  const canApprove = Boolean(capabilities?.can_approve);

  const loadReviews = useCallback(async () => {
    if (!activeWorkspaceId) {
      setReviews([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/api/reviews', {
        params: { status: statusFilter },
      });
      setReviews(Array.isArray(res?.data?.reviews) ? res.data.reviews : []);
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Could not load review inbox');
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, statusFilter]);

  useEffect(() => {
    loadReviews();
    const handleWorkspaceChanged = () => {
      loadReviews();
    };
    window.addEventListener('qp:workspace-changed', handleWorkspaceChanged);
    return () => window.removeEventListener('qp:workspace-changed', handleWorkspaceChanged);
  }, [loadReviews]);

  const handleApprove = async (reviewId) => {
    setBusyId(reviewId);
    setError('');
    setNotice('');
    try {
      await apiClient.post(`/api/reviews/${encodeURIComponent(reviewId)}/approve`, {
        feedback: (feedbackMap[reviewId] || '').trim() || undefined,
      });
      setNotice('Post approved for publishing.');
      await Promise.all([loadReviews(), refreshReviewCount()]);
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Approval failed');
    } finally {
      setBusyId('');
    }
  };

  const handleRequestChanges = async (reviewId) => {
    const feedback = (feedbackMap[reviewId] || '').trim();
    if (!feedback) {
      setError('Enter brief feedback describing what needs to change.');
      return;
    }
    setBusyId(reviewId);
    setError('');
    setNotice('');
    try {
      await apiClient.post(`/api/reviews/${encodeURIComponent(reviewId)}/request-changes`, {
        feedback,
      });
      setFeedbackMap((prev) => ({ ...prev, [reviewId]: '' }));
      setNotice('Revision note sent back to the creator.');
      await Promise.all([loadReviews(), refreshReviewCount()]);
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Could not request changes');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="min-h-full bg-[#f5f1ec] text-[#111111] px-6 py-7">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#d3cec6]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#ff5600] mb-1">
              Client Approval Workflow
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Review Inbox</h1>
            <p className="text-xs text-[#615c54] mt-1">
              Approve scheduled drafts or leave revision feedback for{' '}
              <strong>{activeWorkspace?.name || 'this workspace'}</strong>.
            </p>
          </div>
          {!capabilities?.review_only_access && (
            <Link
              to="/dashboard/queue"
              className="rounded-xl border border-[#d3cec6] bg-white px-4 py-2 text-xs font-semibold hover:border-[#111111]"
            >
              Open Scheduled Queue →
            </Link>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-white text-[#524d46] border-[#d3cec6] hover:border-[#111111]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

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

        {loading ? (
          <div className="mt-6 rounded-2xl border border-[#d3cec6] bg-white p-8 text-center text-sm text-[#6f6960]">
            Loading review queue...
          </div>
        ) : reviews.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[#d3cec6] bg-white p-10 text-center">
            <p className="text-sm font-semibold text-[#111111]">No {statusFilter === 'all' ? '' : statusFilter.replace('_', ' ')} reviews</p>
            <p className="text-xs text-[#6f6960] mt-1">
              Editors can send drafts or queued posts for approval directly from Compose or Scheduled Queue.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {reviews.map((rev) => {
              const post = rev.broadcast || {};
              const badge = STATUS_BADGE[rev.status] || STATUS_BADGE.pending;
              const platforms = Array.isArray(post.selected_channels)
                ? post.selected_channels
                : (Array.isArray(post.platforms) ? post.platforms : []);
              const mediaUrls = Array.isArray(post.media_urls) ? post.media_urls : [];
              const previewImg = post.thumbnail_url || mediaUrls[0] || post.media_url || '';
              const requesterLabel =
                rev.requester?.name || rev.requester?.email || 'Team Editor';

              return (
                <div
                  key={rev.id}
                  className="rounded-2xl border border-[#d3cec6] bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-xs text-[#6f6960]">
                        Requested by <strong className="text-[#111111]">{requesterLabel}</strong>
                      </span>
                      <span className="text-xs text-[#6f6960]">
                        · Scheduled: <strong className="text-[#111111]">{formatDate(post.scheduled_for)}</strong>
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#6f6960]">
                      v{rev.version || rev.review_version || post.review_version || 1}
                    </span>
                  </div>

                  <div className="flex flex-col md:flex-row gap-4">
                    {previewImg ? (
                      <img
                        src={previewImg}
                        alt="Post attachment preview"
                        className="w-full md:w-44 h-36 object-cover rounded-xl border border-[#e6e1d9] shrink-0 bg-[#faf8f5]"
                      />
                    ) : null}

                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {platforms.map((p, idx) => {
                          const plat = typeof p === 'string' ? p.split(':')[0] : p?.platform || p?.provider || 'channel';
                          const handle = typeof p === 'object' ? p?.accountName || p?.username : '';
                          return (
                            <span
                              key={`${plat}-${idx}`}
                              className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#f5f1ec] border border-[#d3cec6] capitalize"
                            >
                              {plat}{handle ? ` · ${handle}` : ''}
                            </span>
                          );
                        })}
                      </div>

                      <p className="text-sm text-[#111111] whitespace-pre-wrap break-words">
                        {post.caption || post.message || '(No caption text)'}
                      </p>

                      {rev.request_note && (
                        <div className="rounded-xl bg-[#faf8f5] border border-[#e6e1d9] px-3 py-2 text-xs text-[#4b4640]">
                          <strong>Creator note:</strong> {rev.request_note}
                        </div>
                      )}

                      {rev.feedback && rev.status !== 'pending' && (
                        <div className="rounded-xl bg-[#faf8f5] border border-[#e6e1d9] px-3 py-2 text-xs text-[#4b4640]">
                          <strong>Decision feedback:</strong> {rev.feedback}
                        </div>
                      )}
                    </div>
                  </div>

                  {rev.status === 'pending' && canApprove && (
                    <div className="pt-3 border-t border-[#ebe6de] flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={feedbackMap[rev.id] || ''}
                        onChange={(e) =>
                          setFeedbackMap((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="Optional approval note, or required change feedback..."
                        className="flex-1 rounded-xl border border-[#d3cec6] bg-[#faf8f5] px-3.5 py-2 text-xs focus:outline-none focus:border-[#111111]"
                      />
                      <button
                        type="button"
                        disabled={busyId === rev.id}
                        onClick={() => handleRequestChanges(rev.id)}
                        className="rounded-xl border border-rose-300 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rev.id}
                        onClick={() => handleApprove(rev.id)}
                        className="rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busyId === rev.id ? 'Working...' : 'Approve This Version'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
