import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as XLSX from 'xlsx';
import {
  Building,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  addEmployeeBankAccount,
  createEmployee,
  deleteEmployeeBankAccount,
  fetchBranches,
  fetchDepartments,
  fetchEmployeeBankAccounts,
  fetchEmployeeDocuments,
  fetchEmployees,
  fetchPositions,
  getEmployeeDocumentSignedUrl,
  updateEmployee,
  updateEmployeeStatus,
  uploadEmployeeDocument,
} from '@/services/macrollService';
import { employeeSchema } from '@/lib/validation/schemas';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import { formatDate, maskPhoneNumber } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  SearchInput,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { Employee, EmployeeBankAccount } from '@/types/database';
import type { z } from 'zod';

type EmployeeValues = z.infer<typeof employeeSchema>;

export function EmployeesPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [detailTab, setDetailTab] = useState<'profile' | 'bank' | 'documents'>('profile');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Edit employee form state
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone_number: '',
    tin_number: '',
    national_id: '',
    social_security_scheme: 'NSSF' as 'NSSF' | 'PSSSF' | 'NONE',
    social_security_number: '',
    employment_type: 'full_time' as Employee['employment_type'],
    branch_id: '',
    department_id: '',
    position_id: '',
  });

  // Bank account form state
  const [bankForm, setBankForm] = useState<{
    payment_method: EmployeeBankAccount['payment_method'];
    bank_name: string;
    mobile_money_provider: string;
    account_name: string;
    account_number: string;
  }>({
    payment_method: 'bank_transfer',
    bank_name: 'CRDB Bank',
    mobile_money_provider: 'M-Pesa',
    account_name: '',
    account_number: '',
  });

  // Document upload state
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('contract');
  const [docVisible, setDocVisible] = useState(true);

  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });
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

  const bankAccountsQ = useQuery({
    queryKey: ['employeeBanks', companyId, selectedEmp?.id],
    queryFn: () => fetchEmployeeBankAccounts(companyId!, selectedEmp!.id),
    enabled: Boolean(companyId && selectedEmp?.id && hasPermission('employees.bank.view')),
  });

  const documentsQ = useQuery({
    queryKey: ['employeeDocs', companyId, selectedEmp?.id],
    queryFn: () => fetchEmployeeDocuments(companyId!, selectedEmp!.id),
    enabled: Boolean(companyId && selectedEmp?.id),
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<EmployeeValues>({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      employmentType: 'full_time',
      socialSecurityScheme: 'NSSF',
      employmentDate: new Date().toISOString().slice(0, 10),
    },
  });

  const openCreateModal = () => {
    const nextNum = `EMP-${String((employeesQ.data?.length ?? 0) + 1).padStart(3, '0')}`;
    setValue('employeeNumber', nextNum);
    setValue('branchId', branchesQ.data?.[0]?.id ?? '');
    setCreateOpen(true);
  };

  const openEmployeeDetail = (emp: Employee) => {
    setSelectedEmp(emp);
    setDetailTab('profile');
    setEditForm({
      first_name: emp.first_name,
      last_name: emp.last_name,
      email: emp.email ?? '',
      phone_number: emp.phone_number ?? '',
      tin_number: emp.tin_number ?? '',
      national_id: emp.national_id ?? '',
      social_security_scheme: emp.social_security_scheme ?? 'NSSF',
      social_security_number: emp.social_security_number ?? '',
      employment_type: emp.employment_type,
      branch_id: emp.branch_id ?? '',
      department_id: emp.department_id ?? '',
      position_id: emp.position_id ?? '',
    });
    setBankForm((b) => ({ ...b, account_name: emp.full_name, account_number: '' }));
  };

  const createMut = useMutation({
    mutationFn: (v: EmployeeValues) =>
      createEmployee(companyId!, {
        employee_number: v.employeeNumber.trim().toUpperCase(),
        first_name: v.firstName.trim(),
        middle_name: v.middleName?.trim() || null,
        last_name: v.lastName.trim(),
        email: v.email?.trim() || null,
        phone_number: v.phoneNumber?.trim() || null,
        date_of_birth: v.dateOfBirth || null,
        national_id: v.nationalId || null,
        tin_number: v.tinNumber || null,
        social_security_scheme: v.socialSecurityScheme,
        social_security_number: v.socialSecurityNumber || null,
        residential_address: v.residentialAddress || null,
        employment_date: v.employmentDate,
        employment_type: v.employmentType,
        branch_id: v.branchId || null,
        department_id: v.departmentId || null,
        position_id: v.positionId || null,
        work_location: v.workLocation || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', companyId] });
      setFeedback({ tone: 'success', text: 'Employee added successfully.' });
      reset();
      setCreateOpen(false);
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to add employee' }),
  });

  const updateMut = useMutation({
    mutationFn: () =>
      updateEmployee(companyId!, selectedEmp!.id, {
        first_name: editForm.first_name.trim(),
        last_name: editForm.last_name.trim(),
        email: editForm.email.trim() || null,
        phone_number: editForm.phone_number.trim() || null,
        tin_number: editForm.tin_number.trim() || null,
        national_id: editForm.national_id.trim() || null,
        social_security_scheme: editForm.social_security_scheme,
        social_security_number: editForm.social_security_number.trim() || null,
        employment_type: editForm.employment_type,
        branch_id: editForm.branch_id || null,
        department_id: editForm.department_id || null,
        position_id: editForm.position_id || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', companyId] });
      setFeedback({ tone: 'success', text: 'Employee profile updated.' });
      setSelectedEmp(null);
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to update employee' }),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: Employee['employment_status']; reason?: string }) =>
      updateEmployeeStatus(companyId!, id, status, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', companyId] });
      setFeedback({ tone: 'success', text: 'Employee status updated.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to update status' }),
  });

  const addBankMut = useMutation({
    mutationFn: () =>
      addEmployeeBankAccount(companyId!, selectedEmp!.id, {
        payment_method: bankForm.payment_method,
        bank_name: bankForm.payment_method === 'bank_transfer' ? bankForm.bank_name : null,
        mobile_money_provider: bankForm.payment_method === 'mobile_money' ? bankForm.mobile_money_provider : null,
        account_name: bankForm.account_name.trim(),
        account_number: bankForm.account_number.trim(),
        is_primary: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employeeBanks', companyId, selectedEmp?.id] });
      setBankForm((b) => ({ ...b, account_number: '' }));
      setFeedback({ tone: 'success', text: 'Payout account saved.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to save account' }),
  });

  const deleteBankMut = useMutation({
    mutationFn: (accountId: string) => deleteEmployeeBankAccount(companyId!, accountId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employeeBanks', companyId, selectedEmp?.id] });
    },
  });

  const uploadDocMut = useMutation({
    mutationFn: async (file: File) =>
      uploadEmployeeDocument({
        companyId: companyId!,
        employeeId: selectedEmp!.id,
        file,
        title: docTitle.trim() || file.name,
        category: docCategory,
        visibleToEmployee: docVisible,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employeeDocs', companyId, selectedEmp?.id] });
      setDocTitle('');
      setFeedback({ tone: 'success', text: 'Document uploaded securely.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Document upload failed' }),
  });

  const employees = employeesQ.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== 'all' && e.employment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.employee_number.toLowerCase().includes(q) ||
        (e.email ?? '').toLowerCase().includes(q) ||
        (e.department?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  const handleBulkImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !companyId) return;
    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer);
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) throw new Error('No sheet found in uploaded file.');
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[firstSheet]!);
      let created = 0;
      for (const row of rows) {
        if (!row.employee_number || !row.first_name || !row.last_name) continue;
        await createEmployee(companyId, {
          employee_number: String(row.employee_number).trim().toUpperCase(),
          first_name: String(row.first_name).trim(),
          last_name: String(row.last_name).trim(),
          email: row.email ? String(row.email).trim() : null,
          phone_number: row.phone_number ? String(row.phone_number).trim() : null,
          employment_date: row.employment_date || new Date().toISOString().slice(0, 10),
          employment_type: 'full_time',
          social_security_scheme: 'NSSF',
        });
        created++;
      }
      void queryClient.invalidateQueries({ queryKey: ['employees', companyId] });
      setFeedback({ tone: 'success', text: `Imported ${created} employees from ${file.name}.` });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Bulk import failed' });
    } finally {
      event.target.value = '';
    }
  };

  const handleOpenDocument = async (storagePath: string) => {
    try {
      const url = await getEmployeeDocumentSignedUrl(storagePath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to open document' });
    }
  };

  const exportRows = filtered.map((e) => ({
    EmployeeNumber: e.employee_number,
    FullName: e.full_name,
    Email: e.email ?? '',
    Phone: e.phone_number ?? '',
    Department: e.department?.name ?? '',
    Position: e.position?.title ?? '',
    Branch: e.branch?.name ?? '',
    Type: e.employment_type,
    Status: e.employment_status,
    EmploymentDate: e.employment_date,
  }));

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Add staff, edit profiles, manage bank or mobile money accounts, and store contracts securely."
        actions={
          <>
            {hasPermission('employees.create') && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={handleBulkImport}
                />
                <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-4 w-4" />
                  Import
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToExcel('macroll-employees', 'Employees', exportRows)}
              disabled={filtered.length === 0}
            >
              <Download className="h-4 w-4" />
              Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv('macroll-employees', exportRows)}
              disabled={filtered.length === 0}
            >
              CSV
            </Button>
            {hasPermission('employees.create') && (
              <Button variant="accent" size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add Employee
              </Button>
            )}
          </>
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by name, ID, email, or department..."
            className="sm:w-80"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="macroll-input sm:w-44"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="on_leave">On Leave</option>
            <option value="suspended">Suspended</option>
            <option value="terminated">Terminated</option>
          </select>
        </div>

        {employeesQ.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No employees yet"
            description="Add your first employee or import a CSV/Excel file with columns: employee_number, first_name, last_name, email, phone_number."
            action={
              hasPermission('employees.create') && (
                <Button variant="accent" onClick={openCreateModal}>
                  Add First Employee
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">ID</th>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4">Role &amp; Department</th>
                  <th className="py-2.5 pr-4">Branch</th>
                  <th className="py-2.5 pr-4">Start Date</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((emp) => (
                  <tr
                    key={emp.id}
                    onClick={() => openEmployeeDetail(emp)}
                    className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">{emp.employee_number}</td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{emp.full_name}</p>
                      <p className="text-xs text-mutedInk">
                        {emp.email || maskPhoneNumber(emp.phone_number)}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <p className="font-medium text-ink">{emp.position?.title ?? 'Staff'}</p>
                      <p className="text-mutedInk">{emp.department?.name ?? 'General'}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-mutedInk">{emp.branch?.name ?? '—'}</td>
                    <td className="py-3 pr-4 text-xs text-mutedInk">{formatDate(emp.employment_date)}</td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(emp.employment_status)}>
                        {emp.employment_status.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEmployeeDetail(emp)}>
                          Manage
                        </Button>
                        {hasPermission('employees.delete') && emp.employment_status === 'active' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              statusMut.mutate({ id: emp.id, status: 'terminated', reason: 'Terminated by HR' })
                            }
                            title="Terminate employee"
                          >
                            <UserX className="h-4 w-4 text-rose-600" />
                          </Button>
                        )}
                        {hasPermission('employees.edit') && emp.employment_status === 'terminated' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              statusMut.mutate({ id: emp.id, status: 'active', reason: 'Reactivated by HR' })
                            }
                            title="Reactivate employee"
                          >
                            <UserCheck className="h-4 w-4 text-emeraldBrand" />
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

      {/* Add Employee Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Employee"
        description="Fill in basic details now — you can add bank accounts and documents anytime."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit((v) => createMut.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Employee No. *</label>
              <input className="macroll-input font-mono" placeholder="EMP-001" {...register('employeeNumber')} />
              {errors.employeeNumber && <p className="mt-1 text-xs text-rose-600">{errors.employeeNumber.message}</p>}
            </div>
            <div>
              <label className="macroll-label">First Name *</label>
              <input className="macroll-input" placeholder="Amina" {...register('firstName')} />
              {errors.firstName && <p className="mt-1 text-xs text-rose-600">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="macroll-label">Last Name *</label>
              <input className="macroll-input" placeholder="Hassan" {...register('lastName')} />
              {errors.lastName && <p className="mt-1 text-xs text-rose-600">{errors.lastName.message}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Work Email</label>
              <input type="email" className="macroll-input" placeholder="amina@company.co.tz" {...register('email')} />
            </div>
            <div>
              <label className="macroll-label">Phone Number</label>
              <input className="macroll-input" placeholder="+255712345678" {...register('phoneNumber')} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Branch</label>
              <select className="macroll-input" {...register('branchId')}>
                <option value="">Select branch</option>
                {(branchesQ.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="macroll-label">Department</label>
              <select className="macroll-input" {...register('departmentId')}>
                <option value="">Select department</option>
                {(deptsQ.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="macroll-label">Job Position</label>
              <select className="macroll-input" {...register('positionId')}>
                <option value="">Select position</option>
                {(positionsQ.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Start Date *</label>
              <input type="date" className="macroll-input" {...register('employmentDate')} />
            </div>
            <div>
              <label className="macroll-label">Contract Type</label>
              <select className="macroll-input" {...register('employmentType')}>
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contract">Contract</option>
                <option value="intern">Intern</option>
                <option value="casual">Casual</option>
              </select>
            </div>
            <div>
              <label className="macroll-label">Pension Fund</label>
              <select className="macroll-input" {...register('socialSecurityScheme')}>
                <option value="NSSF">NSSF</option>
                <option value="PSSSF">PSSSF</option>
                <option value="NONE">Exempt / None</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">TIN Number (Optional)</label>
              <input className="macroll-input" placeholder="123-456-789" {...register('tinNumber')} />
            </div>
            <div>
              <label className="macroll-label">NIDA / National ID (Optional)</label>
              <input className="macroll-input" {...register('nationalId')} />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" loading={createMut.isPending}>
              Save Employee
            </Button>
          </div>
        </form>
      </Modal>

      {/* Employee Profile Detail Modal (Edit, Bank/Mobile Money, Documents) */}
      <Modal
        open={Boolean(selectedEmp)}
        onClose={() => setSelectedEmp(null)}
        title={selectedEmp ? `${selectedEmp.full_name} (${selectedEmp.employee_number})` : 'Employee Profile'}
        description="View and update employee details, salary payout accounts, and documents."
        maxWidth="max-w-2xl"
      >
        {selectedEmp && (
          <div>
            <div className="mb-5 flex gap-1.5 border-b border-slate-200 pb-3">
              {(
                [
                  { id: 'profile' as const, label: 'Details', icon: Building },
                  ...(hasPermission('employees.bank.view')
                    ? [{ id: 'bank' as const, label: 'Bank & Mobile Money', icon: Landmark }]
                    : []),
                  { id: 'documents' as const, label: 'Documents', icon: FileText },
                ]
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      detailTab === t.id ? 'bg-navy text-white' : 'text-mutedInk hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {detailTab === 'profile' && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">First Name</label>
                    <input
                      className="macroll-input"
                      value={editForm.first_name}
                      onChange={(e) => setEditForm((f) => ({ ...f, first_name: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="macroll-label">Last Name</label>
                    <input
                      className="macroll-input"
                      value={editForm.last_name}
                      onChange={(e) => setEditForm((f) => ({ ...f, last_name: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">Email</label>
                    <input
                      type="email"
                      className="macroll-input"
                      value={editForm.email}
                      onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="macroll-label">Phone Number</label>
                    <input
                      className="macroll-input"
                      value={editForm.phone_number}
                      onChange={(e) => setEditForm((f) => ({ ...f, phone_number: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="macroll-label">Branch</label>
                    <select
                      className="macroll-input"
                      value={editForm.branch_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, branch_id: e.target.value }))}
                    >
                      <option value="">None</option>
                      {(branchesQ.data ?? []).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="macroll-label">Department</label>
                    <select
                      className="macroll-input"
                      value={editForm.department_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, department_id: e.target.value }))}
                    >
                      <option value="">None</option>
                      {(deptsQ.data ?? []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="macroll-label">Position</label>
                    <select
                      className="macroll-input"
                      value={editForm.position_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, position_id: e.target.value }))}
                    >
                      <option value="">None</option>
                      {(positionsQ.data ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="macroll-label">Pension Fund</label>
                    <select
                      className="macroll-input"
                      value={editForm.social_security_scheme}
                      onChange={(e) =>
                        setEditForm((f) => ({
                          ...f,
                          social_security_scheme: e.target.value as 'NSSF' | 'PSSSF' | 'NONE',
                        }))
                      }
                    >
                      <option value="NSSF">NSSF</option>
                      <option value="PSSSF">PSSSF</option>
                      <option value="NONE">Exempt / None</option>
                    </select>
                  </div>
                  <div>
                    <label className="macroll-label">TIN Number</label>
                    <input
                      className="macroll-input"
                      value={editForm.tin_number}
                      onChange={(e) => setEditForm((f) => ({ ...f, tin_number: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="macroll-label">NIDA / ID</label>
                    <input
                      className="macroll-input"
                      value={editForm.national_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, national_id: e.target.value }))}
                    />
                  </div>
                </div>

                {hasPermission('employees.edit') && (
                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <Button variant="outline" onClick={() => setSelectedEmp(null)}>
                      Close
                    </Button>
                    <Button variant="accent" loading={updateMut.isPending} onClick={() => updateMut.mutate()}>
                      Save Changes
                    </Button>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'bank' && (
              <div className="space-y-4">
                {(bankAccountsQ.data ?? []).length === 0 ? (
                  <p className="text-xs text-mutedInk">No bank or mobile money payout accounts added yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(bankAccountsQ.data ?? []).map((acct) => (
                      <div key={acct.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                        <div className="text-xs">
                          <p className="font-semibold text-navy">
                            {acct.payment_method === 'mobile_money'
                              ? acct.mobile_money_provider || 'Mobile Money'
                              : acct.bank_name || acct.payment_method.replace('_', ' ')}
                          </p>
                          <p className="text-mutedInk">
                            {acct.account_name} • <span className="font-mono">{acct.account_number}</span>
                          </p>
                        </div>
                        {hasPermission('employees.bank.manage') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deleteBankMut.mutate(acct.id)}
                            title="Remove account"
                          >
                            <Trash2 className="h-4 w-4 text-rose-600" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {hasPermission('employees.bank.manage') && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <p className="text-xs font-semibold text-navy">Add Payout Account</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="macroll-label">Method</label>
                        <select
                          className="macroll-input"
                          value={bankForm.payment_method}
                          onChange={(e) =>
                            setBankForm((b) => ({
                              ...b,
                              payment_method: e.target.value as EmployeeBankAccount['payment_method'],
                            }))
                          }
                        >
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="mobile_money">Mobile Money</option>
                          <option value="cash">Cash</option>
                          <option value="cheque">Cheque</option>
                        </select>
                      </div>
                      {bankForm.payment_method === 'bank_transfer' && (
                        <div>
                          <label className="macroll-label">Bank Name</label>
                          <input
                            className="macroll-input"
                            placeholder="CRDB, NMB, NBC, Stanbic..."
                            value={bankForm.bank_name}
                            onChange={(e) => setBankForm((b) => ({ ...b, bank_name: e.target.value }))}
                          />
                        </div>
                      )}
                      {bankForm.payment_method === 'mobile_money' && (
                        <div>
                          <label className="macroll-label">Provider</label>
                          <select
                            className="macroll-input"
                            value={bankForm.mobile_money_provider}
                            onChange={(e) => setBankForm((b) => ({ ...b, mobile_money_provider: e.target.value }))}
                          >
                            <option value="M-Pesa">M-Pesa (Vodacom)</option>
                            <option value="Mixx by Yas">Mixx by Yas (Tigo Pesa)</option>
                            <option value="Airtel Money">Airtel Money</option>
                            <option value="HaloPesa">HaloPesa</option>
                          </select>
                        </div>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="macroll-label">Account Holder Name</label>
                        <input
                          className="macroll-input"
                          value={bankForm.account_name}
                          onChange={(e) => setBankForm((b) => ({ ...b, account_name: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="macroll-label">
                          {bankForm.payment_method === 'mobile_money' ? 'Phone Number' : 'Account Number'}
                        </label>
                        <input
                          className="macroll-input font-mono"
                          placeholder={bankForm.payment_method === 'mobile_money' ? '+255754...' : '0150...'}
                          value={bankForm.account_number}
                          onChange={(e) => setBankForm((b) => ({ ...b, account_number: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="accent"
                        loading={addBankMut.isPending}
                        disabled={!bankForm.account_name.trim() || !bankForm.account_number.trim()}
                        onClick={() => addBankMut.mutate()}
                      >
                        Save Account
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'documents' && (
              <div className="space-y-4">
                {(documentsQ.data ?? []).length === 0 ? (
                  <p className="text-xs text-mutedInk">No documents uploaded for this employee yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(documentsQ.data ?? []).map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                        <div className="text-xs">
                          <p className="font-semibold text-navy">{doc.title}</p>
                          <p className="text-mutedInk capitalize">
                            {doc.category} • {formatDate(doc.created_at)}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => void handleOpenDocument(doc.storage_path)}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          View
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {hasPermission('employees.edit') && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <p className="text-xs font-semibold text-navy">Upload Document (Contract, ID, Certificate)</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="macroll-label">Document Title</label>
                        <input
                          className="macroll-input"
                          placeholder="Employment Contract 2026"
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="macroll-label">Category</label>
                        <select
                          className="macroll-input"
                          value={docCategory}
                          onChange={(e) => setDocCategory(e.target.value)}
                        >
                          <option value="contract">Contract</option>
                          <option value="id">National ID / Passport</option>
                          <option value="certificate">Certificate</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-ink">
                        <input
                          type="checkbox"
                          checked={docVisible}
                          onChange={(e) => setDocVisible(e.target.checked)}
                        />
                        Visible to employee in self-service portal
                      </label>
                      <input
                        ref={docFileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadDocMut.mutate(file);
                          e.target.value = '';
                        }}
                      />
                      <Button
                        size="sm"
                        variant="accent"
                        loading={uploadDocMut.isPending}
                        onClick={() => docFileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Choose File &amp; Upload
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
