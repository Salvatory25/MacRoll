// ============================================================================
// MacRoll Supabase Edge Function: Company Staff Account Provisioning
// Allows authorized Company Owners / Admins (`users.manage` permission) to
// create or link team logins (HR Manager, Payroll Manager, Accountant,
// Department Manager, Supervisor, Employee) with instant access via /login.
// Strictly blocks creating Platform Super Admin accounts or cross-tenant access.
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ALLOWED_ROLE_CODES = new Set([
  'company_owner',
  'hr_manager',
  'payroll_manager',
  'accountant',
  'department_manager',
  'supervisor',
  'employee',
]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization');

    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header.' }, 401);
    }

    // 1. Authenticate caller with their own JWT
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: authErr,
    } = await callerClient.auth.getUser();
    if (authErr || !caller) {
      return jsonResponse({ error: 'Unauthorized session.' }, 401);
    }

    const body = (await req.json()) as {
      companyId?: string;
      fullName?: string;
      email?: string;
      phoneNumber?: string;
      password?: string;
      roleCode?: string;
      employeeId?: string | null;
    };

    const companyId = body.companyId?.trim() ?? '';
    const fullName = body.fullName?.trim() ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';
    const phoneNumber = body.phoneNumber?.trim() ?? '';
    const password = body.password ?? '';
    const roleCode = body.roleCode?.trim() ?? 'employee';
    const employeeId = body.employeeId?.trim() || null;

    if (!companyId) return jsonResponse({ error: 'companyId is required.' }, 400);
    if (fullName.length < 2) return jsonResponse({ error: 'Full name is required.' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Enter a valid email address.' }, 400);
    }
    if (!ALLOWED_ROLE_CODES.has(roleCode)) {
      return jsonResponse({ error: 'Invalid company role selected.' }, 400);
    }

    // 2. Verify caller has `users.manage` permission in this exact company
    const { data: hasPerm, error: permErr } = await callerClient.rpc('auth_has_permission', {
      p_company_id: companyId,
      p_permission_code: 'users.manage',
    });
    if (permErr || !hasPerm) {
      return jsonResponse({ error: 'You do not have permission to add team members to this company.' }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 3. Look up target role in `roles`
    const { data: roleRow, error: roleErr } = await adminClient
      .from('roles')
      .select('id, code, name')
      .eq('code', roleCode)
      .is('company_id', null)
      .single();

    if (roleErr || !roleRow) {
      return jsonResponse({ error: `Role "${roleCode}" not found.` }, 400);
    }

    // 4. Find existing profile by email OR create a new confirmed Auth user
    let targetUserId: string | null = null;
    let createdNewAccount = false;

    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .ilike('email', email)
      .maybeSingle();

    if (existingProfile?.id) {
      targetUserId = existingProfile.id as string;
    } else {
      if (password.length < 8) {
        return jsonResponse({ error: 'Temporary password must be at least 8 characters for a new account.' }, 400);
      }
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone_number: phoneNumber || null,
        },
      });
      if (createErr || !created.user) {
        return jsonResponse({ error: createErr?.message ?? 'Failed to create staff account.' }, 400);
      }
      targetUserId = created.user.id;
      createdNewAccount = true;
    }

    // 5. Upsert company_memberships row
    const { data: membership, error: memErr } = await adminClient
      .from('company_memberships')
      .upsert(
        {
          company_id: companyId,
          user_id: targetUserId,
          is_owner: false,
          status: 'active',
          invited_by: caller.id,
          joined_at: new Date().toISOString(),
        },
        { onConflict: 'company_id,user_id' },
      )
      .select('id')
      .single();

    if (memErr || !membership) {
      return jsonResponse({ error: memErr?.message ?? 'Failed to link team member.' }, 500);
    }

    // 6. Replace role assignment for this membership cleanly
    await adminClient.from('membership_roles').delete().eq('membership_id', membership.id);
    const { error: assignErr } = await adminClient.from('membership_roles').insert({
      company_id: companyId,
      membership_id: membership.id,
      role_id: roleRow.id,
      assigned_by: caller.id,
    });
    if (assignErr) {
      return jsonResponse({ error: assignErr.message }, 500);
    }

    // 7. Optionally link an employee record in this company to this user account
    if (employeeId) {
      await adminClient
        .from('employees')
        .update({ user_id: targetUserId })
        .eq('id', employeeId)
        .eq('company_id', companyId);
    }

    // 8. Record audit log
    await adminClient.from('audit_logs').insert({
      company_id: companyId,
      actor_user_id: caller.id,
      action: createdNewAccount ? 'team.member_created' : 'team.member_linked',
      entity_type: 'company_membership',
      entity_id: membership.id,
      metadata: {
        email,
        role_code: roleCode,
        employee_id: employeeId,
      },
    });

    return jsonResponse(
      {
        created: createdNewAccount,
        userId: targetUserId,
        membershipId: membership.id,
        roleName: roleRow.name,
      },
      201,
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to add team member.' },
      500,
    );
  }
});
