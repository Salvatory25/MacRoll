import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Plus, Target } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { supabase } from '@/lib/supabase/client';
import {
  fetchEmployees,
  fetchPerformanceGoals,
  fetchPerformanceReviews,
  fetchReviewCycles,
} from '@/services/macrollService';
import { formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  statusToBadgeTone,
} from '@/components/ui/primitives';

export function PerformancePage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();

  const [cycleModal, setCycleModal] = useState(false);
  const [goalModal, setGoalModal] = useState(false);
  const [cycleName, setCycleName] = useState('');
  const [cycleStart, setCycleStart] = useState(new Date().toISOString().slice(0, 10));
  const [cycleEnd, setCycleEnd] = useState(new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10));
  const [goalEmployeeId, setGoalEmployeeId] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalKpi, setGoalKpi] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const cyclesQ = useQuery({
    queryKey: ['reviewCycles', companyId],
    queryFn: () => fetchReviewCycles(companyId!),
    enabled: Boolean(companyId),
  });
  const goalsQ = useQuery({
    queryKey: ['performanceGoals', companyId],
    queryFn: () => fetchPerformanceGoals(companyId!),
    enabled: Boolean(companyId),
  });
  const reviewsQ = useQuery({
    queryKey: ['performanceReviews', companyId],
    queryFn: () => fetchPerformanceReviews(companyId!),
    enabled: Boolean(companyId),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });

  const createCycleMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('review_cycles').insert({
        company_id: companyId,
        name: cycleName.trim(),
        cycle_type: 'quarterly',
        start_date: cycleStart,
        end_date: cycleEnd,
        status: 'active',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reviewCycles', companyId] });
      setCycleModal(false);
      setCycleName('');
      setFeedback({ tone: 'success', text: 'Performance review cycle created.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to create cycle' }),
  });

  const createGoalMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('performance_goals').insert({
        company_id: companyId,
        employee_id: goalEmployeeId,
        review_cycle_id: cyclesQ.data?.[0]?.id ?? null,
        title: goalTitle.trim(),
        kpi_metric: goalKpi.trim() || null,
        weight_percentage: 25,
        status: 'in_progress',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['performanceGoals', companyId] });
      setGoalModal(false);
      setGoalTitle('');
      setGoalKpi('');
      setFeedback({ tone: 'success', text: 'Employee KPI goal created.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to create goal' }),
  });

  return (
    <div>
      <PageHeader
        title="Performance Management"
        description="Manage review cycles, employee goals, KPIs, self-assessments, supervisor evaluations, and development plans."
        actions={
          hasPermission('performance.manage') && (
            <>
              <Button variant="outline" size="sm" onClick={() => setCycleModal(true)}>
                <Plus className="h-4 w-4" />
                Review Cycle
              </Button>
              <Button variant="accent" size="sm" onClick={() => setGoalModal(true)}>
                <Target className="h-4 w-4" />
                Assign Goal
              </Button>
            </>
          )
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold text-navy mb-3">Active Review Cycles</h2>
          {cyclesQ.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (cyclesQ.data ?? []).length === 0 ? (
            <EmptyState
              icon={<Award className="h-6 w-6" />}
              title="No Review Cycles"
              description="Create a quarterly or annual review cycle to initiate employee evaluations."
            />
          ) : (
            <div className="space-y-2.5">
              {(cyclesQ.data ?? []).map((cycle) => (
                <div key={cycle.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                  <div>
                    <p className="text-sm font-semibold text-navy">{cycle.name}</p>
                    <p className="text-xs text-mutedInk">
                      {formatDate(cycle.start_date)} – {formatDate(cycle.end_date)}
                    </p>
                  </div>
                  <Badge tone={statusToBadgeTone(cycle.status)}>{cycle.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-navy mb-3">Employee Goals &amp; KPIs</h2>
          {goalsQ.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (goalsQ.data ?? []).length === 0 ? (
            <EmptyState
              icon={<Target className="h-6 w-6" />}
              title="No Goals Assigned"
              description="Assign measurable KPIs to employees for transparent performance tracking."
            />
          ) : (
            <div className="space-y-2.5">
              {(goalsQ.data ?? []).map((goal) => (
                <div key={goal.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{goal.title}</p>
                    <Badge tone={statusToBadgeTone(goal.status)}>{goal.progress_percentage}%</Badge>
                  </div>
                  <p className="mt-1 text-xs text-mutedInk">
                    {goal.employee?.full_name ?? 'Employee'} • KPI: {goal.kpi_metric ?? '—'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <h2 className="text-sm font-semibold text-navy mb-3">Completed &amp; In-Progress Reviews</h2>
        {reviewsQ.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : (reviewsQ.data ?? []).length === 0 ? (
          <p className="text-xs text-mutedInk">No review submissions recorded in this company yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">Employee</th>
                  <th className="py-2 pr-4">Cycle</th>
                  <th className="py-2 pr-4">Self Rating</th>
                  <th className="py-2 pr-4">Manager Rating</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(reviewsQ.data ?? []).map((rev) => (
                  <tr key={rev.id}>
                    <td className="py-2.5 pr-4 font-medium text-ink">{rev.employee?.full_name}</td>
                    <td className="py-2.5 pr-4 text-mutedInk">{rev.cycle?.name ?? '—'}</td>
                    <td className="py-2.5 pr-4 font-mono">{rev.self_rating ?? '—'} / 5</td>
                    <td className="py-2.5 pr-4 font-mono">{rev.manager_rating ?? '—'} / 5</td>
                    <td className="py-2.5">
                      <Badge tone={statusToBadgeTone(rev.status)}>{rev.status.replace('_', ' ')}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={cycleModal} onClose={() => setCycleModal(false)} title="New Review Cycle">
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Cycle Name</label>
            <input className="macroll-input" placeholder="Q1 2027 Performance Review" value={cycleName} onChange={(e) => setCycleName(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Start Date</label>
              <input type="date" className="macroll-input" value={cycleStart} onChange={(e) => setCycleStart(e.target.value)} />
            </div>
            <div>
              <label className="macroll-label">End Date</label>
              <input type="date" className="macroll-input" value={cycleEnd} onChange={(e) => setCycleEnd(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCycleModal(false)}>
              Cancel
            </Button>
            <Button variant="accent" disabled={!cycleName.trim()} loading={createCycleMut.isPending} onClick={() => createCycleMut.mutate()}>
              Create Cycle
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={goalModal} onClose={() => setGoalModal(false)} title="Assign Employee KPI Goal">
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Employee</label>
            <select className="macroll-input" value={goalEmployeeId} onChange={(e) => setGoalEmployeeId(e.target.value)}>
              <option value="">Select employee</option>
              {(employeesQ.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_number} — {e.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="macroll-label">Goal Title</label>
            <input className="macroll-input" placeholder="Reduce payroll reconciliation turnaround by 30%" value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} />
          </div>
          <div>
            <label className="macroll-label">KPI Metric</label>
            <input className="macroll-input" placeholder="100% on-time statutory filings" value={goalKpi} onChange={(e) => setGoalKpi(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGoalModal(false)}>
              Cancel
            </Button>
            <Button variant="accent" disabled={!goalEmployeeId || !goalTitle.trim()} loading={createGoalMut.isPending} onClick={() => createGoalMut.mutate()}>
              Save Goal
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
