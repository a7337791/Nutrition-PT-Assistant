import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
      },
    },
  );
}

function cleanText(value: unknown) {
  return String(value ?? '').trim();
}

// Social links: only known keys, only http(s) URLs (the database re-checks the same rule).
const SOCIAL_KEYS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x'];

function cleanSocial(value: unknown): Record<string, string> | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid social links');
  }
  const out: Record<string, string> = {};
  for (const key of SOCIAL_KEYS) {
    const raw = cleanText((value as Record<string, unknown>)[key]);
    if (!raw) continue;
    if (!/^https?:\/\/[^\s<>"']{1,190}$/.test(raw)) {
      throw new Error('Invalid social link: ' + key);
    }
    out[key] = raw;
  }
  return Object.keys(out).length ? out : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: corsHeaders,
    });
  }

  if (req.method !== 'POST') {
    return json(
      { error: 'Method not allowed' },
      405,
    );
  }

  try {
    const authHeader = req.headers.get('Authorization');

    if (!authHeader?.startsWith('Bearer ')) {
      return json(
        { error: 'Missing authorization' },
        401,
      );
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return json(
        { error: 'Missing authorization token' },
        401,
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey =
     Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      console.error(
        'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY',
      );

      return json(
        { error: 'Server configuration error' },
        500,
      );
    }

    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // -------------------------------------------------------
    // Authenticate caller
    // -------------------------------------------------------

    const {
      data: { user: caller },
      error: callerError,
    } = await adminClient.auth.getUser(token);

    if (callerError || !caller) {
      return json(
        { error: 'Unauthorized' },
        401,
      );
    }

    // -------------------------------------------------------
    // Verify admin
    // -------------------------------------------------------

    const {
      data: callerProfile,
      error: profileError,
    } = await adminClient
      .from('profiles')
      .select('id, role, active')
      .eq('id', caller.id)
      .maybeSingle();

    if (profileError) {
      console.error(profileError);

      return json(
        { error: 'Unable to verify admin account' },
        500,
      );
    }

    if (
      !callerProfile ||
      callerProfile.role !== 'admin' ||
      callerProfile.active !== true
    ) {
      return json(
        { error: 'Admin access required' },
        403,
      );
    }

    // -------------------------------------------------------
    // Parse body
    // -------------------------------------------------------

    let body: Record<string, unknown>;

    try {
      body = await req.json();
    } catch {
      return json(
        { error: 'Invalid JSON body' },
        400,
      );
    }

    const action = cleanText(body.action);

    // =======================================================
    // LIST USERS
    // =======================================================

    if (action === 'list') {
      const {
        data: profiles,
        error: profilesError,
      } = await adminClient
        .from('profiles')
        .select(
          'id,full_name,role,active,created_at,phone,social',
        )
        .order(
          'created_at',
          { ascending: false },
        );

      if (profilesError) {
        throw profilesError;
      }

      const {
        data: authUsers,
        error: authError,
      } = await adminClient.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });

      if (authError) {
        throw authError;
      }

      const emailById = new Map(
        (authUsers.users ?? []).map(
          (user) => [
            user.id,
            user.email ?? '',
          ],
        ),
      );

      const users = (profiles ?? []).map(
        (profile) => ({
          ...profile,
          email:
            emailById.get(profile.id) ?? '',
        }),
      );

      return json({
        users,
      });
    }

    // =======================================================
    // CREATE TRAINER
    // =======================================================

    if (action === 'create') {
      const fullName =
        cleanText(body.full_name);

      const email =
        cleanText(body.email).toLowerCase();

      const password =
        String(body.password ?? '');

      const phone = cleanText(body.phone).slice(0, 30) || null;
      let social: Record<string, string> | null = null;
      try {
        social = cleanSocial(body.social);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }

      if (!fullName) {
        return json(
          { error: 'اسم المدرب مطلوب.' },
          400,
        );
      }

      if (!email) {
        return json(
          { error: 'البريد الإلكتروني مطلوب.' },
          400,
        );
      }

      if (password.length < 8) {
        return json(
          {
            error:
              'كلمة المرور يجب أن تكون 8 أحرف على الأقل.',
          },
          400,
        );
      }

      const {
        data,
        error,
      } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: fullName,
          },
        });

      if (error) {
        throw error;
      }

      if (!data.user) {
        return json(
          { error: 'فشل إنشاء المستخدم.' },
          500,
        );
      }

      // schema.sql installs an auth.users trigger that creates the profile.
      // Verify it exists, then normalize it to a trainer.
      let {
        data: profile,
        error: profileReadError,
      } = await adminClient
        .from('profiles')
        .select('id')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileReadError) {
        await adminClient.auth.admin.deleteUser(
          data.user.id,
        );
        throw profileReadError;
      }

      if (!profile) {
        const {
          error: profileInsertError,
        } = await adminClient
          .from('profiles')
          .insert({
            id: data.user.id,
            full_name: fullName,
            role: 'trainer',
            active: true,
            phone,
            social,
          });

        if (profileInsertError) {
          await adminClient.auth.admin.deleteUser(
            data.user.id,
          );
          throw profileInsertError;
        }
      } else {
        const {
          error: profileUpdateError,
        } = await adminClient
          .from('profiles')
          .update({
            full_name: fullName,
            role: 'trainer',
            active: true,
            phone,
            social,
          })
          .eq('id', data.user.id);

        if (profileUpdateError) {
          await adminClient.auth.admin.deleteUser(
            data.user.id,
          );
          throw profileUpdateError;
        }
      }

      return json({
        success: true,
        user_id: data.user.id,
      });
    }

    // =======================================================
    // ACTIVATE / DEACTIVATE TRAINER
    // =======================================================

    if (action === 'set_active') {
      const userId =
        cleanText(body.user_id);

      if (!userId) {
        return json(
          { error: 'معرف المستخدم مطلوب.' },
          400,
        );
      }

      if (userId === caller.id) {
        return json(
          {
            error:
              'لا يمكن تعديل حالة حساب المسؤول الحالي.',
          },
          400,
        );
      }

      if (typeof body.active !== 'boolean') {
        return json(
          { error: 'قيمة active غير صحيحة.' },
          400,
        );
      }

      const {
        data: target,
        error: targetError,
      } =
        await adminClient
          .from('profiles')
          .select('id,role')
          .eq('id', userId)
          .maybeSingle();

      if (targetError) {
        throw targetError;
      }

      if (!target) {
        return json(
          { error: 'المستخدم غير موجود.' },
          404,
        );
      }

      if (target.role !== 'trainer') {
        return json(
          {
            error:
              'يمكن تغيير حالة حسابات المدربين فقط.',
          },
          400,
        );
      }

      const {
        error: updateError,
      } =
        await adminClient
          .from('profiles')
          .update({
            active: body.active,
          })
          .eq('id', userId)
          .eq('role', 'trainer');

      if (updateError) {
        throw updateError;
      }

      return json({
        success: true,
      });
    }

    // =======================================================
    // DELETE TRAINER
    // =======================================================

    if (action === 'delete') {
      const userId =
        cleanText(body.user_id);

      if (!userId) {
        return json(
          { error: 'معرف المستخدم مطلوب.' },
          400,
        );
      }

      if (userId === caller.id) {
        return json(
          {
            error:
              'لا يمكن حذف حساب المسؤول الحالي.',
          },
          400,
        );
      }

      const {
        data: target,
        error: targetError,
      } =
        await adminClient
          .from('profiles')
          .select('id,role')
          .eq('id', userId)
          .maybeSingle();

      if (targetError) {
        throw targetError;
      }

      if (!target) {
        return json(
          { error: 'المستخدم غير موجود.' },
          404,
        );
      }

      if (target.role === 'admin') {
        return json(
          {
            error:
              'لا يمكن حذف حساب مسؤول من هذه اللوحة.',
          },
          400,
        );
      }

      // clients.trainer_id is ON DELETE RESTRICT, so remove the trainer's
      // clients first. Their InBody records and nutrition data cascade.
      const {
        error: deleteClientsError,
      } = await adminClient
        .from('clients')
        .delete()
        .eq('trainer_id', userId);

      if (deleteClientsError) {
        throw deleteClientsError;
      }

      const {
        error: deleteError,
      } =
        await adminClient.auth.admin.deleteUser(
          userId,
        );

      if (deleteError) {
        throw deleteError;
      }

      return json({
        success: true,
      });
    }

    // =======================================================
    // UPDATE TRAINER PROFILE  (admin only; role can never be changed here)
    // =======================================================

    if (action === 'update_profile') {
      const userId = cleanText(body.user_id);

      if (!userId) {
        return json({ error: 'معرف المستخدم مطلوب.' }, 400);
      }

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('id,role')
        .eq('id', userId)
        .maybeSingle();

      if (targetError) throw targetError;

      if (!target) {
        return json({ error: 'المستخدم غير موجود.' }, 404);
      }

      if (target.role !== 'trainer') {
        return json({ error: 'يمكن تعديل حسابات المدربين فقط من هذه اللوحة.' }, 400);
      }

      const changes: Record<string, unknown> = {};

      if (body.full_name !== undefined) {
        const name = cleanText(body.full_name);
        if (!name) return json({ error: 'اسم المدرب مطلوب.' }, 400);
        if (name.length > 80) return json({ error: 'الاسم طويل جدًا.' }, 400);
        changes.full_name = name;
      }

      if (body.phone !== undefined) {
        const phone = cleanText(body.phone);
        if (phone.length > 30) return json({ error: 'رقم الهاتف طويل جدًا.' }, 400);
        changes.phone = phone || null;
      }

      if (body.social !== undefined) {
        try {
          changes.social = cleanSocial(body.social);
        } catch (e) {
          return json({ error: (e as Error).message }, 400);
        }
      }

      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') {
          return json({ error: 'قيمة active غير صحيحة.' }, 400);
        }
        changes.active = body.active;
      }

      if (!Object.keys(changes).length) {
        return json({ error: 'لا توجد تغييرات.' }, 400);
      }

      const { error: updateError } = await adminClient
        .from('profiles')
        .update(changes)
        .eq('id', userId)
        .eq('role', 'trainer');

      if (updateError) throw updateError;

      return json({ success: true });
    }

    // =======================================================
    // SET A NEW PASSWORD FOR A TRAINER (the old one is never read or shown)
    // =======================================================

    if (action === 'set_password') {
      const userId = cleanText(body.user_id);
      const password = String(body.password ?? '');

      if (!userId) {
        return json({ error: 'معرف المستخدم مطلوب.' }, 400);
      }

      if (password.length < 8 || password.length > 72) {
        return json({ error: 'كلمة المرور يجب أن تكون بين 8 و72 حرفًا.' }, 400);
      }

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('id,role')
        .eq('id', userId)
        .maybeSingle();

      if (targetError) throw targetError;

      if (!target) {
        return json({ error: 'المستخدم غير موجود.' }, 404);
      }

      if (target.role !== 'trainer') {
        return json({ error: 'يمكن تغيير كلمة مرور المدربين فقط من هذه اللوحة.' }, 400);
      }

      const { error: passwordError } = await adminClient.auth.admin.updateUserById(
        userId,
        { password },
      );

      if (passwordError) throw passwordError;

      return json({ success: true });
    }

    return json(
      {
        error:
          'Unknown action',
      },
      400,
    );

  } catch (error) {
    console.error(
      'admin-users error:',
      error,
    );

    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Server error',
      },
      500,
    );
  }
});