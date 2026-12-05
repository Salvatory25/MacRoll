import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, ShieldCheck, Sliders, Users } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { supabase } from '@/lib/supabase/client';
import {
  createCompanyStaffMember,
  fetchAuditLogs,
  fetchCompanySettings,
  fetchCompanyTeamMembers,
  fetchEmployees,
  fetchSupportSessions,
  updateCompanyProfile,
  updateCompanySettings,
  updateTeamMemberStatus,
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

const COMPANY_ROLE_OPTIONS = [
  { code: 'hr_manager', label: 'HR Manager — Employees, Leave, Attendance, Performance' },
  { code: 'payroll_manager', label: 'Payroll Manager — Salaries, Payroll, Statutory, Loans' },
  { code: 'accountant', label: 'Accountant — View & Approve Payroll, Financial Reports' },
  { code: 'department_manager', label: 'Department Manager — Team Attendance, Leave & Goals' },
  { code: 'supervisor', label: 'Supervisor — Attendance & Leave Approvals' },
  { code: 'employee', label: 'Employee — Self-Service Portal Only (Payslips, Clock-In, Leave)' },
  { code: 'company_owner', label: 'Company Admin — Full Workspace Access' },
];

export function SettingsPage() {
  const { activeCompany, user, hasPermission, refreshWorkspace } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'company' | 'team' | 'security'>('company');
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [companyForm, setCompanyForm] = useState({
    trading_name: activeCompany?.trading_name ?? '',
    business_email: activeCompany?.business_email ?? '',
    phone_number: activeCompany?.phone_number ?? '',
    region: activeCompany?.region ?? '',
    district: activeCompany?.district ?? '',
    physical_address: activeCompany?.physical_address ?? '',
    tin_number: activeCompany?.tin_number ?? '',
  });

  const [workRulesForm, setWorkRulesForm] = useState({
    employee_number_prefix: 'EMP',
    working_days_per_month: 26,
    working_hours_per_day: 8,
  });

  const [memberForm, setMemberForm] = useState({
    fullName: '',
    email: '',
    phoneNumber: '',
    password: '',
    roleCode: 'hr_manager',
    employeeId: '',
  });

  const settingsQ = useQuery({
    queryKey: ['companySettings', companyId],
    queryFn: () => fetchCompanySettings(companyId!),
    enabled: Boolean(companyId),
  });
  const teamQ = useQuery({
    queryKey: ['companyTeam', companyId],
    queryFn: () => fetchCompanyTeamMembers(companyId!),
    enabled: Boolean(companyId) && hasPermission('users.view'),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });
  const supportQ = useQuery({
    queryKey: ['supportSessions', companyId],
    queryFn: () => fetchSupportSessions(companyId),
    enabled: Boolean(companyId),
  });
  const auditQ = useQuery({
    queryKey: ['auditLogs', companyId],
    queryFn: () => fetchAuditLogs(companyId),
    enabled: Boolean(companyId),
  });

  useEffect(() => {
    if (activeCompany) {
      setCompanyForm({
        trading_name: activeCompany.trading_name ?? '',
        business_email: activeCompany.business_email ?? '',
        phone_number: activeCompany.phone_number ?? '',
        region: activeCompany.region ?? '',
        district: activeCompany.district ?? '',
        physical_address: activeCompany.physical_address ?? '',
        tin_number: activeCompany.tin_number ?? '',
      });
    }
  }, [activeCompany]);

  useEffect(() => {
    if (settingsQ.data) {
      setWorkRulesForm({
        employee_number_prefix: settingsQ.data.employee_number_prefix ?? 'EMP',
        working_days_per_month: Number(settingsQ.data.working_days_per_month ?? 26),
        working_hours_per_day: Number(settingsQ.data.working_hours_per_day ?? 8),
      });
    }
  }, [settingsQ.data]);

  const saveCompanyMut = useMutation({
    mutationFn: async () => {
      await updateCompanyProfile(companyId!, {
        trading_name: companyForm.trading_name.trim() || null,
        business_email: companyForm.business_email.trim(),
        phone_number: companyForm.phone_number.trim() || activeCompany?.phone_number || '',
        region: companyForm.region.trim() || activeCompany?.region || 'Dar es Salaam',
        district: companyForm.district.trim() || null,
        physical_address: companyForm.physical_address.trim() || null,
        tin_number: companyForm.tin_number.trim() || null,
      });
      await updateCompanySettings(companyId!, {
        employee_number_prefix: workRulesForm.employee_number_prefix.trim() || 'EMP',
        working_days_per_month: Number(workRulesForm.working_days_per_month) || 26,
        working_hours_per_day: Number(workRulesForm.working_hours_per_day) || 8,
      });
      await refreshWorkspace();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companySettings', companyId] });
      setFeedback({ tone: 'success', text: 'Company profile and work rules saved.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to save settings' }),
  });

  const toggleSettingMut = useMutation({
    mutationFn: (updates: Record<string, unknown>) => updateCompanySettings(companyId!, updates),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companySettings', companyId] });
      setFeedback({ tone: 'success', text: 'Preference updated.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Update failed' }),
  });

  const addMemberMut = useMutation({
    mutationFn: () =>
      createCompanyStaffMember({
        companyId: companyId!,
        fullName: memberForm.fullName.trim(),
        email: memberForm.email.trim(),
        phoneNumber: memberForm.phoneNumber.trim() || undefined,
        password: memberForm.password || undefined,
        roleCode: memberForm.roleCode,
        employeeId: memberForm.employeeId || null,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['companyTeam', companyId] });
      void queryClient.invalidateQueries({ queryKey: ['employees', companyId] });
      setAddMemberOpen(false);
      setMemberForm({ fullName: '', email: '', phoneNumber: '', password: '', roleCode: 'hr_manager', employeeId: '' });
      setFeedback({
        tone: 'success',
        text: `${res.created ? 'Account created and added' : 'Existing user added'} as ${res.roleName}. They can sign in immediately on the login page.`,
      });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to add team member' }),
  });

  const memberStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'suspended' }) =>
      updateTeamMemberStatus(companyId!, id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['companyTeam', companyId] });
      setFeedback({ tone: 'success', text: 'Team member access updated.' });
    },
  });

  const decideSupportMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'active' | 'revoked' | 'denied' }) => {
      const { error } = await supabase
        .from('support_sessions')
        .update({
          status,
          authorized_by_user_id: status === 'active' ? user?.id : undefined,
          starts_at: status === 'active' ? new Date().toISOString() : undefined,
          revoked_at: status === 'revoked' ? new Date().toISOString() : undefined,
          revoked_by: status === 'revoked' ? user?.id : undefined,
        })
        .eq('id', id)
        .eq('company_id', companyId!);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['supportSessions', companyId] });
      setFeedback({ tone: 'success', text: 'Support access consent updated.' });
    },
  });

  const settings = settingsQ.data;
  const team = teamQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Manage your company details, invite team members with roles, and control security preferences."
        actions={
          tab === 'team' && hasPermission('users.manage') ? (
            <Button variant="accent" size="sm" onClick={() => setAddMemberOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Team Member
            </Button>
          ) : undefined
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      {/* Clean 3-tab navigation */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'company', label: 'Company Profile', icon: Building2 },
            { id: 'team', label: `Team & Roles (${team.length})`, icon: Users },
            { id: 'security', label: 'Notifications & Security', icon: Sliders },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active ? 'bg-navy text-white shadow-sm' : 'bg-white text-mutedInk border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Company Profile & Work Rules */}
      {tab === 'company' && (
        <Card className="max-w-3xl">
          <h2 className="text-sm font-semibold text-navy mb-4">Company Details</h2>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Legal Name</label>
                <input className="macroll-input bg-slate-50" value={activeCompany?.legal_name ?? ''} disabled />
              </div>
              <div>
                <label className="macroll-label">Trading / Display Name</label>
                <input
                  className="macroll-input"
                  value={companyForm.trading_name}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, trading_name: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Business Email</label>
                <input
                  type="email"
                  className="macroll-input"
                  value={companyForm.business_email}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, business_email: e.target.value }))}
                />
              </div>
              <div>
                <label className="macroll-label">Business Phone</label>
                <input
                  className="macroll-input"
                  value={companyForm.phone_number}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, phone_number: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="macroll-label">Region</label>
                <input
                  className="macroll-input"
                  value={companyForm.region}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, region: e.target.value }))}
                />
              </div>
              <div>
                <label className="macroll-label">District</label>
                <input
                  className="macroll-input"
                  value={companyForm.district}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, district: e.target.value }))}
                />
              </div>
              <div>
                <label className="macroll-label">Company TIN</label>
                <input
                  className="macroll-input font-mono"
                  placeholder="123-456-789"
                  value={companyForm.tin_number}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, tin_number: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="macroll-label">Physical Office Address</label>
              <input
                className="macroll-input"
                value={companyForm.physical_address}
                onChange={(e) => setCompanyForm((f) => ({ ...f, physical_address: e.target.value }))}
              />
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-mutedInk mb-3">
                Default Work Schedule &amp; IDs
              </h3>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="macroll-label">Employee ID Prefix</label>
                  <input
                    className="macroll-input font-mono"
                    value={workRulesForm.employee_number_prefix}
                    onChange={(e) => setWorkRulesForm((w) => ({ ...w, employee_number_prefix: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="macroll-label">Working Days / Month</label>
                  <input
                    type="number"
                    className="macroll-input"
                    value={workRulesForm.working_days_per_month}
                    onChange={(e) => setWorkRulesForm((w) => ({ ...w, working_days_per_month: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label className="macroll-label">Working Hours / Day</label>
                  <input
                    type="number"
                    step="0.5"
                    className="macroll-input"
                    value={workRulesForm.working_hours_per_day}
                    onChange={(e) => setWorkRulesForm((w) => ({ ...w, working_hours_per_day: Number(e.target.value) }))}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="accent" loading={saveCompanyMut.isPending} onClick={() => saveCompanyMut.mutate()}>
                Save Changes
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* TAB 2: Team & Role-Based Access */}
      {tab === 'team' && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-navy">Workspace Users &amp; Roles</h2>
              <p className="text-xs text-mutedInk">
                Everyone signs in on the same login page — MacRoll automatically shows only what their role permits.
              </p>
            </div>
            {hasPermission('users.manage') && (
              <Button size="sm" variant="accent" onClick={() => setAddMemberOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Team Member
              </Button>
            )}
          </div>

          {teamQ.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : team.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No team members listed"
              description="Add your HR Manager, Payroll Manager, Accountant, or Employees so they can sign in."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                  <tr>
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Joined</th>
                    <th className="py-2.5 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {team.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-ink">{m.profile?.full_name ?? 'Workspace Member'}</p>
                        <p className="text-xs text-mutedInk">{m.profile?.email ?? m.user_id.slice(0, 8)}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={m.is_owner ? 'navy' : 'info'}>
                          {m.is_owner ? 'Company Owner' : m.roles[0]?.name ?? 'Member'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={statusToBadgeTone(m.status)}>{m.status}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-xs text-mutedInk">{formatDate(m.joined_at)}</td>
                      <td className="py-3 text-right">
                        {!m.is_owner && hasPermission('users.manage') && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              memberStatusMut.mutate({
                                id: m.id,
                                status: m.status === 'active' ? 'suspended' : 'active',
                              })
                            }
                          >
                            {m.status === 'active' ? 'Suspend' : 'Activate'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: Notifications, Support Consent & Audit Log */}
      {tab === 'security' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <h2 className="text-sm font-semibold text-navy mb-4">Notifications &amp; Payroll Rules</h2>
              {settingsQ.isLoading || !settings ? (
                <LoadingSkeleton rows={3} />
              ) : (
                <div className="space-y-3 text-sm">
                  {[
                    {
                      key: 'sms_notifications_enabled',
                      label: 'SMS Notifications',
                      desc: 'Send payslip alerts and leave updates via MacTech SMS.',
                      val: settings.sms_notifications_enabled,
                    },
                    {
                      key: 'email_notifications_enabled',
                      label: 'Email Notifications',
                      desc: 'Send HR and payroll summaries by email.',
                      val: settings.email_notifications_enabled,
                    },
                    {
                      key: 'auto_deduct_unpaid_leave',
                      label: 'Auto-Deduct Unpaid Leave',
                      desc: 'Deduct approved unpaid leave days automatically during payroll.',
                      val: settings.auto_deduct_unpaid_leave,
                    },
                  ].map((item) => (
                    <div key={item.key} className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
                      <div>
                        <p className="font-medium text-ink text-xs">{item.label}</p>
                        <p className="text-[11px] text-mutedInk">{item.desc}</p>
                      </div>
                      <Button
                        size="sm"
                        variant={item.val ? 'accent' : 'outline'}
                        loading={toggleSettingMut.isPending}
                        onClick={() => toggleSettingMut.mutate({ [item.key]: !item.val })}
                      >
                        {item.val ? 'On' : 'Off'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="flex items-center gap-2 mb-3">
                <ShieldCheck className="h-4 w-4 text-emeraldBrand" />
                <h2 className="text-sm font-semibold text-navy">Support Access Consent</h2>
              </div>
              <p className="text-xs text-mutedInk mb-4">
                Your payroll and employee data stays strictly private. You control whether MacRoll support can view it temporarily.
              </p>
              {(supportQ.data ?? []).length === 0 ? (
                <p className="text-xs text-mutedInk">No support access requests.</p>
              ) : (
                <div className="space-y-2.5">
                  {(supportQ.data ?? []).map((ss) => (
                    <div key={ss.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-navy">{ss.scope.replace(/_/g, ' ')}</span>
                        <Badge tone={statusToBadgeTone(ss.status)}>{ss.status}</Badge>
                      </div>
                      <p className="mt-1 text-mutedInk">{ss.reason}</p>
                      <p className="mt-1 text-[11px] text-slate-400">Expires {formatDate(ss.expires_at)}</p>
                      <div className="mt-2 flex gap-2">
                        {ss.status === 'requested' && (
                          <>
                            <Button size="sm" variant="accent" onClick={() => decideSupportMut.mutate({ id: ss.id, status: 'active' })}>
                              Approve
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => decideSupportMut.mutate({ id: ss.id, status: 'denied' })}>
                              Deny
                            </Button>
                          </>
                        )}
                        {ss.status === 'active' && (
                          <Button size="sm" variant="danger" onClick={() => decideSupportMut.mutate({ id: ss.id, status: 'revoked' })}>
                            Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card>
            <h2 className="text-sm font-semibold text-navy mb-3">Recent Activity Log</h2>
            {auditQ.isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (auditQ.data ?? []).length === 0 ? (
              <p className="text-xs text-mutedInk">No activity recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 uppercase text-mutedInk">
                    <tr>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Action</th>
                      <th className="py-2 pr-4">Area</th>
                      <th className="py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(auditQ.data ?? []).slice(0, 20).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-4 text-mutedInk">{formatDate(log.created_at)}</td>
                        <td className="py-2 pr-4 font-mono font-semibold text-navy">{log.action}</td>
                        <td className="py-2 pr-4 text-mutedInk">{log.entity_type}</td>
                        <td className="py-2 font-mono text-[11px] text-slate-500 truncate max-w-xs">
                          {JSON.stringify(log.metadata)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Add Team Member Modal */}
      <Modal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Add Team Member"
        description="Creates an instant login account with role-based access on the shared MacRoll login page."
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Full Name *</label>
              <input
                className="macroll-input"
                placeholder="Neema Joseph"
                value={memberForm.fullName}
                onChange={(e) => setMemberForm((m) => ({ ...m, fullName: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Phone Number</label>
              <input
                className="macroll-input"
                placeholder="+255712345678"
                value={memberForm.phoneNumber}
                onChange={(e) => setMemberForm((m) => ({ ...m, phoneNumber: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Login Email *</label>
              <input
                type="email"
                className="macroll-input"
                placeholder="neema@company.co.tz"
                value={memberForm.email}
                onChange={(e) => setMemberForm((m) => ({ ...m, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Initial Password *</label>
              <input
                type="password"
                className="macroll-input"
                placeholder="At least 8 characters"
                value={memberForm.password}
                onChange={(e) => setMemberForm((m) => ({ ...m, password: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="macroll-label">Role *</label>
            <select
              className="macroll-input"
              value={memberForm.roleCode}
              onChange={(e) => setMemberForm((m) => ({ ...m, roleCode: e.target.value }))}
            >
              {COMPANY_ROLE_OPTIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="macroll-label">Link to Employee Profile (Optional — Required for Self-Service Portal)</label>
            <select
              className="macroll-input"
              value={memberForm.employeeId}
              onChange={(e) => setMemberForm((m) => ({ ...m, employeeId: e.target.value }))}
            >
              <option value="">Do not link to an employee record</option>
              {(employeesQ.data ?? []).map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employee_number} — {emp.full_name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddMemberOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={addMemberMut.isPending}
              disabled={!memberForm.fullName.trim() || !memberForm.email.trim()}
              onClick={() => addMemberMut.mutate()}
            >
              Create &amp; Assign Role
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
