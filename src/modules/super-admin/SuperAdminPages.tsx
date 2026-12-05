import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { supabase } from '@/lib/supabase/client';
import {
  fetchAllCompaniesForSuperAdmin,
  fetchAllProfilesForSuperAdmin,
  fetchAllSubscriptionsForSuperAdmin,
  fetchAuditLogs,
  fetchSmsLogs,
  fetchSubscriptionPlans,
  fetchSupportSessions,
  superAdminManageUser,
  superAdminRegisterCompany,
  superAdminUpdatePlan,
  superAdminUpdateSubscription,
} from '@/services/macrollService';
import {
  fetchSwalaBalance,
  fetchSwalaSenderIds,
  syncSwalaMessageStatus,
} from '@/lib/sms/mactechSmsService';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { Subscription, SubscriptionPackageCode } from '@/types/database';

export function SuperAdminDashboardPage() {
  const { user } = useAuthTenant();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newCompany, setNewCompany] = useState({
    legalName: '',
    businessEmail: '',
    phoneNumber: '+255',
    region: 'Dar es Salaam',
    industry: 'General',
    planCode: 'quarterly' as SubscriptionPackageCode,
  });

  const companiesQ = useQuery({ queryKey: ['superAdminCompanies'], queryFn: fetchAllCompaniesForSuperAdmin });
  const supportQ = useQuery({ queryKey: ['superAdminSupport'], queryFn: () => fetchSupportSessions() });
  const smsQ = useQuery({ queryKey: ['superAdminSms'], queryFn: () => fetchSmsLogs() });
  const usersQ = useQuery({ queryKey: ['superAdminProfiles'], queryFn: fetchAllProfilesForSuperAdmin });

  const createCompanyMut = useMutation({
    mutationFn: () => superAdminRegisterCompany(newCompany),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminCompanies'] });
      void queryClient.invalidateQueries({ queryKey: ['superAdminSubscriptions'] });
      setCreateOpen(false);
      setNewCompany({
        legalName: '',
        businessEmail: '',
        phoneNumber: '+255',
        region: 'Dar es Salaam',
        industry: 'General',
        planCode: 'quarterly',
      });
      setFeedback({ tone: 'success', text: 'Company workspace registered and active subscription initialized.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Registration failed' }),
  });

  const toggleCompanyMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'active' | 'suspended' }) => {
      const { error } = await supabase.from('companies').update({ status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminCompanies'] });
      setFeedback({ tone: 'success', text: 'Tenant company status updated.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Status update failed' }),
  });

  const requestSupportMut = useMutation({
    mutationFn: async (companyId: string) => {
      const { error } = await supabase.from('support_sessions').insert({
        company_id: companyId,
        super_admin_user_id: user!.id,
        reason: 'Customer support diagnostics requested by MacRoll Platform Super Admin',
        scope: 'read_non_salary',
        status: 'requested',
        expires_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminSupport'] });
      setFeedback({
        tone: 'success',
        text: 'Time-limited support session requested. Company Owner must approve before access activates.',
      });
    },
  });

  const companies = companiesQ.data ?? [];
  const activeCount = companies.filter((c) => c.status === 'active').length;
  const smsLogs = smsQ.data ?? [];
  const profiles = usersQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Platform Super Admin — Companies & Overview"
        description="Full MacRoll SaaS platform control: register companies, activate/suspend tenants, monitor users, and manage audited support access."
        actions={
          <Button variant="accent" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Register Company
          </Button>
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard
          label="Registered Companies"
          value={companies.length}
          subtext={`${activeCount} active tenants`}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Platform Users"
          value={profiles.length}
          subtext={`${profiles.filter((p) => p.is_platform_super_admin).length} Super Admins`}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="SMS Requests Logged"
          value={smsLogs.length}
          subtext="MacTech / SwalaSMS"
          icon={<MessageSquare className="h-5 w-5" />}
        />
        <StatCard
          label="Support Sessions"
          value={(supportQ.data ?? []).length}
          subtext="Time-limited & audited"
          icon={<ShieldCheck className="h-5 w-5 text-emeraldBrand" />}
        />
      </div>

      <Card>
        <h2 className="text-sm font-semibold text-navy mb-4">All Registered Tenant Companies</h2>
        {companiesQ.isLoading ? (
          <LoadingSkeleton />
        ) : companies.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No Tenant Companies Registered Yet"
            description="Companies that sign up via self-registration or that you create here appear immediately."
            action={
              <Button variant="accent" onClick={() => setCreateOpen(true)}>
                Register First Company
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Company</th>
                  <th className="py-2.5 pr-4">Phone</th>
                  <th className="py-2.5 pr-4">Region / Country</th>
                  <th className="py-2.5 pr-4">Created</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {companies.map((co) => (
                  <tr key={co.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy">{co.legal_name}</p>
                      <p className="text-mutedInk">{co.business_email}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-mutedInk">{co.phone_number}</td>
                    <td className="py-3 pr-4 text-mutedInk">
                      {co.region ?? '—'}, {co.country_code}
                    </td>
                    <td className="py-3 pr-4 text-mutedInk">{formatDate(co.created_at)}</td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(co.status)}>{co.status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => requestSupportMut.mutate(co.id)}>
                          Request Support
                        </Button>
                        {co.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => toggleCompanyMut.mutate({ id: co.id, status: 'suspended' })}
                          >
                            Suspend
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="accent"
                            onClick={() => toggleCompanyMut.mutate({ id: co.id, status: 'active' })}
                          >
                            Activate
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Company Workspace"
        description="Creates an isolated tenant with headquarters, default leave policies, payroll group, and selected unlimited package."
      >
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Legal Company Name *</label>
            <input
              className="macroll-input"
              placeholder="Acme Tanzania Ltd"
              value={newCompany.legalName}
              onChange={(e) => setNewCompany((c) => ({ ...c, legalName: e.target.value }))}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Business Email *</label>
              <input
                type="email"
                className="macroll-input"
                value={newCompany.businessEmail}
                onChange={(e) => setNewCompany((c) => ({ ...c, businessEmail: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Phone Number *</label>
              <input
                className="macroll-input"
                value={newCompany.phoneNumber}
                onChange={(e) => setNewCompany((c) => ({ ...c, phoneNumber: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Region</label>
              <input
                className="macroll-input"
                value={newCompany.region}
                onChange={(e) => setNewCompany((c) => ({ ...c, region: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Unlimited Package</label>
              <select
                className="macroll-input"
                value={newCompany.planCode}
                onChange={(e) => setNewCompany((c) => ({ ...c, planCode: e.target.value as SubscriptionPackageCode }))}
              >
                <option value="monthly">Monthly — TZS 55,000</option>
                <option value="quarterly">3 Months — TZS 165,000</option>
                <option value="semi_annual">6 Months — TZS 330,000</option>
                <option value="annual">12 Months — TZS 660,000</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={createCompanyMut.isPending}
              disabled={!newCompany.legalName.trim() || !newCompany.businessEmail.trim()}
              onClick={() => createCompanyMut.mutate()}
            >
              Provision Company
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SuperAdminSubscriptionsPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editSms, setEditSms] = useState('');

  const plansQ = useQuery({ queryKey: ['subscriptionPlans'], queryFn: fetchSubscriptionPlans });
  const subsQ = useQuery({ queryKey: ['superAdminSubscriptions'], queryFn: fetchAllSubscriptionsForSuperAdmin });

  const updatePlanMut = useMutation({
    mutationFn: ({ id, price, sms, durationMonths }: { id: string; price: number; sms: number; durationMonths: number }) =>
      superAdminUpdatePlan(id, {
        price,
        monthly_price: Math.round(price / Math.max(1, durationMonths)),
        included_sms_per_month: sms,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['subscriptionPlans'] });
      setEditingPlanId(null);
      setFeedback({ tone: 'success', text: 'Unlimited package pricing updated globally.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to update plan' }),
  });

  const updateSubMut = useMutation({
    mutationFn: ({
      companyId,
      planCode,
      status,
    }: {
      companyId: string;
      planCode: SubscriptionPackageCode;
      status: Subscription['status'];
    }) => superAdminUpdateSubscription(companyId, planCode, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminSubscriptions'] });
      setFeedback({ tone: 'success', text: 'Company subscription updated and logged.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Update failed' }),
  });

  const plans = plansQ.data ?? [];
  const subs = subsQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Unlimited Packages & Tenant Subscriptions"
        description="Configure MacRoll duration package pricing (Monthly, 3 Months, 6 Months, 12 Months) and manage all tenant subscriptions."
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {plans.map((plan) => {
          const isEditing = editingPlanId === plan.id;
          return (
            <Card key={plan.id}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy">{plan.name}</h3>
                <Badge tone="success">Unlimited</Badge>
              </div>
              {isEditing ? (
                <div className="mt-3 space-y-2">
                  <input
                    type="number"
                    className="macroll-input font-mono text-xs"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="Price (TZS)"
                  />
                  <input
                    type="number"
                    className="macroll-input font-mono text-xs"
                    value={editSms}
                    onChange={(e) => setEditSms(e.target.value)}
                    placeholder="Included SMS"
                  />
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="accent"
                      loading={updatePlanMut.isPending}
                      onClick={() =>
                        updatePlanMut.mutate({
                          id: plan.id,
                          price: Number(editPrice),
                          sms: Number(editSms),
                          durationMonths: plan.duration_months,
                        })
                      }
                    >
                      Save
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingPlanId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-3 text-xl font-bold text-navy">{formatCurrency(plan.price, plan.currency)}</p>
                  <p className="text-xs text-mutedInk">
                    {plan.duration_months} month{plan.duration_months > 1 ? 's' : ''} • {plan.included_sms_per_month} SMS
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => {
                      setEditingPlanId(plan.id);
                      setEditPrice(String(plan.price));
                      setEditSms(String(plan.included_sms_per_month));
                    }}
                  >
                    Edit Price / SMS
                  </Button>
                </>
              )}
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex items-center gap-2 mb-4">
          <CreditCard className="h-4 w-4 text-navy" />
          <h2 className="text-sm font-semibold text-navy">Tenant Subscriptions ({subs.length})</h2>
        </div>
        {subsQ.isLoading ? (
          <LoadingSkeleton />
        ) : subs.length === 0 ? (
          <EmptyState title="No Tenant Subscriptions Yet" description="Subscriptions appear automatically when companies register." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">Company</th>
                  <th className="py-2 pr-4">Package</th>
                  <th className="py-2 pr-4">Period Ends</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subs.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy">{sub.company?.legal_name ?? sub.company_id}</p>
                      <p className="text-mutedInk">{sub.company?.business_email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone="navy">{sub.plan?.name ?? sub.billing_cycle}</Badge>
                    </td>
                    <td className="py-3 pr-4 text-mutedInk">{formatDate(sub.current_period_end)}</td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(sub.status)}>{sub.status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() =>
                            updateSubMut.mutate({
                              companyId: sub.company_id,
                              planCode: (sub.plan?.code ?? 'quarterly') as SubscriptionPackageCode,
                              status: 'active',
                            })
                          }
                        >
                          Mark Active
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            updateSubMut.mutate({
                              companyId: sub.company_id,
                              planCode: (sub.plan?.code ?? 'quarterly') as SubscriptionPackageCode,
                              status: 'suspended',
                            })
                          }
                        >
                          Suspend
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function SuperAdminUsersPage() {
  const { user: currentUser } = useAuthTenant();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const usersQ = useQuery({ queryKey: ['superAdminProfiles'], queryFn: fetchAllProfilesForSuperAdmin });

  const manageMut = useMutation({
    mutationFn: ({
      id,
      accountStatus,
      isSuperAdmin,
    }: {
      id: string;
      accountStatus?: 'active' | 'suspended';
      isSuperAdmin?: boolean;
    }) => superAdminManageUser(id, { accountStatus, isSuperAdmin }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminProfiles'] });
      setFeedback({ tone: 'success', text: 'User account governance updated and audited.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Update failed' }),
  });

  const users = usersQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Platform Users & Super Admin Roles"
        description="Manage all registered user accounts across MacRoll. Only Platform Super Admins can promote another Super Admin or suspend accounts."
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {usersQ.isLoading ? (
          <LoadingSkeleton />
        ) : users.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="No Users Yet" description="Registered accounts appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">User</th>
                  <th className="py-2 pr-4">Phone</th>
                  <th className="py-2 pr-4">Platform Role</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy">{u.full_name}</p>
                      <p className="text-mutedInk">{u.email}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-mutedInk">{u.phone_number ?? '—'}</td>
                    <td className="py-3 pr-4">
                      {u.is_platform_super_admin ? (
                        <Badge tone="warning">Platform Super Admin</Badge>
                      ) : (
                        <Badge tone="neutral">Tenant User / Company Admin</Badge>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(u.account_status)}>{u.account_status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {u.id !== currentUser?.id && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => manageMut.mutate({ id: u.id, isSuperAdmin: !u.is_platform_super_admin })}
                            >
                              {u.is_platform_super_admin ? 'Revoke Super Admin' : 'Make Super Admin'}
                            </Button>
                            {u.account_status === 'active' ? (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => manageMut.mutate({ id: u.id, accountStatus: 'suspended' })}
                              >
                                Suspend
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="accent"
                                onClick={() => manageMut.mutate({ id: u.id, accountStatus: 'active' })}
                              >
                                Activate
                              </Button>
                            )}
                          </>
                        )}
                        {u.id === currentUser?.id && <span className="text-mutedInk italic">Current session</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function SuperAdminAuditPage() {
  const auditQ = useQuery({ queryKey: ['superAdminAudit'], queryFn: () => fetchAuditLogs() });
  const supportQ = useQuery({ queryKey: ['superAdminSupport'], queryFn: () => fetchSupportSessions() });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Audit Logs & Support Sessions"
        description="Complete governance trail of platform actions and explicit company-authorized support access."
      />

      <Card>
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="h-4 w-4 text-emeraldBrand" />
          <h2 className="text-sm font-semibold text-navy">Audited Support Sessions</h2>
        </div>
        {(supportQ.data ?? []).length === 0 ? (
          <p className="text-xs text-mutedInk">No support sessions recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">Company ID</th>
                  <th className="py-2 pr-4">Scope</th>
                  <th className="py-2 pr-4">Reason</th>
                  <th className="py-2 pr-4">Expires</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(supportQ.data ?? []).map((ss) => (
                  <tr key={ss.id}>
                    <td className="py-2.5 pr-4 font-mono">{ss.company_id.slice(0, 8)}...</td>
                    <td className="py-2.5 pr-4">{ss.scope.replace(/_/g, ' ')}</td>
                    <td className="py-2.5 pr-4 text-mutedInk">{ss.reason}</td>
                    <td className="py-2.5 pr-4 text-mutedInk">{formatDate(ss.expires_at)}</td>
                    <td className="py-2.5">
                      <Badge tone={statusToBadgeTone(ss.status)}>{ss.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center gap-2 mb-3">
          <Activity className="h-4 w-4 text-navy" />
          <h2 className="text-sm font-semibold text-navy">Global Security &amp; Governance Audit Log</h2>
        </div>
        {auditQ.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : (auditQ.data ?? []).length === 0 ? (
          <p className="text-xs text-mutedInk">No audit records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(auditQ.data ?? []).slice(0, 50).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 text-mutedInk">{formatDate(log.created_at)}</td>
                    <td className="py-2 pr-4 font-mono font-semibold text-navy">{log.action}</td>
                    <td className="py-2 pr-4 text-mutedInk">{log.entity_type}</td>
                    <td className="py-2 font-mono text-[11px] text-slate-500 truncate max-w-sm">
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
  );
}

export function SmsManagementDashboardPage() {
  const queryClient = useQueryClient();
  const [syncMsg, setSyncMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const smsQ = useQuery({ queryKey: ['superAdminSms'], queryFn: () => fetchSmsLogs() });
  const balanceQ = useQuery({
    queryKey: ['swalaBalance'],
    queryFn: fetchSwalaBalance,
    retry: false,
  });
  const senderIdsQ = useQuery({
    queryKey: ['swalaSenderIds'],
    queryFn: fetchSwalaSenderIds,
    retry: false,
  });

  const syncStatusMut = useMutation({
    mutationFn: ({ logId, ref }: { logId: string; ref: string }) => syncSwalaMessageStatus(logId, ref),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['superAdminSms'] });
      setSyncMsg({ tone: 'success', text: 'Carrier delivery status reconciled from SwalaSMS.' });
    },
    onError: (err) => setSyncMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Status sync failed' }),
  });

  const logs = smsQ.data ?? [];
  const submitted = logs.filter((l) => l.processing_status === 'submitted').length;
  const delivered = logs.filter((l) => l.processing_status === 'delivered').length;
  const failed = logs.filter((l) => l.processing_status === 'failed').length;
  const otpCount = logs.filter((l) => l.category === 'otp' || l.category === 'verification').length;
  const payrollCount = logs.filter((l) => l.category === 'payroll' || l.category === 'payslip').length;
  const estimatedSpend = logs.reduce((s, l) => s + Number(l.estimated_cost_tzs ?? 0), 0);

  const approvedSenders = (senderIdsQ.data?.data ?? []).filter(
    (s) => s.is_usable || s.status === 'approved',
  );

  return (
    <div>
      <PageHeader
        title="MacTech SMS Management Dashboard (SwalaSMS)"
        description="Centralized telemetry across all MacRoll tenants via SwalaSMS Developer API. Credentials reside exclusively in Supabase Edge Function secrets."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void balanceQ.refetch();
              void senderIdsQ.refetch();
              void smsQ.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Gateway
          </Button>
        }
      />

      <AlertBanner
        tone="info"
        title="SwalaSMS Delivery & Security Policy"
        message="HTTP 202 Accepted is recorded as 'submitted'. Messages transition to 'delivered' only upon confirmed carrier delivery via GET /v1/sms/messages/{uid} or webhook. Plaintext OTPs are never logged."
        className="mb-5"
      />

      {syncMsg && <AlertBanner tone={syncMsg.tone} message={syncMsg.text} className="mb-4" />}

      <div className="grid gap-4 md:grid-cols-2 mb-6">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-mutedInk">SwalaSMS Wallet Balance</h2>
            {balanceQ.data?.mode && (
              <Badge tone={balanceQ.data.mode === 'live' ? 'success' : 'warning'}>{balanceQ.data.mode}</Badge>
            )}
          </div>
          {balanceQ.isLoading ? (
            <p className="mt-2 text-sm text-mutedInk">Checking balance...</p>
          ) : balanceQ.isError ? (
            <p className="mt-2 text-xs text-mutedInk">
              Set `MACTECH_SMS_API_KEY` in Supabase Edge Function secrets to view live SwalaSMS balance.
            </p>
          ) : (
            <div className="mt-2">
              <p className="text-2xl font-bold text-navy">
                {balanceQ.data?.data.balance ?? 0}{' '}
                <span className="text-sm font-normal text-mutedInk">{balanceQ.data?.data.currency ?? 'SMS'} units</span>
              </p>
              {balanceQ.data?.data?.countries && balanceQ.data.data.countries.length > 0 && (
                <p className="mt-1 text-xs text-mutedInk">
                  {balanceQ.data.data.countries.map((c) => `${c.country}: ${c.balance} SMS`).join(' • ')}
                </p>
              )}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-mutedInk">Approved MacTech Sender IDs (Reused)</h2>
          {senderIdsQ.isLoading ? (
            <p className="mt-2 text-sm text-mutedInk">Loading sender IDs...</p>
          ) : senderIdsQ.isError ? (
            <p className="mt-2 text-xs text-mutedInk">
              Connected via `GET /v1/sender-ids` once `MACTECH_SMS_API_KEY` secret is configured.
            </p>
          ) : approvedSenders.length === 0 ? (
            <p className="mt-2 text-xs text-amber-700">No usable approved Sender ID returned yet.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {approvedSenders.map((s, idx) => (
                <Badge key={s.uid ?? idx} tone="success">
                  {s.sender_id ?? s.name ?? 'Approved'}
                </Badge>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard label="Total SMS Logged" value={logs.length} subtext={`${otpCount} OTP • ${payrollCount} Payroll`} icon={<MessageSquare className="h-5 w-5" />} />
        <StatCard label="Submitted / Delivered" value={`${submitted} / ${delivered}`} subtext="202 Accepted vs Confirmed" icon={<CheckCircle2 className="h-5 w-5 text-emeraldBrand" />} />
        <StatCard label="Failed Submissions" value={failed} subtext="503 UNKNOWN retried safely" icon={<XCircle className="h-5 w-5 text-rose-600" />} />
        <StatCard label="Est. Expenditure" value={formatCurrency(estimatedSpend, 'TZS')} subtext="Tracked per company" icon={<ShieldAlert className="h-5 w-5" />} />
      </div>

      <Card>
        <h2 className="text-sm font-semibold text-navy mb-4">SMS Dispatch Audit Trail (Masked Recipients)</h2>
        {smsQ.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-6 w-6" />}
            title="No SMS Traffic Recorded"
            description="All OTP, onboarding, payroll, leave, loan, and subscription SMS traffic routed through the SwalaSMS Edge Function appears here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-3">Requested</th>
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Sender ID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Swala UID</th>
                  <th className="py-2 pr-3">Preview / Error</th>
                  <th className="py-2 text-right">DLR Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 text-mutedInk">{formatDate(log.requested_at)}</td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-navy">{log.recipient_masked}</td>
                    <td className="py-2.5 pr-3 uppercase">{log.category}</td>
                    <td className="py-2.5 pr-3 font-mono">{log.sender_id}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={statusToBadgeTone(log.processing_status)}>{log.processing_status}</Badge>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-mutedInk">{log.provider_message_ref ?? '—'}</td>
                    <td className="py-2.5 pr-3 text-mutedInk truncate max-w-xs">
                      {log.failure_reason ? <span className="text-rose-600">{log.failure_reason}</span> : log.message_preview}
                    </td>
                    <td className="py-2.5 text-right">
                      {log.provider_message_ref && log.processing_status === 'submitted' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={syncStatusMut.isPending}
                          onClick={() => syncStatusMut.mutate({ logId: log.id, ref: log.provider_message_ref! })}
                        >
                          Sync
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
    </div>
  );
}
