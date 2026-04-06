import { useState, useEffect, useRef, useCallback } from 'react'
import Head from 'next/head'

// ─── Constants ────────────────────────────────────────────────────────────────

const W = 800
const H = 600
const PLAYER_SPEED = 5.2
const PLAYER_RADIUS = 20
const ENEMY_RADIUS = 15
const COIN_RADIUS = 10
const WHITE_BALL_MAX_LEVEL = 4
const REVIVE_FRAMES = 180      // 3 s at 60 fps
const REVIVE_RADIUS = PLAYER_RADIUS * 2.5

const LEVEL_COLORS = [
  '#dc3232', '#ff8c00', '#c8c800',
  '#b400dc', '#00b4dc', '#dc0078',
  '#ff5000', '#6400ff', '#00dc96',
  '#dc6400',
]

// ─── Pure game helpers ────────────────────────────────────────────────────────

function ptsPerLevel(mode) { return mode === 2 ? 10 : 5 }
function getLevel(score, mode) { return Math.floor(score / ptsPerLevel(mode)) + 1 }
function levelColor(lvl) { return LEVEL_COLORS[(lvl - 1) % LEVEL_COLORS.length] }
function baseSpeed(lvl) { return 4.55 + (lvl - 1) * 0.65 }
function spawnInterval(lvl) { return Math.max(15, 45 - (lvl - 1) * 5) }

function spawnEnemy(tx, ty, lvl) {
  const side = Math.floor(Math.random() * 4)
  let x, y
  if      (side === 0) { x = Math.random() * W; y = -ENEMY_RADIUS }
  else if (side === 1) { x = Math.random() * W; y = H + ENEMY_RADIUS }
  else if (side === 2) { x = -ENEMY_RADIUS;     y = Math.random() * H }
  else                 { x = W + ENEMY_RADIUS;  y = Math.random() * H }

  const angle = Math.atan2(ty - y, tx - x) + (Math.random() - 0.5) * 0.6
  const isWhite = Math.random() < 0.10
  const spd = isWhite
    ? baseSpeed(Math.min(lvl, WHITE_BALL_MAX_LEVEL)) * 1.3
    : baseSpeed(lvl) + (Math.random() - 0.5) * 0.6

  return {
    x, y,
    dx: Math.cos(angle) * spd,
    dy: Math.sin(angle) * spd,
    color: isWhite ? '#ffffff' : levelColor(lvl),
  }
}

function spawnCoin() {
  return {
    x: 60 + Math.random() * (W - 120),
    y: 60 + Math.random() * (H - 120),
  }
}

function newGame(mode) {
  const players = mode === 1
    ? [{ x: W / 2,       y: H / 2, alive: true, revive: null }]
    : [{ x: W / 3,       y: H / 2, alive: true, revive: null },
       { x: (2 * W) / 3, y: H / 2, alive: true, revive: null }]
  return {
    mode,
    players,
    enemies: [],
    coins: mode === 1 ? [spawnCoin()] : [spawnCoin(), spawnCoin()],
    score: 0,
    spawnTimer: 0,
  }
}

// ─── Canvas renderer ──────────────────────────────────────────────────────────

function glow(ctx, color, blur, fn) {
  ctx.shadowColor = color
  ctx.shadowBlur  = blur
  fn()
  ctx.shadowBlur  = 0
  ctx.shadowColor = 'transparent'
}

