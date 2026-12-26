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

app.use((error, req, res, _next) => {
  console.error('Serverless API error:', error)
  res.status(500).json({ error: 'Internal Server Error' })
})

module.exports = app
