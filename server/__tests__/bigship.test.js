const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const bigship = require('../utils/bigshipClient')
const bigshipRouter = require('../routes/bigship')

const TEST_CONFIG = {
  baseUrl: 'https://api.bigship.direct/',
  username: 'protectgummies@gmail.com',
  password: 'secret-password',
  accessKey: 'test-access-key',
  sourcePincode: '411060',
  warehouseId: 218,
  boxLength: 11,
  boxWidth: 11,
  boxHeight: 16,
  bundleBoxLength: 18,
  bundleBoxWidth: 16,
  bundleBoxHeight: 16,
  itemWeightKg: 0.25,
  riskTypeId: 2,
  hasAccessKey: true,
  configured: true,
}

test('normalizeBigshipB2cProducts guarantees sum(totalAmount) equals MasterOrderInvoiceAmount', () => {
  const products = bigship.normalizeBigshipB2cProducts(
    [
      { name: 'Vitamin C Gummies', price: 580, quantity: 2 },
      { name: 'Magnesium Gummies', price: 1180, quantity: 1 },
    ],
    1755, // e.g., after LAUNCH25 discount
    false
  )
  const sum = products.reduce((s, p) => s + p.totalAmount, 0)
  assert.equal(sum, 1755)
  assert.equal(products.every((p) => p.collectableAmount === 0), true)

  const codProducts = bigship.normalizeBigshipB2cProducts(
    [{ name: 'Shilajit Gummies', price: 980, quantity: 1 }],
    980,
    true
  )
  assert.equal(codProducts[0].collectableAmount, 980)
  assert.equal(codProducts[0].totalAmount, 980)
})

test('buildDomesticB2cOrderPayload builds spec-compliant Prepaid and COD B2C payloads', () => {
  const prepaidPayload = bigship.buildDomesticB2cOrderPayload({
    order: {
      id: 'ord_prepaid_123',
      name: 'Rohan Sharma',
      email: 'rohan@example.com',
      phone: '+91 9876543210',
      address: '12 Marine Drive, Near Sea Face',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      paymentMethod: 'HDFC SmartGateway',
      paymentStatus: 'paid',
      total: 1160,
      items: [{ name: 'Vitamin C Gummies', price: 580, quantity: 2 }],
    },
    warehouseId: 218,
    config: TEST_CONFIG,
  })

  assert.equal(prepaidPayload.segment_type, 'domestic_b2c')
  assert.equal(prepaidPayload.MasterOrderPickUpLocation, 218)
  assert.equal(prepaidPayload.MasterOrderReturnLocation, 218)
  assert.equal(prepaidPayload.MasterOrderPaymentMode, 1)
  assert.equal(prepaidPayload.MasterOrderShippingMobileNo, '9876543210')
  assert.equal(prepaidPayload.MasterOrderShippingZipCode, '400001')
  assert.equal(prepaidPayload.totalNumOfBoxes, 1)
  assert.equal(prepaidPayload.boxes[0].dimensions[0].weight, 0.5)
  assert.equal(prepaidPayload.boxes[0].dimensions[0].length, 18)
  assert.equal(prepaidPayload.boxes[0].dimensions[0].breadth, 16)
  assert.equal(prepaidPayload.boxes[0].dimensions[0].height, 16)
  assert.equal(prepaidPayload.MasterOrderInvoiceAmount, 1160)
  assert.equal(prepaidPayload.boxes[0].products[0].collectableAmount, 0)
  assert.match(prepaidPayload.MasterOrderDate, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)

  const codPayload = bigship.buildDomesticB2cOrderPayload({
    order: {
      id: 'ord_cod_456',
      name: 'Asha_Patel-123 (VIP)',
      phone: '9820112233',
      address: '45 CG Road, Navrangpura',
      city: 'Ahmedabad',
      state: 'Gujarat',
      pincode: '380009',
      paymentMethod: 'WhatsApp / COD',
      paymentStatus: 'cod_pending',
      total: 679,
      items: [{ name: 'Vitamin C Gummies', price: 580, quantity: 1 }],
    },
    warehouseId: 218,
    config: TEST_CONFIG,
  })

  assert.equal(codPayload.MasterOrderShippingName, 'Asha Patel VIP')
  assert.match(codPayload.MasterOrderShippingName, /^[a-zA-Z\s.&]+$/)
  assert.equal(codPayload.MasterOrderPaymentMode, 2)
  assert.equal(codPayload.boxes[0].dimensions[0].length, 11)
  assert.equal(codPayload.boxes[0].dimensions[0].breadth, 11)
  assert.equal(codPayload.boxes[0].dimensions[0].height, 16)
  assert.equal(codPayload.boxes[0].products[0].collectableAmount, 679)
  assert.equal(codPayload.OrderInvoiceNo, 'ord-cod-456')
  assert.equal(codPayload.OrderInvoiceNo.includes('_'), false)
})

