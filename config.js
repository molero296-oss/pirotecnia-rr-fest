// Entrega solo los datos PÚBLICOS de Supabase
export function GET() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.startsWith('sb_secret_') || SUPABASE_ANON_KEY === process.env.SUPABASE_SECRET_KEY) {
    return Response.json({ error: 'Revisa SUPABASE_URL y SUPABASE_ANON_KEY en Vercel.' }, { status: 500 });
  }
  return Response.json({ SUPABASE_URL, SUPABASE_ANON_KEY });
}
