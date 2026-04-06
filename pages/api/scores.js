import supabase from '../../lib/supabase'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Midnight UTC today
  const todayUTC = new Date()
  todayUTC.setUTCHours(0, 0, 0, 0)
  const todayStr = todayUTC.toISOString()

  const [
    { data: scores1p,   error: err1 },
    { data: scores2p,   error: err2 },
    { data: today1p,    error: err3 },
    { data: today2p,    error: err4 },
  ] = await Promise.all([
    supabase.from('highscores_1p').select('username, score').order('score', { ascending: false }).limit(10),
    supabase.from('highscores_2p').select('username, score').order('score', { ascending: false }).limit(10),
    supabase.from('highscores_1p').select('username, score').gte('created_at', todayStr).order('score', { ascending: false }).limit(1),
    supabase.from('highscores_2p').select('username, score').gte('created_at', todayStr).order('score', { ascending: false }).limit(1),
  ])

  if (err1 || err2 || err3 || err4) {
    return res.status(500).json({ error: 'Failed to fetch scores' })
  }

  res.json({
    scores1p:  scores1p  ?? [],
    scores2p:  scores2p  ?? [],
    today1p:   today1p?.[0]  ?? null,
    today2p:   today2p?.[0]  ?? null,
  })
}
