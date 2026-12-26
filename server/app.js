const path = require('path')
const fs = require('fs')
const envFilePath = path.resolve(__dirname, '..', '.env')
try {
  require('dotenv').config({ path: envFilePath })
} catch {
  if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envFilePath)
  }
}
const express = require('express')
const checkoutRoutes = require('./routes/checkout')
const waitlistRoutes = require('./routes/waitlist')
const whatsappRoutes = require('./routes/whatsapp')
const bigshipRoutes = require('./routes/bigship')
const hdfcRoutes = require('./routes/hdfc')
const analyticsRoutes = require('./routes/analytics')
const ordersRoutes = require('./routes/orders')
const emailRoutes = require('./routes/email')

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
const PORT = process.env.PORT || 3000

app.use(express.urlencoded({ extended: true, limit: '100kb' }))
app.use(
  express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  })
)
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  next()
})

app.use('/api', checkoutRoutes)
app.use('/api', waitlistRoutes)
app.use('/api', whatsappRoutes)
app.use('/api', analyticsRoutes)
app.use('/api', ordersRoutes)
app.use('/api', emailRoutes)
app.use('/api/bigship', bigshipRoutes)
app.use('/api/hdfc', hdfcRoutes)
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'protect-life-sciences-server' })
})
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' })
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

app.use((error, req, res, _next) => {
  const status = Number(error?.status || error?.statusCode)
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: error?.message || 'Bad Request' })
  }
  console.error(error)
  return res.status(500).json({ error: 'Internal Server Error' })
})

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`)
  })
}

module.exports = app
