function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDate(order) {
  const dt = order?.createdAt?.toDate
    ? order.createdAt.toDate()
    : order?.createdAt?.seconds
      ? new Date(order.createdAt.seconds * 1000)
      : order?.createdAt
        ? new Date(order.createdAt)
        : new Date()
  if (!dt || Number.isNaN(dt.getTime())) return new Date().toLocaleDateString('en-IN')
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function buildOrderInvoiceHtml(order = {}) {
  const shortId = String(order.id || 'ORDER').slice(-6).toUpperCase()
  const invoiceNo = `PLS-INV-${shortId}`
  const orderDate = formatDate(order)
  const items = Array.isArray(order.items) ? order.items : []
  const subtotal = Number(
    order.subtotal ?? items.reduce((sum, i) => sum + (Number(i.price) || 0) * Math.max(1, Number(i.quantity) || 1), 0)
  )
  const discount = Number(order.discount || 0)
  const shipping = Number(order.shipping ?? (subtotal >= 999 ? 0 : 99))
  const total = Number(order.total ?? Math.max(0, subtotal + shipping - discount))
  const isPaid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  const awb = order.trackingNumber || order.trackingId || ''

  const rowsHtml = items
    .map((item, idx) => {
      const qty = Math.max(1, Number(item.quantity) || 1)
      const unit = Number(item.price) || 0
      const lineTotal = unit * qty
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(item.name || 'Protect Gummies')}</strong></td>
          <td style="text-align:center;">${qty}</td>
          <td style="text-align:right;">&#8377;${unit.toLocaleString('en-IN')}</td>
          <td style="text-align:right;">&#8377;${lineTotal.toLocaleString('en-IN')}</td>
        </tr>`
    })
    .join('')

  const fullAddress = [order.address, order.city, order.state, order.pincode ? `- ${order.pincode}` : '']
    .filter(Boolean)
    .join(', ')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tax Invoice ${escapeHtml(invoiceNo)} — Protect Life Sciences</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #16241d; margin: 0; padding: 24px; background: #f8f6f0; }
    .sheet { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e2ddd0; border-radius: 14px; padding: 32px; box-shadow: 0 8px 28px rgba(0,0,0,0.06); }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #163829; padding-bottom: 18px; margin-bottom: 22px; flex-wrap: wrap; }
    .brand h1 { margin: 0; font-size: 22px; color: #163829; letter-spacing: 0.02em; }
    .brand p { margin: 4px 0 0; font-size: 12.5px; color: #4b5563; line-height: 1.5; }
    .meta { text-align: right; font-size: 12.5px; line-height: 1.6; }
    .meta strong { color: #163829; }
    .pill { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: ${isPaid ? '#dcfce7' : '#fef3c7'}; color: ${isPaid ? '#166534' : '#92400e'}; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 22px; font-size: 13px; line-height: 1.55; }
    .box { background: #fbf9f4; border: 1px solid #e8e2d4; border-radius: 10px; padding: 12px 14px; }
    .box h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
    th { text-align: left; padding: 10px 8px; background: #163829; color: #f4d786; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 10px 8px; border-bottom: 1px solid #ece7dc; }
    .totals { width: 290px; margin-left: auto; font-size: 13.5px; }
    .totals-row { display: flex; justify-content: space-between; padding: 5px 0; }
    .totals-grand { border-top: 2px solid #163829; margin-top: 6px; padding-top: 9px; font-size: 16px; font-weight: 700; color: #163829; }
    .foot { margin-top: 26px; padding-top: 14px; border-top: 1px solid #ece7dc; font-size: 11.5px; color: #6b7280; line-height: 1.55; }
    .actions { text-align: center; margin-top: 18px; }
    .btn { background: #163829; color: #f4d786; border: none; padding: 10px 22px; border-radius: 999px; font-size: 13px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; box-shadow: none; padding: 0; } .actions { display: none; } }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } .meta { text-align: left; } .totals { width: 100%; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div class="brand">
        <h1>Protect Life Sciences FZE LLC</h1>
        <p>Protect Gummies — India Storefront<br/>India Dispatch Hub: Pune, Maharashtra 411048<br/>Support: sales@protectgummies.com &bull; +91 7385060011</p>
      </div>
      <div class="meta">
        <div><strong>Order Receipt / Tax Invoice</strong></div>
        <div>Invoice No: <strong>${escapeHtml(invoiceNo)}</strong></div>
        <div>Order ID: <strong>#${escapeHtml(shortId)}</strong></div>
        <div>Date: ${escapeHtml(orderDate)}</div>
        <span class="pill">${isPaid ? 'Paid Online' : 'Cash on Delivery'}</span>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h2>Billed &amp; Shipped To</h2>
        <strong>${escapeHtml(order.name || order.customerName || 'Customer')}</strong><br/>
        ${escapeHtml(fullAddress || 'Address on file')}<br/>
        ${order.phone || order.customerPhone ? `Phone: ${escapeHtml(order.phone || order.customerPhone)}<br/>` : ''}
        ${order.email || order.customerEmail ? `Email: ${escapeHtml(order.email || order.customerEmail)}` : ''}
      </div>
      <div class="box">
        <h2>Order &amp; Fulfilment Info</h2>
        <div>Status: <strong>${escapeHtml(order.status || 'Pending')}</strong></div>
        <div>Payment Method: <strong>${escapeHtml(order.paymentMethod || 'Standard')}</strong></div>
        ${order.paymentId ? `<div>Payment Ref: ${escapeHtml(order.paymentId)}</div>` : ''}
        ${order.courierPartner ? `<div>Courier: ${escapeHtml(order.courierPartner)}</div>` : ''}
        ${awb ? `<div>Tracking AWB: <strong>${escapeHtml(awb)}</strong></div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:36px;">#</th>
          <th>Product Description</th>
          <th style="text-align:center;width:64px;">Qty</th>
          <th style="text-align:right;width:110px;">Unit Price</th>
          <th style="text-align:right;width:120px;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>Subtotal</span><span>&#8377;${subtotal.toLocaleString('en-IN')}</span></div>
      ${discount > 0 ? `<div class="totals-row" style="color:#065f46;"><span>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span><span>-&#8377;${discount.toLocaleString('en-IN')}</span></div>` : ''}
      <div class="totals-row"><span>Shipping</span><span>${shipping === 0 ? 'Free' : `&#8377;${shipping.toLocaleString('en-IN')}`}</span></div>
      <div class="totals-row totals-grand"><span>Grand Total</span><span>&#8377;${total.toLocaleString('en-IN')}</span></div>
    </div>

    <div class="foot">
      All retail prices are inclusive of applicable taxes. This is a computer-generated order receipt from Protect Life Sciences FZE LLC (www.protectgummies.com). For support or returns within 48 hours of delivery, contact sales@protectgummies.com or +91 7385060011.
    </div>

    <div class="actions">
      <button class="btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
  </div>
</body>
</html>`
}

export function openPrintableOrderInvoice(order) {
  if (typeof window === 'undefined') return false
  const html = buildOrderInvoiceHtml(order)
  const popup = window.open('', '_blank', 'noopener,noreferrer,width=840,height=920')
  if (!popup) return false
  popup.document.open()
  popup.document.write(html)
  popup.document.close()
  return true
}
