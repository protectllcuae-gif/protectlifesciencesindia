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
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('renders Invoice / Receipt button inside OrderStatusTracker and triggers popup print window', () => {
    const mockWin = {
      document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
    }
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockWin)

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
    expect(openSpy).toHaveBeenCalledTimes(1)
    expect(mockWin.document.write).toHaveBeenCalledWith(expect.stringContaining('PLS-INV-778899'))
    openSpy.mockRestore()
  })
})
