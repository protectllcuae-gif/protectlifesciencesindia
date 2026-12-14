import React from 'react'
import { useLocation } from 'react-router-dom'
import OrderThankYou from '../components/OrderThankYou'

export default function ThankYou() {
  const location = useLocation()
  const stateData = location.state || null

  let stored = null
  if (!stateData) {
    try {
      const raw = sessionStorage.getItem('pls_last_order_thankyou')
      if (raw) stored = JSON.parse(raw)
    } catch {
      stored = null
    }
  }

  const data = stateData || stored || {}
  return (
    <OrderThankYou
      orderInfo={data.orderInfo || null}
      customerName={data.customerName || ''}
      customerEmail={data.customerEmail || ''}
      total={typeof data.total === 'number' ? data.total : null}
      whatsappLink={data.whatsappLink || ''}
    />
  )
}