test('shipOrderOneClick runs login -> create-order -> courier-wise-shipment-cost -> multipart place-order in order', async () => {
  bigship.clearBigshipSessionCache()
  const calls = []

  const mockTransport = async ({ url, method, body }) => {
    calls.push({ url, method, body: body ? JSON.parse(body) : null })
    if (url.endsWith('api/outbound/login')) {
      return {
        status: 200,
        json: {
          status: true,
          status_code: 200,
          data: {
            token: 'bearer-tok-1',
            tokenExpiringAt: new Date(Date.now() + 3600_000).toISOString(),
            userWallet: { Balance: '500.00', kycCurrency: '₹' },
            is_outbound_service_enabled: '1',
          },
        },
      }
    }
    if (url.endsWith('api/outbound/create-order')) {
      return {
        status: 200,
        json: { status: true, status_code: 200, data: { CustomGlobalOrderId: '311276742' } },
      }
    }
    if (url.endsWith('api/outbound/courier-wise-shipment-cost')) {
      return {
        status: 200,
        json: {
          status: true,
          status_code: 200,
          data: {
            segment_type: 'domestic_b2c',
            calculatedRates: [
              { courierId: 64, courierName: 'Amazon 10KG', courierType: 'Surface', total: '92.00', tat: 3 },
              { courierId: 18, courierName: 'Delhivery Air', courierType: 'Air', total: '78.00', tat: 2 },
            ],
          },
        },
      }
    }
    throw new Error(`Unexpected transport URL: ${url}`)
  }

  let placedForm = null
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, formData: true })
    placedForm = init.body
    return {
      status: 200,
      json: async () => ({
        status: true,
        status_code: 200,
        data: { reference_number: 305585, awb_assigned: 'AWB99887766' },
      }),
    }
  }

  const res = await bigship.shipOrderOneClick(
    {
      order: {
        id: 'ord_ship_1',
        name: 'Vikram Mehta',
        email: 'vikram@example.com',
        phone: '9876501234',
        address: '101 Koregaon Park Lane 4',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        paymentMethod: 'HDFC SmartGateway',
        paymentStatus: 'paid',
        total: 1080,
        items: [{ name: 'Shilajit Gummies', price: 1080, quantity: 1 }],
      },
    },
    { config: TEST_CONFIG, transport: mockTransport, fetchImpl: mockFetch }
  )

  assert.equal(calls.length, 4)
  assert.equal(calls[0].url, 'https://api.bigship.direct/api/outbound/login')
  assert.equal(calls[1].url, 'https://api.bigship.direct/api/outbound/create-order')
  assert.equal(calls[2].url, 'https://api.bigship.direct/api/outbound/courier-wise-shipment-cost')
  assert.equal(calls[3].url, 'https://api.bigship.direct/api/outbound/place-order')
  assert.equal(placedForm instanceof FormData, true)
  assert.equal(placedForm.get('MasterCustomOrderId'), '311276742')
  assert.equal(placedForm.get('invoiceType'), 'system')
  // Picks cheapest rate (courierId 18 @ 78.00) automatically
  assert.equal(placedForm.get('courierId'), '18')
  assert.equal(res.awbAssigned, 'AWB99887766')
  assert.equal(res.courierName, 'Delhivery Air')
  assert.equal(res.freightTotal, 78)
})