function renderFrame(ctx, g) {
  ctx.fillStyle = '#141414'
  ctx.fillRect(0, 0, W, H)

  // Coins — bright green neon
  for (const c of g.coins) {
    glow(ctx, '#00ff44', 10, () => {
      ctx.beginPath()
      ctx.arc(c.x, c.y, COIN_RADIUS, 0, Math.PI * 2)
      ctx.fillStyle = '#32dc32'
      ctx.fill()
    })
  }

  // Enemies — glow matches their color
  for (const e of g.enemies) {
    glow(ctx, e.color, 12, () => {
      ctx.beginPath()
      ctx.arc(e.x, e.y, ENEMY_RADIUS, 0, Math.PI * 2)
      ctx.fillStyle = e.color
      ctx.fill()
    })
  }

  // Players
  for (let i = 0; i < g.players.length; i++) {
    const p = g.players[i]
    if (p.alive) {
      const fill  = i === 0 ? '#78ff78' : '#22aa22'
      const halo  = i === 0 ? '#00ff88' : '#00cc44'
      glow(ctx, halo, 16, () => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2)
        ctx.fillStyle = fill
        ctx.fill()
      })
    } else if (g.mode === 2 && p.revive) {
      // Revive ring
      glow(ctx, '#64ff64', 10, () => {
        ctx.beginPath()
        ctx.arc(p.revive.x, p.revive.y, REVIVE_RADIUS, 0, Math.PI * 2)
        ctx.strokeStyle = '#64ff64'
        ctx.lineWidth = 2
        ctx.stroke()
      })
      // Countdown (3 → 1)
      const secs = Math.max(0, 3 - Math.floor(p.revive.timer / 60))
      ctx.font = '20px monospace'
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.fillText(String(secs), p.revive.x, p.revive.y + 7)
    }
  }

  // HUD
  const lvl = getLevel(g.score, g.mode)
  ctx.shadowBlur = 0
  ctx.textAlign = 'left'
  ctx.font = '22px monospace'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(`Score: ${g.score}`, 10, 28)
  ctx.fillStyle = levelColor(lvl)
  ctx.fillText(`Level: ${lvl}`, 10, 56)
}

// ─── React component ──────────────────────────────────────────────────────────

