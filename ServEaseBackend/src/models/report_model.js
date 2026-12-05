const { supabase } = require('../config/supabase');
const { unwrap } = require('../utils/db');

const ADMIN_SELECT = `
  report_id, report_number, report_type, reporter_id, reporter_role,
  reported_user_id, reported_user_name, service_request_id, subject, details,
  attachments, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at,
  reporter:users!reports_reporter_id_fkey(name, username, role),
  reported_user:users!reports_reported_user_id_fkey(name, username, role)
`;

const create = async (fields) =>
  unwrap(await supabase.from('reports').insert(fields).select('*').single());

const findById = async (id) =>
  unwrap(await supabase.from('reports').select(ADMIN_SELECT).eq('report_id', id).maybeSingle());

const listForAdmin = async ({ tab, search, page, pageSize }) => {
  let query = supabase.from('reports').select(ADMIN_SELECT, { count: 'exact' });
  if (tab === 'user') query = query.eq('report_type', 'user_report');
  if (tab === 'system') query = query.eq('report_type', 'system_error');
  if (tab === 'resolved') query = query.eq('status', 'resolved');
  if (search) {
    // Commas/parentheses are PostgREST expression delimiters, not useful search text here.
    const term = search.replace(/[%",()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (term) {
      query = query.or(
        `subject.ilike.%${term}%,details.ilike.%${term}%,reported_user_name.ilike.%${term}%`
      );
    }
  }
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);
  const rows = unwrap({ data, error });
  return { rows: rows || [], total: count || 0 };
};

const updateStatus = async (id, { status, adminNote, reviewedBy }) =>
  unwrap(
    await supabase
      .from('reports')
      .update({
        status,
        admin_note: adminNote || null,
        reviewed_by: reviewedBy,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('report_id', id)
      .eq('status', 'pending')
      .select(ADMIN_SELECT)
      .maybeSingle()
  );

module.exports = { create, findById, listForAdmin, updateStatus };
