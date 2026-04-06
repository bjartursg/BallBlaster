import supabase from '../../lib/supabase'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { mode, score, username } = req.body

  if ((mode !== 1 && mode !== 2) || typeof score !== 'number' || !username) {
    return res.status(400).json({ error: 'Invalid request' })
  }

  const cleanName = String(username).trim().slice(0, 20)
  if (!cleanName) {
    return res.status(400).json({ error: 'Username required' })
  }

  const table = mode === 1 ? 'highscores_1p' : 'highscores_2p'

  // Server-side qualification check
  const limit = mode === 1 ? 10 : 5
  const { data: existing } = await supabase
    .from(table)
    .select('score')
    .order('score', { ascending: false })
    .limit(limit)

  const qualifies =
    !existing || existing.length < limit || score > existing[existing.length - 1].score

  if (!qualifies) {
    return res.json({ success: false, qualifies: false })
  }

  const { error } = await supabase.from(table).insert({ username: cleanName, score })

  if (error) {
    return res.status(500).json({ error: 'Failed to save score' })
  }

  res.json({ success: true, qualifies: true })
}
