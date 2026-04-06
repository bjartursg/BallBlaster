import supabase from '../../lib/supabase'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const [{ data: scores1p, error: err1 }, { data: scores2p, error: err2 }] =
    await Promise.all([
      supabase
        .from('highscores_1p')
        .select('username, score')
        .order('score', { ascending: false })
        .limit(10),
      supabase
        .from('highscores_2p')
        .select('username, score')
        .order('score', { ascending: false })
        .limit(10),
    ])

  if (err1 || err2) {
    return res.status(500).json({ error: 'Failed to fetch scores' })
  }

  res.json({ scores1p: scores1p ?? [], scores2p: scores2p ?? [] })
}