test('trackOrder includes track_segment and courier_id, and cancelOrder includes mandatory reason', async () => {
  bigship.clearBigshipSessionCache()
  const calls = []
  const mockTransport = async ({ url, method, body }) => {
    calls.push({ url, method, body: body ? JSON.parse(body) : null })
    if (url.endsWith('api/outbound/login')) {
      return {
        status: 200,
        json: {
          status: true,
          status_code: 200,
          data: { token: 'tok-track', tokenExpiringAt: new Date(Date.now() + 3600_000).toISOString() },
        },
      }
    }
    return { status: 200, json: { status: true, status_code: 200, data: { ok: true } } }
  }

  await bigship.trackOrder(
    { customGlobalOrderId: '749969249', trackingNumber: 'AWB123', courierId: '46' },
    { config: TEST_CONFIG, transport: mockTransport }
  )
  await bigship.cancelOrder('749969249', { config: TEST_CONFIG, transport: mockTransport, reason: 'Changed mind' })

  const trackCall = calls.find((c) => c.url.includes('api/outbound/track-order'))
  assert.equal(trackCall.body.track_segment, 'domestic_b2c')
  assert.equal(trackCall.body.courier_id, '46')

  const cancelCall = calls.find((c) => c.url.includes('api/outbound/cancel-order'))
  assert.equal(cancelCall.body.reason, 'Changed mind')
  assert.equal(cancelCall.body.MasterCustomOrderId, '749969249')
})

test('createDraftOrder auto-retries with unique suffix when Bigship reports duplicate OrderInvoiceNo', async () => {
  bigship.clearBigshipSessionCache()
  const invoiceNos = []
  const mockTransport = async ({ url, body }) => {
    const parsed = body ? JSON.parse(body) : null
    if (url.endsWith('api/outbound/login')) {
      return {
        status: 200,
        json: {
          status: true,
          status_code: 200,
          data: { token: 'tok-dup', tokenExpiringAt: new Date(Date.now() + 3600_000).toISOString() },
        },
      }
    }
    if (url.endsWith('api/outbound/create-order')) {
      invoiceNos.push(parsed.OrderInvoiceNo)
      if (invoiceNos.length === 1) {
        return {
          status: 422,
          json: { status: false, message: 'The order invoice number must be unique for your account.', status_code: 422 },
        }
      }
      return {
        status: 200,
        json: { status: true, status_code: 200, data: { CustomGlobalOrderId: '99887766' } },
      }
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const out = await bigship.createDraftOrder({ OrderInvoiceNo: 'cod-123-dup' }, { config: TEST_CONFIG, transport: mockTransport })
  assert.equal(out.customGlobalOrderId, '99887766')
  assert.equal(invoiceNos.length, 2)
  assert.equal(invoiceNos[0], 'cod-123-dup')
  assert.notEqual(invoiceNos[1], 'cod-123-dup')
  assert.match(invoiceNos[1], /^cod-123-dup-[A-Z0-9]+$/)
})

test('HTTP /api/bigship/status reports configuration without leaking secrets', async () => {
  const prevKey = process.env.BIGSHIP_ACCESS_KEY
  const prevPass = process.env.BIGSHIP_PASSWORD
  const prevUser = process.env.BIGSHIP_USERNAME
  process.env.BIGSHIP_ACCESS_KEY = 'secret-access-key-value'
  process.env.BIGSHIP_USERNAME = 'protectgummies@gmail.com'
  process.env.BIGSHIP_PASSWORD = ''

  const app = express()
  app.use(express.json())
  app.use('/api/bigship', bigshipRouter)

  const server = app.listen(0)
  try {
    const port = server.address().port
    const resp = await fetch(`http://127.0.0.1:${port}/api/bigship/status`)
    assert.equal(resp.status, 200)
    const body = await resp.json()
    assert.equal(body.hasAccessKey, true)
    assert.equal(body.hasPassword, false)
    assert.equal(body.configured, false)
    assert.equal(body.warehouseId, undefined)
    assert.equal(JSON.stringify(body).includes('secret-access-key-value'), false)

    // Security regression: unauthenticated cancel and track must be rejected (401/503)
    const cancelResp = await fetch(`http://127.0.0.1:${port}/api/bigship/orders/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customGlobalOrderId: '999999999', isAdminAction: false }),
    })
    assert.equal(cancelResp.status === 401 || cancelResp.status === 503, true)

    const trackResp = await fetch(`http://127.0.0.1:${port}/api/bigship/orders/track?customGlobalOrderId=999999999`)
    assert.equal(trackResp.status === 401 || trackResp.status === 503, true)
  } finally {
    server.close()
    process.env.BIGSHIP_ACCESS_KEY = prevKey
    process.env.BIGSHIP_PASSWORD = prevPass
    process.env.BIGSHIP_USERNAME = prevUser
  }
})
