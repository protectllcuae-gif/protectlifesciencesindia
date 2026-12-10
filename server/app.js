const path = require('path')
const fs = require('fs')
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') })
const express = require('express')
const session = require('express-session')
const db = require('./db')
const checkoutRoutes = require('./routes/checkout')
const waitlistRoutes = require('./routes/waitlist')

const app = express()
const PORT = process.env.PORT || 3000
const dbReady = db.initDatabase()

app.use(express.urlencoded({ extended: true }))
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  })
)
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  next()
})

app.use(async (req, res, next) => {
  try {
    await dbReady
    next()
  } catch (error) {
    next(error)
  }
})

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'protect-life-sciences-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
)

app.use('/api', checkoutRoutes)
app.use('/api', waitlistRoutes)
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'protect-life-sciences-server' })
})

const clientDist = path.join(__dirname, '..', 'client', 'dist')
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.use((req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'))
  })
} else {
  app.get('/', (req, res) => {
    res.send('Client has not been built yet. Run "npm run build:client" from the repo root.')
  })
}

app.use((error, req, res, next) => {
  console.error(error)
  res.status(500).send('Internal Server Error')
})

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`)
  })
}

module.exports = app