export default function Home() {
  const canvasRef    = useRef(null)
  const gameRef      = useRef(null)
  const keysRef      = useRef({})
  const onGameOverRef = useRef(null)

  // 'menu' | 'playing' | 'gameover'
  const [phase, setPhase]           = useState('menu')
  const [gameMode, setGameMode]     = useState(1)
  const [finalScore, setFinalScore] = useState(0)
  const [finalLevel, setFinalLevel] = useState(1)
  const [showModal, setShowModal]   = useState(false)
  const [username, setUsername]     = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitMsg, setSubmitMsg]   = useState('')
  const [scores, setScores]         = useState({ scores1p: [], scores2p: [] })

  // ── Fetch leaderboard ──────────────────────────────
  const fetchScores = useCallback(async () => {
    try {
      const res = await fetch('/api/scores')
      const data = await res.json()
      setScores(data)
    } catch {}
  }, [])

  useEffect(() => { fetchScores() }, [fetchScores])

  // ── Game-over handler (called from loop via ref) ───
  const handleGameOver = useCallback((score, mode) => {
    setFinalScore(score)
    setFinalLevel(getLevel(score, mode))
    setPhase('gameover')

    fetch('/api/scores')
      .then(r => r.json())
      .then(data => {
        setScores(data)
        const list = mode === 1 ? data.scores1p : data.scores2p
        const qualifies = list.length < 10 || score > list[list.length - 1].score
        if (qualifies) setShowModal(true)
      })
      .catch(() => {})
  }, [])

  // Keep ref current so the game loop always has the latest version
  onGameOverRef.current = handleGameOver

  // ── Start / restart ────────────────────────────────
  const startGame = useCallback((mode) => {
    setGameMode(mode)
    setShowModal(false)
    setSubmitMsg('')
    setUsername('')
    gameRef.current = newGame(mode)
    setPhase('playing')
  }, [])

  // ── Submit score ───────────────────────────────────
  const submitScore = useCallback(async () => {
    const name = username.trim().slice(0, 20)
    if (!name) return
    setSubmitting(true)
    setSubmitMsg('')
    try {
      const res = await fetch('/api/submit-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: gameMode, score: finalScore, username: name }),
      })
      const data = await res.json()
      if (data.success) {
        await fetchScores()
        setSubmitMsg('Score saved!')
      } else {
        setSubmitMsg('Score no longer in top 10.')
      }
    } catch {
      setSubmitMsg('Failed to save. Please try again.')
    } finally {
      setSubmitting(false)
      setShowModal(false)
    }
  }, [username, gameMode, finalScore, fetchScores])

  // ── Game loop ──────────────────────────────────────
  useEffect(() => {
    if (phase !== 'playing') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let animId
    let lastTs = null

    function step(ts) {
      // Delta time normalised to 60 fps (dt=1 at 60fps, dt=0.5 at 120fps, etc.)
      // Clamped to 3 to avoid huge jumps after tab switches
      const dt = lastTs !== null ? Math.min((ts - lastTs) * 60 / 1000, 3) : 1
      lastTs = ts

      const g = gameRef.current
      if (!g) return

      const lvl = getLevel(g.score, g.mode)
      const spd = PLAYER_SPEED * dt

      // Movement
      if (g.mode === 1) {
        const p = g.players[0]
        if (keysRef.current['KeyA']    || keysRef.current['ArrowLeft'])  p.x -= spd
        if (keysRef.current['KeyD']    || keysRef.current['ArrowRight']) p.x += spd
        if (keysRef.current['KeyW']    || keysRef.current['ArrowUp'])    p.y -= spd
        if (keysRef.current['KeyS']    || keysRef.current['ArrowDown'])  p.y += spd
      } else {
        const [p0, p1] = g.players
        if (p0.alive) {
          if (keysRef.current['KeyA']) p0.x -= spd
          if (keysRef.current['KeyD']) p0.x += spd
          if (keysRef.current['KeyW']) p0.y -= spd
          if (keysRef.current['KeyS']) p0.y += spd
        }
        if (p1.alive) {
          if (keysRef.current['ArrowLeft'])  p1.x -= spd
          if (keysRef.current['ArrowRight']) p1.x += spd
          if (keysRef.current['ArrowUp'])    p1.y -= spd
          if (keysRef.current['ArrowDown'])  p1.y += spd
        }
      }

      // Clamp to canvas
      for (const p of g.players) {
        p.x = Math.max(PLAYER_RADIUS, Math.min(W - PLAYER_RADIUS, p.x))
        p.y = Math.max(PLAYER_RADIUS, Math.min(H - PLAYER_RADIUS, p.y))
      }

      // Coin collection
      for (let i = g.coins.length - 1; i >= 0; i--) {
        const c = g.coins[i]
        for (const p of g.players) {
          if (p.alive && Math.hypot(p.x - c.x, p.y - c.y) < PLAYER_RADIUS + COIN_RADIUS) {
            g.score++
            g.coins.splice(i, 1)
            g.coins.push(spawnCoin())
            break
          }
        }
      }

      // Spawn enemies
      g.spawnTimer += dt
      if (g.spawnTimer >= spawnInterval(lvl)) {
        g.spawnTimer = 0
        const alive = g.players.filter(p => p.alive)
        if (alive.length) {
          const t = alive[Math.floor(Math.random() * alive.length)]
          g.enemies.push(spawnEnemy(t.x, t.y, lvl))
        }
      }

      // Move enemies + cull off-screen
      for (const e of g.enemies) { e.x += e.dx * dt; e.y += e.dy * dt }
      g.enemies = g.enemies.filter(
        e => e.x > -200 && e.x < W + 200 && e.y > -200 && e.y < H + 200
      )

      // Enemy → player collisions
      for (const e of g.enemies) {
        for (const p of g.players) {
          if (p.alive && Math.hypot(e.x - p.x, e.y - p.y) < PLAYER_RADIUS + ENEMY_RADIUS) {
            p.alive = false
            if (g.mode === 2) p.revive = { x: p.x, y: p.y, timer: 0 }
          }
        }
      }

      // Revive mechanic (2P only)
      if (g.mode === 2) {
        for (let i = 0; i < 2; i++) {
          const p = g.players[i]
          if (!p.alive && p.revive) {
            const other = g.players[1 - i]
            if (other.alive) {
              if (Math.hypot(other.x - p.revive.x, other.y - p.revive.y) < REVIVE_RADIUS) {
                p.revive.timer += dt  // only ever increases, never resets
              }
              if (p.revive.timer >= REVIVE_FRAMES) {
                p.alive = true
                p.revive = null
              }
            }
          }
        }
      }

      // Render
      renderFrame(ctx, g)

      // Game over check (after revive so a same-frame revive saves the player)
      if (g.players.every(p => !p.alive)) {
        onGameOverRef.current(g.score, g.mode)
        return  // stop loop
      }

      animId = requestAnimationFrame(step)
    }

    animId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(animId)
  }, [phase])

  // ── Keyboard ───────────────────────────────────────
  useEffect(() => {
    const blocked = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '])
    const down = (e) => {
      if (blocked.has(e.key)) e.preventDefault()
      keysRef.current[e.code] = true
    }
    const up = (e) => { keysRef.current[e.code] = false }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // R to instantly restart from game-over screen
  useEffect(() => {
    if (phase !== 'gameover' || showModal) return
    const onKey = (e) => { if (e.code === 'KeyR') startGame(gameMode) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, showModal, gameMode, startGame])

  // ── JSX ────────────────────────────────────────────
  return (
    <>
      <Head>
        <title>Dodge the Colored Balls!</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div className="page">
        <h1 className="title">DODGE THE COLORED BALLS!</h1>
        <p className="subtitle">Collect the tiny green balls &nbsp;·&nbsp; Have a Blast</p>

        <div className="game-layout">
          {/* ── Canvas + overlays ── */}
          <div className="canvas-wrapper">
            <canvas ref={canvasRef} width={W} height={H} />

            {/* Menu */}
            {phase === 'menu' && (
              <div className="overlay">
                <div className="overlay-box">
                  <h2>Choose Mode</h2>
                  <button className="btn btn-primary" onClick={() => startGame(1)}>
                    1 Player
                  </button>
                  <button className="btn btn-secondary" onClick={() => startGame(2)}>
                    2 Players
                  </button>
                  <div className="controls-hint">
                    <p>P1: WASD &nbsp;|&nbsp; P2: Arrow Keys</p>
                    <p>Collect green coins · Dodge colored balls</p>
                    <p>White balls are extra fast!</p>
                    <p>2P: stand near fallen ally to revive them</p>
                  </div>
                </div>
              </div>
            )}

            {/* Game over */}
            {phase === 'gameover' && !showModal && (
              <div className="overlay">
                <div className="overlay-box">
                  <h2 className="gameover-title">GAME OVER</h2>
                  <p className="stat-big">Score: {finalScore}</p>
                  <p className="stat-small">Level: {finalLevel}</p>
                  {submitMsg && <p className="msg-success">{submitMsg}</p>}
                  <button className="btn btn-primary" onClick={() => startGame(gameMode)}>
                    Play Again
                  </button>
                  <button className="btn btn-secondary" onClick={() => setPhase('menu')}>
                    Main Menu
                  </button>
                  <p className="hint-small">or press R to play again</p>
                </div>
              </div>
            )}

            {/* Username modal */}
            {showModal && (
              <div className="overlay">
                <div className="overlay-box">
                  <h2 className="qualify-title">Top 10 Score!</h2>
                  <p className="stat-big">Score: {finalScore}</p>
                  <p>Enter your name for the leaderboard:</p>
                  <input
                    className="name-input"
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value.slice(0, 20))}
                    onKeyDown={e => { if (e.key === 'Enter') submitScore() }}
                    maxLength={20}
                    placeholder="Your name (max 20 chars)"
                    autoFocus
                  />
                  <p className="char-count">{username.length} / 20</p>
                  <div className="modal-btns">
                    <button
                      className="btn btn-primary"
                      onClick={submitScore}
                      disabled={!username.trim() || submitting}
                    >
                      {submitting ? 'Saving...' : 'Submit'}
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => setShowModal(false)}
                    >
                      Skip
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── Leaderboard sidebar ── */}
          <div className="sidebar">
            <TodayBest today1p={scores.today1p} today2p={scores.today2p} />
            <Leaderboard title="1 PLAYER — TOP 10" entries={scores.scores1p} />
            <Leaderboard title="2 PLAYER — TOP 10" entries={scores.scores2p} />
          </div>
        </div>
      </div>
    </>
  )
}

function TodayBest({ today1p, today2p }) {
  return (
    <div className="leaderboard today-best">
      <div className="lb-title">TODAY&apos;S BEST &mdash; RESETS 00:00 GMT</div>
      <table className="lb-table">
        <thead>
          <tr>
            <th>Mode</th>
            <th>Name</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="lb-rank">1P</td>
            <td className="lb-name">{today1p ? today1p.username : '—'}</td>
            <td className="lb-score">{today1p ? today1p.score : '—'}</td>
          </tr>
          <tr>
            <td className="lb-rank">2P</td>
            <td className="lb-name">{today2p ? today2p.username : '—'}</td>
            <td className="lb-score">{today2p ? today2p.score : '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function Leaderboard({ title, entries }) {
  return (
    <div className="leaderboard">
      <div className="lb-title">{title}</div>
      {entries.length === 0 ? (
        <p className="lb-empty">No scores yet</p>
      ) : (
        <table className="lb-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i} className={i === 0 ? 'lb-gold' : ''}>
                <td className="lb-rank">{i + 1}</td>
                <td className="lb-name">{e.username}</td>
                <td className="lb-score">{e.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
