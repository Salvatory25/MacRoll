import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Briefcase, Building2, Network, Plus } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  createBranch,
  createDepartment,
  createPosition,
  fetchBranches,
  fetchDepartments,
  fetchPositions,
} from '@/services/macrollService';
import { branchSchema, departmentSchema, positionSchema } from '@/lib/validation/schemas';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
} from '@/components/ui/primitives';
import type { z } from 'zod';

type BranchValues = z.infer<typeof branchSchema>;
type DeptValues = z.infer<typeof departmentSchema>;
type PosValues = z.infer<typeof positionSchema>;

export function OrganizationPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();
  const canManage = hasPermission('organization.manage');

  const [tab, setTab] = useState<'branches' | 'departments' | 'positions'>('branches');
  const [modalOpen, setModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchesQ = useQuery({
    queryKey: ['branches', companyId],
    queryFn: () => fetchBranches(companyId!),
    enabled: Boolean(companyId),
  });
  const deptsQ = useQuery({
    queryKey: ['departments', companyId],
    queryFn: () => fetchDepartments(companyId!),
    enabled: Boolean(companyId),
  });
  const positionsQ = useQuery({
    queryKey: ['positions', companyId],
    queryFn: () => fetchPositions(companyId!),
    enabled: Boolean(companyId),
  });

  const branchForm = useForm<BranchValues>({ resolver: zodResolver(branchSchema) });
  const deptForm = useForm<DeptValues>({ resolver: zodResolver(departmentSchema) });
  const posForm = useForm<PosValues>({ resolver: zodResolver(positionSchema) });

  const createBranchMut = useMutation({
    mutationFn: (v: BranchValues) =>
      createBranch(companyId!, {
        code: v.code.toUpperCase(),
        name: v.name,
        region: v.region ?? null,
        district: v.district ?? null,
        address: v.address ?? null,
        phone: v.phone ?? null,
        is_headquarters: v.isHeadquarters,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['branches', companyId] });
      branchForm.reset();
      setModalOpen(false);
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Failed to create branch'),
  });

  const createDeptMut = useMutation({
    mutationFn: (v: DeptValues) =>
      createDepartment(companyId!, {
        code: v.code.toUpperCase(),
        name: v.name,
        branch_id: v.branchId || null,
        description: v.description ?? null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments', companyId] });
      deptForm.reset();
      setModalOpen(false);
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Failed to create department'),
  });

  const createPosMut = useMutation({
    mutationFn: (v: PosValues) =>
      createPosition(companyId!, {
        code: v.code.toUpperCase(),
        title: v.title,
        department_id: v.departmentId || null,
        grade_level: v.gradeLevel ?? null,
        description: v.description ?? null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['positions', companyId] });
      posForm.reset();
      setModalOpen(false);
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Failed to create position'),
  });

  const branches = branchesQ.data ?? [];
  const departments = deptsQ.data ?? [];
  const positions = positionsQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Organization Management"
        description="Configure multi-branch offices, departments, job titles, and organizational hierarchy."
        actions={
          canManage && (
            <Button
              variant="accent"
              onClick={() => {
                setActionError(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add {tab === 'branches' ? 'Branch' : tab === 'departments' ? 'Department' : 'Position'}
            </Button>
          )
        }
      />

      <div className="mb-5 flex gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'branches', label: `Branches (${branches.length})`, icon: Building2 },
            { id: 'departments', label: `Departments (${departments.length})`, icon: Network },
            { id: 'positions', label: `Positions (${positions.length})`, icon: Briefcase },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-navy text-white' : 'bg-white text-mutedInk border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {actionError && <AlertBanner tone="error" message={actionError} className="mb-4" />}

      {tab === 'branches' && (
        <Card>
          {branchesQ.isLoading ? (
            <LoadingSkeleton />
          ) : branches.length === 0 ? (
            <EmptyState title="No branches configured" description="Add company work locations and branch offices." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                  <tr>
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 pr-4">Branch Name</th>
                    <th className="py-2.5 pr-4">Region / District</th>
                    <th className="py-2.5 pr-4">Phone</th>
                    <th className="py-2.5">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">{b.code}</td>
                      <td className="py-3 pr-4 font-medium text-ink">{b.name}</td>
                      <td className="py-3 pr-4 text-mutedInk">{[b.region, b.district].filter(Boolean).join(', ') || '—'}</td>
                      <td className="py-3 pr-4 text-mutedInk">{b.phone ?? '—'}</td>
                      <td className="py-3">
                        <Badge tone={b.is_headquarters ? 'navy' : 'neutral'}>
                          {b.is_headquarters ? 'Headquarters' : 'Branch'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'departments' && (
        <Card>
          {deptsQ.isLoading ? (
            <LoadingSkeleton />
          ) : departments.length === 0 ? (
            <EmptyState title="No departments yet" description="Create departments to organize reporting lines and payroll cost centers." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                  <tr>
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 pr-4">Department</th>
                    <th className="py-2.5">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">{d.code}</td>
                      <td className="py-3 pr-4 font-medium text-ink">{d.name}</td>
                      <td className="py-3 text-mutedInk">{d.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'positions' && (
        <Card>
          {positionsQ.isLoading ? (
            <LoadingSkeleton />
          ) : positions.length === 0 ? (
            <EmptyState title="No positions configured" description="Define job titles and grade levels for your organization." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                  <tr>
                    <th className="py-2.5 pr-4">Code</th>
                    <th className="py-2.5 pr-4">Job Title</th>
                    <th className="py-2.5 pr-4">Grade</th>
                    <th className="py-2.5">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {positions.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">{p.code}</td>
                      <td className="py-3 pr-4 font-medium text-ink">{p.title}</td>
                      <td className="py-3 pr-4 text-mutedInk">{p.grade_level ?? '—'}</td>
                      <td className="py-3 text-mutedInk">{p.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Create ${tab === 'branches' ? 'Branch' : tab === 'departments' ? 'Department' : 'Position'}`}
      >
        {tab === 'branches' && (
          <form onSubmit={branchForm.handleSubmit((v) => createBranchMut.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Code *</label>
                <input className="macroll-input" placeholder="ARU" {...branchForm.register('code')} />
              </div>
              <div>
                <label className="macroll-label">Branch Name *</label>
                <input className="macroll-input" placeholder="Arusha Regional Office" {...branchForm.register('name')} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Region</label>
                <input className="macroll-input" placeholder="Arusha" {...branchForm.register('region')} />
              </div>
              <div>
                <label className="macroll-label">District</label>
                <input className="macroll-input" placeholder="Arusha City" {...branchForm.register('district')} />
              </div>
            </div>
            <div>
              <label className="macroll-label">Address</label>
              <input className="macroll-input" {...branchForm.register('address')} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" loading={createBranchMut.isPending}>
                Save Branch
              </Button>
            </div>
          </form>
        )}

        {tab === 'departments' && (
          <form onSubmit={deptForm.handleSubmit((v) => createDeptMut.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Code *</label>
                <input className="macroll-input" placeholder="FIN" {...deptForm.register('code')} />
              </div>
              <div>
                <label className="macroll-label">Department Name *</label>
                <input className="macroll-input" placeholder="Finance & Accounts" {...deptForm.register('name')} />
              </div>
            </div>
            <div>
              <label className="macroll-label">Branch</label>
              <select className="macroll-input" {...deptForm.register('branchId')}>
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="macroll-label">Description</label>
              <input className="macroll-input" {...deptForm.register('description')} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" loading={createDeptMut.isPending}>
                Save Department
              </Button>
            </div>
          </form>
        )}

        {tab === 'positions' && (
          <form onSubmit={posForm.handleSubmit((v) => createPosMut.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Code *</label>
                <input className="macroll-input" placeholder="SNR-ACC" {...posForm.register('code')} />
              </div>
              <div>
                <label className="macroll-label">Job Title *</label>
                <input className="macroll-input" placeholder="Senior Accountant" {...posForm.register('title')} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Department</label>
                <select className="macroll-input" {...posForm.register('departmentId')}>
                  <option value="">Select department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="macroll-label">Grade Level</label>
                <input className="macroll-input" placeholder="G5" {...posForm.register('gradeLevel')} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" loading={createPosMut.isPending}>
                Save Position
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
