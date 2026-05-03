'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Clock3, Trash2 } from 'lucide-react';
import { apiClient } from '@/lib/client/api';
import { SANS } from '@/lib/fonts';
import type { AccessRequest } from '@/types';
import { useToast } from '@/store/useToastStore';

type AccessRequestResponse = {
  requests: AccessRequest[];
  openCount: number;
};

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function StatusBadge({ status }: { status: AccessRequest['status'] }) {
  const tone = status === 'open'
    ? { bg: '#FEF3C7', text: '#92400E', label: 'Open' }
    : { bg: '#DCFCE7', text: '#166534', label: 'Reviewed' };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 999,
        backgroundColor: tone.bg,
        color: tone.text,
        fontSize: 11.5,
        fontWeight: 700,
        fontFamily: SANS,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: tone.text,
          display: 'inline-block',
        }}
      />
      {tone.label}
    </span>
  );
}

export default function AdminAccessRequestsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [payload, setPayload] = useState<AccessRequestResponse>({
    requests: [],
    openCount: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<AccessRequestResponse>('/api/v1/admin/access-requests');
      setPayload(data);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not load access requests.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: string, status: AccessRequest['status']) => {
    setSavingId(id);
    try {
      await apiClient.patch(`/api/v1/admin/access-requests/${id}`, { status });
      toast.success(status === 'reviewed' ? 'Marked as reviewed.' : 'Moved back to open.');
      await load();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not update this request.');
    } finally {
      setSavingId(null);
    }
  };

  const removeRequest = async (id: string) => {
    setSavingId(id);
    try {
      await apiClient.delete(`/api/v1/admin/access-requests/${id}`);
      toast.success('Request deleted.');
      await load();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not delete this request.');
    } finally {
      setSavingId(null);
    }
  };

  const reviewedCount = payload.requests.length - payload.openCount;

  return (
    <div className="min-h-screen px-4 py-5 md:px-8 md:py-8" style={{ backgroundColor: '#F5F4F1' }}>
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <div className="rounded-2xl border border-[#E2DFD8] bg-white p-5 md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#EBF2FB] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1B4F82]">
                <BellRing size={13} />
                Follow-ups
              </div>
              <h1 className="mt-3 text-2xl font-semibold text-[#18171A]">Access Requests</h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-[#6A6870]">
                These are people who tried to sign in but do not have access yet. Review them, invite them if needed, or clear the request once handled.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#F1D8A8] bg-[#FFFBEB] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#A8560A]">Open</p>
                <p className="mt-1 text-2xl font-semibold text-[#7C2D12]">{payload.openCount}</p>
              </div>
              <div className="rounded-xl border border-[#CFE6D8] bg-[#F0FDF4] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1A6B4A]">Reviewed</p>
                <p className="mt-1 text-2xl font-semibold text-[#166534]">{reviewedCount}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DFD8] bg-white p-5 md:p-6">
          {loading ? (
            <div className="flex min-h-[220px] items-center justify-center">
              <div className="h-6 w-6 rounded-full border-2 border-[#E2DFD8] border-t-[#1B4F82] animate-spin" />
            </div>
          ) : payload.requests.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
              <CheckCircle2 size={28} className="text-[#1A6B4A]" />
              <h2 className="mt-4 text-lg font-semibold text-[#18171A]">No pending follow-ups</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-[#6A6870]">
                Nobody is currently waiting for access. New requests will appear here automatically when someone without access asks to be contacted.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {payload.requests.map((request) => (
                <div
                  key={request.id}
                  className="rounded-2xl border border-[#E2DFD8] bg-[#FCFCFA] p-4 md:p-5"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="text-base font-semibold text-[#18171A]">
                          {request.requested_name || request.email}
                        </h2>
                        <StatusBadge status={request.status} />
                      </div>

                      <div className="grid gap-2 text-sm text-[#4B5563]">
                        <p>
                          <span className="font-medium text-[#18171A]">Email:</span> {request.email}
                        </p>
                        <p>
                          <span className="font-medium text-[#18171A]">Phone:</span> {request.phone || 'Not provided'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[#6A6870]">
                          <Clock3 size={14} />
                          <span>Requested {formatDateTime(request.updated_at)}</span>
                        </div>
                        {request.reviewed_at && (
                          <p className="text-[#6A6870]">
                            Reviewed {formatDateTime(request.reviewed_at)}
                            {request.reviewed_by_name ? ` by ${request.reviewed_by_name}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {request.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => updateStatus(request.id, 'reviewed')}
                          disabled={savingId === request.id}
                          className="rounded-lg bg-[#1A6B4A] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#14553A] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {savingId === request.id ? 'Saving…' : 'Mark reviewed'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateStatus(request.id, 'open')}
                          disabled={savingId === request.id}
                          className="rounded-lg border border-[#C7D9EE] bg-white px-4 py-2 text-sm font-medium text-[#1B4F82] transition hover:bg-[#EBF2FB] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Re-open
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => removeRequest(request.id)}
                        disabled={savingId === request.id}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#F3D1D1] bg-white px-4 py-2 text-sm font-medium text-[#B42318] transition hover:bg-[#FEF3F2] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Trash2 size={15} />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
