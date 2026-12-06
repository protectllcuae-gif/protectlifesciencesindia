const express = require('express')
const checkoutRoutes = require('../server/routes/checkout')
const waitlistRoutes = require('../server/routes/waitlist')

const app = express()

app.use(express.urlencoded({ extended: true }))
app.use(express.json())

app.use('/api', checkoutRoutes)
app.use('/api', waitlistRoutes)
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'protect-life-sciences-api' })
})

app.use((error, req, res, _next) => {
  console.error('Serverless API error:', error)
  res.status(500).json({ error: 'Internal Server Error' })
})

module.exports = app
