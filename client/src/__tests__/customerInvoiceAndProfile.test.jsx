import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { buildOrderInvoiceHtml } from '../utils/invoiceGenerator'
import OrderStatusTracker from '../components/OrderStatusTracker'

describe('Step 3: Order Tax Invoice Generator & Profile Tracker Invoice Action', () => {
  it('generates clean HTML invoice with totals, AWB, coupon and escapes XSS payloads', () => {
    const html = buildOrderInvoiceHtml({
      id: 'ord_abc123',
      name: '<script>alert(1)</script> Aarav',
      address: '12 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      paymentStatus: 'paid',
      paymentMethod: 'HDFC SmartGateway',
      trackingNumber: 'AWB556677',
      couponCode: 'EARLY25',
      subtotal: 1160,
      discount: 290,
      shipping: 0,
      total: 870,
      items: [{ name: 'Sleep Well Gummies', quantity: 2, price: 580 }],
    })

    expect(html).toContain('PLS-INV-ABC123')
    expect(html).toContain('AWB556677')
    expect(html).toContain('EARLY25')
    expect(html).toContain('870')
    expect(html).toContain('2106')
    expect(html).toContain('CGST (9%) + SGST (9%)')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('renders Invoice / Receipt button inside OrderStatusTracker and opens a CSP-safe Blob invoice tab', async () => {
    let capturedBlob = null
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = vi.fn((blob) => {
      capturedBlob = blob
      return 'blob:https://www.protectgummies.com/invoice-778899'
    })
    URL.revokeObjectURL = vi.fn()
    const mockWin = { focus: vi.fn(), print: vi.fn() }
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockWin)

    try {
      render(
        <MemoryRouter>
          <OrderStatusTracker
            order={{
              id: 'ord_778899',
              status: 'Delivered',
              total: 580,
              items: [{ slug: 'sleep-gummies', name: 'Sleep Well Gummies', quantity: 1, price: 580 }],
            }}
            onTrackShipment={vi.fn()}
          />
        </MemoryRouter>
      )

      fireEvent.click(screen.getByRole('button', { name: /Invoice \/ Receipt/i }))
      expect(openSpy).toHaveBeenCalledWith(
        'blob:https://www.protectgummies.com/invoice-778899',
        '_blank',
        'width=840,height=920'
      )
      expect(capturedBlob).toBeTruthy()
      expect(capturedBlob.type).toContain('text/html')
      expect(capturedBlob.size).toBeGreaterThan(500)
    } finally {
      openSpy.mockRestore()
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
    }
  })
})
