// ============================================================================
// MacRoll Supabase Edge Function: Company Admin Registration (Instant Session)
// Uses official Supabase Auth Admin API (`auth.admin.createUser`) server-side
// with `email_confirm: true` so newly registered Company Owners proceed straight
// into `/onboarding` without email-confirmation friction.
// Always creates ordinary tenant users (never Platform Super Admin).
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const body = (await req.json()) as {
      fullName?: string;
      email?: string;
      phoneNumber?: string;
      password?: string;
    };

    const fullName = body.fullName?.trim() ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';
    const phoneNumber = body.phoneNumber?.trim() ?? '';
    const password = body.password ?? '';

    if (fullName.length < 2) {
      return jsonResponse({ error: 'Full name is required.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Enter a valid work email address.' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: 'Password must be at least 8 characters.' }, 400);
    }

    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone_number: phoneNumber || null,
      },
    });

    if (error) {
      const status = error.message.toLowerCase().includes('already') ? 409 : 400;
      return jsonResponse({ error: error.message }, status);
    }

    return jsonResponse({ created: true, userId: data.user?.id }, 201);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to register account.' },
      500,
    );
  }
});
