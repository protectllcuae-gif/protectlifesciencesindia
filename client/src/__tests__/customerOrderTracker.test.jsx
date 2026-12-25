import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OrderStatusTracker, { resolveOrderStage } from '../components/OrderStatusTracker'

describe('Customer Profile Interactive Order & Product State Tracker', () => {
  it('resolves all product delivery lifecycle stages accurately including live Bigship tracking', () => {
    expect(resolveOrderStage({ status: 'Pending' }).stepIndex).toBe(0)
    expect(resolveOrderStage({ status: 'Processing' }).stepIndex).toBe(1)
    expect(resolveOrderStage({ status: 'Shipped', courierPartner: 'Delhivery' })).toMatchObject({
      mode: 'normal',
      stepIndex: 2,
      productState: 'In Transit · Delhivery',
    })
    expect(
      resolveOrderStage({ status: 'Shipped' }, { order_status: 'Out for Delivery' })
    ).toMatchObject({
      mode: 'normal',
      stepIndex: 3,
      productState: 'Out for Delivery',
    })
    expect(resolveOrderStage({ status: 'Delivered' }).stepIndex).toBe(4)
    expect(resolveOrderStage({ status: 'Cancelled', cancelReason: 'Changed mind' })).toMatchObject({
      mode: 'special',
      specialType: 'cancelled',
      productState: 'Cancelled',
    })
    expect(resolveOrderStage({ status: 'Return Requested' })).toMatchObject({
      mode: 'special',
      specialType: 'return_requested',
      productState: 'Return Under Review',
    })
  })

  it('lets customers click stages interactively, view per-product state, expand details, and trigger Buy Again', () => {
    const onBuyAgain = vi.fn()
    const order = {
      id: 'ORD_991234',
      status: 'Shipped',
      paymentStatus: 'paid',
      paymentMethod: 'HDFC SmartGateway',
      courierPartner: 'Delhivery',
      trackingNumber: 'AWB778899',
      total: 1160,
      name: 'Aarav Sharma',
      address: '12 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      items: [
        { slug: 'sleep-gummies', name: 'Sleep Well Gummies', quantity: 2, price: 580 },
      ],
    }

    render(
      <MemoryRouter>
        <OrderStatusTracker
          order={order}
          onTrackShipment={vi.fn()}
          onBuyAgain={onBuyAgain}
          allowPurchase
        />
      </MemoryRouter>
    )

    // Shows product name + current state pill
    expect(screen.getByText('Sleep Well Gummies')).toBeTruthy()
    expect(screen.getByText('In Transit · Delhivery')).toBeTruthy()
    expect(screen.getByText('Prepaid · Paid')).toBeTruthy()

    // Interactive click on "Delivered" step updates the insight panel
    fireEvent.click(screen.getByRole('tab', { name: /Delivered/i }))
    expect(screen.getByText(/Upcoming — Successfully delivered/i)).toBeTruthy()

    // Expand Order Details reveals address and AWB
    fireEvent.click(screen.getByRole('button', { name: /Order Details/i }))
    expect(screen.getByText(/AWB778899/i)).toBeTruthy()

    // Buy Again calls handler
    fireEvent.click(screen.getByRole('button', { name: /Buy Again/i }))
    expect(onBuyAgain).toHaveBeenCalledTimes(1)
  })
})
