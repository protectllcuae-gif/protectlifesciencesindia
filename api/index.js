const express = require('express')
const checkoutRoutes = require('../server/routes/checkout')
const waitlistRoutes = require('../server/routes/waitlist')
const whatsappRoutes = require('../server/routes/whatsapp')
const bigshipRoutes = require('../server/routes/bigship')
const hdfcRoutes = require('../server/routes/hdfc')
const analyticsRoutes = require('../server/routes/analytics')
const ordersRoutes = require('../server/routes/orders')
const emailRoutes = require('../server/routes/email')

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

app.use(express.urlencoded({ extended: true, limit: '100kb' }))
app.use(
  express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  })
)

app.use('/api', checkoutRoutes)
app.use('/api', waitlistRoutes)
app.use('/api', whatsappRoutes)
app.use('/api', analyticsRoutes)
app.use('/api', ordersRoutes)
app.use('/api', emailRoutes)
app.use('/api/bigship', bigshipRoutes)
app.use('/api/hdfc', hdfcRoutes)
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'protect-life-sciences-api' })
})

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' })
})

app.use((error, req, res, _next) => {
  const status = Number(error?.status || error?.statusCode)
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: error?.message || 'Bad Request' })
  }
  console.error('Serverless API error:', error)
  return res.status(500).json({ error: 'Internal Server Error' })
})

module.exports = app
