import {
  buildPdfFromJpegPages,
  dataUrlToUint8Array,
  drawRoundedRect,
  loadImageSafe,
  wrapText,
} from './brochurePdf'

const CANVAS_W = 1240
const CANVAS_H = 1754

export const COURIER_PARTNERS = [
  'Bigship',
  'Delhivery',
  'Blue Dart',
  'DTDC',
  'India Post / Speed Post',
  'Xpressbees',
  'Amazon Shipping',
  'Shiprocket',
  'Ecom Express',
  'Other',
]

export function formatOrderDeliverySheet(ord = {}, overrides = {}) {
  const orderId = String(ord.id || 'ORDER')
  const orderRef = `#${orderId.slice(-8).toUpperCase()}`
  const customerName = ord.name || ord.customerName || 'Customer'
  const customerEmail = ord.email || ord.customerEmail || '—'
  const customerPhone = ord.phone || ord.customerPhone || '—'
  const addressLine = ord.address || '—'
  const city = ord.city || ''
  const state = ord.state || ''
  const pincode = ord.pincode ? String(ord.pincode).trim() : ''
  const cityStatePin = [
    [city, state].filter(Boolean).join(', '),
    pincode ? `PIN: ${pincode}` : '',
  ]
    .filter(Boolean)
    .join(' — ') || '—'

  const dateStr = ord.createdAt?.toDate
    ? ord.createdAt.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : ord.updatedAt
    ? new Date(ord.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  const paymentMethod = ord.paymentMethod || 'WhatsApp / COD'
  const isPrepaid =
    ord.paymentStatus === 'paid' ||
    String(paymentMethod).toLowerCase().includes('razorpay') ||
    String(paymentMethod).toLowerCase().includes('hdfc')
  const total = Number(ord.total || 0)
  const subtotal = Number(ord.subtotal || total)
  const discount = Number(ord.discount || 0)
  const shipping = Number(ord.shipping || 0)

  const courierPartner =
    overrides.courierPartner !== undefined
      ? overrides.courierPartner
      : ord.courierPartner || 'Standard Courier'
  const trackingNumber =
    overrides.trackingNumber !== undefined
      ? overrides.trackingNumber
      : ord.trackingNumber || 'Pending AWB Assignment'
  const dispatchNotes =
    overrides.dispatchNotes !== undefined
      ? overrides.dispatchNotes
      : ord.dispatchNotes || 'Nutraceutical Gummies · Store Cool & Dry · Handle With Care'

  const items = Array.isArray(ord.items) ? ord.items : []

  return {
    id: orderId,
    orderRef,
    dateStr,
    status: ord.status || 'Pending',
    customerName,
    customerEmail,
    customerPhone,
    addressLine,
    city,
    state,
    pincode,
    cityStatePin,
    courierPartner: courierPartner || 'Standard Courier',
    trackingNumber: trackingNumber || 'Pending AWB Assignment',
    dispatchNotes: dispatchNotes || 'Handle With Care',
    paymentMethod,
    isPrepaid,
    codAmount: isPrepaid ? 0 : total,
    paymentModeLabel: isPrepaid
      ? 'PREPAID ONLINE (DO NOT COLLECT CASH)'
      : `CASH ON DELIVERY — COLLECT ₹${total.toLocaleString('en-IN')}`,
    paymentId: ord.paymentId || 'N/A',
    couponCode: ord.couponCode || 'None',
    items,
    subtotal,
    discount,
    shipping,
    total,
  }
}

function drawDeliverySheetPage(sheet, logoImg) {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')

  // Crisp printable white background
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Outer border frame
  ctx.strokeStyle = '#163829'
  ctx.lineWidth = 4
  drawRoundedRect(ctx, 42, 42, CANVAS_W - 84, CANVAS_H - 84, 18)
  ctx.stroke()

  // Top Header Band
  ctx.fillStyle = '#163829'
  drawRoundedRect(ctx, 56, 56, CANVAS_W - 112, 138, 14)
  ctx.fill()

  if (logoImg) {
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, 78, 76, 98, 98, 12)
    ctx.fill()
    ctx.drawImage(logoImg, 84, 82, 86, 86)
  }

  const titleX = logoImg ? 198 : 82
  ctx.fillStyle = '#e8c872'
  ctx.font = 'bold 17px "DM Sans", sans-serif'
  ctx.fillText('PROTECT LIFE SCIENCES', titleX, 102)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px "Cormorant Garamond", Georgia, serif'
  ctx.fillText('COURIER DISPATCH & DELIVERY SHEET', titleX, 146)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#fde68a'
  ctx.font = 'bold 28px "DM Sans", sans-serif'
  ctx.fillText(`Order ${sheet.orderRef}`, CANVAS_W - 82, 114)
  ctx.fillStyle = '#d1fae5'
  ctx.font = '18px "DM Sans", sans-serif'
  ctx.fillText(`Date: ${sheet.dateStr} · Status: ${sheet.status.toUpperCase()}`, CANVAS_W - 82, 148)
  ctx.textAlign = 'left'

  // Payment Collection Banner
  ctx.fillStyle = sheet.isPrepaid ? '#ecfdf5' : '#fef3c7'
  drawRoundedRect(ctx, 56, 214, CANVAS_W - 112, 66, 12)
  ctx.fill()
  ctx.strokeStyle = sheet.isPrepaid ? '#059669' : '#d97706'
  ctx.lineWidth = 2.5
  ctx.stroke()

  ctx.fillStyle = sheet.isPrepaid ? '#065f46' : '#92400e'
  ctx.font = 'bold 24px "DM Sans", sans-serif'
  ctx.fillText(sheet.paymentModeLabel, 82, 255)
  ctx.textAlign = 'right'
  ctx.font = '18px "DM Sans", sans-serif'
  ctx.fillText(`Method: ${sheet.paymentMethod}`, CANVAS_W - 82, 254)
  ctx.textAlign = 'left'

  // Deliver To Box (Left) & Courier Details Box (Right)
  const boxTop = 304
  const boxH = 380
  const leftW = 600
  const rightX = 682
  const rightW = CANVAS_W - 56 - rightX

  ctx.fillStyle = '#f8faf9'
  drawRoundedRect(ctx, 56, boxTop, leftW, boxH, 14)
  ctx.fill()
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#163829'
  ctx.font = 'bold 17px "DM Sans", sans-serif'
  ctx.fillText('DELIVER TO (RECIPIENT)', 82, boxTop + 38)

  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(82, boxTop + 52)
  ctx.lineTo(56 + leftW - 26, boxTop + 52)
  ctx.stroke()

  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 28px "DM Sans", sans-serif'
  ctx.fillText(sheet.customerName.toUpperCase(), 82, boxTop + 94)

  ctx.font = '21px "DM Sans", sans-serif'
  ctx.fillStyle = '#1e293b'
  let curY = wrapText(ctx, sheet.addressLine, 82, boxTop + 136, leftW - 54, 30, 4)

  ctx.font = 'bold 22px "DM Sans", sans-serif'
  ctx.fillStyle = '#0f172a'
  curY = wrapText(ctx, sheet.cityStatePin, 82, curY + 8, leftW - 54, 30, 2)

  ctx.fillStyle = '#163829'
  ctx.font = 'bold 24px "DM Sans", sans-serif'
  ctx.fillText(`Phone: ${sheet.customerPhone}`, 82, boxTop + boxH - 58)
  ctx.fillStyle = '#475569'
  ctx.font = '18px "DM Sans", sans-serif'
  ctx.fillText(`Email: ${sheet.customerEmail}`, 82, boxTop + boxH - 26)

  // Right Box: Courier & Tracking
  ctx.fillStyle = '#fffdf7'
  drawRoundedRect(ctx, rightX, boxTop, rightW, boxH, 14)
  ctx.fill()
  ctx.strokeStyle = '#c9a84c'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#8a6d1b'
  ctx.font = 'bold 17px "DM Sans", sans-serif'
  ctx.fillText('COURIER & FULFILLMENT DETAILS', rightX + 24, boxTop + 38)

  ctx.strokeStyle = '#f3e8c8'
  ctx.beginPath()
  ctx.moveTo(rightX + 24, boxTop + 52)
  ctx.lineTo(rightX + rightW - 24, boxTop + 52)
  ctx.stroke()

  const detailRows = [
    ['Courier Partner', sheet.courierPartner],
    ['Tracking / AWB ID', sheet.trackingNumber],
    ['Payment Ref', sheet.paymentId],
    ['Courier Instructions', sheet.dispatchNotes],
  ]
  let rY = boxTop + 90
  for (const [label, val] of detailRows) {
    ctx.fillStyle = '#64748b'
    ctx.font = 'bold 14px "DM Sans", sans-serif'
    ctx.fillText(label.toUpperCase(), rightX + 24, rY)
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 20px "DM Sans", sans-serif'
    rY = wrapText(ctx, val, rightX + 24, rY + 26, rightW - 48, 25, 2) + 14
  }

  // Sender / Return Box
  const senderTop = boxTop + boxH + 22
  ctx.fillStyle = '#f1f5f9'
  drawRoundedRect(ctx, 56, senderTop, CANVAS_W - 112, 92, 12)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 16px "DM Sans", sans-serif'
  ctx.fillText('SHIP FROM / IF UNDELIVERED RETURN TO:', 80, senderTop + 34)
  ctx.fillStyle = '#334155'
  ctx.font = '18px "DM Sans", sans-serif'
  ctx.fillText(
    'Protect Life Sciences · Dispatch & Wellness Logistics Desk · Support: +91 73850 60011 · www.protectgummies.com',
    80,
    senderTop + 66
  )

  // Packing Slip Items Table
  const tableTop = senderTop + 114
  ctx.fillStyle = '#163829'
  drawRoundedRect(ctx, 56, tableTop, CANVAS_W - 112, 46, 10)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 17px "DM Sans", sans-serif'
  ctx.fillText('PRODUCT / SKU DESCRIPTION', 80, tableTop + 29)
  ctx.fillText('QTY', 830, tableTop + 29)
  ctx.fillText('MRP', 940, tableTop + 29)
  ctx.textAlign = 'right'
  ctx.fillText('AMOUNT', CANVAS_W - 80, tableTop + 29)
  ctx.textAlign = 'left'

  let rowY = tableTop + 76
  const maxItems = Math.min(sheet.items.length, 10)
  for (let i = 0; i < maxItems; i += 1) {
    const item = sheet.items[i]
    const qty = Number(item.quantity || 1)
    const price = Number(item.price || 0)
    const lineTotal = qty * price

    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 19px "DM Sans", sans-serif'
    const nameEnd = wrapText(ctx, item.name || 'Protect Gummies', 80, rowY, 710, 26, 2)
    ctx.font = 'bold 19px "DM Sans", sans-serif'
    ctx.fillText(String(qty), 840, rowY)
    ctx.fillText(`₹${price.toLocaleString('en-IN')}`, 940, rowY)
    ctx.textAlign = 'right'
    ctx.fillText(`₹${lineTotal.toLocaleString('en-IN')}`, CANVAS_W - 80, rowY)
    ctx.textAlign = 'left'

    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(64, Math.max(nameEnd + 4, rowY + 18))
    ctx.lineTo(CANVAS_W - 64, Math.max(nameEnd + 4, rowY + 18))
    ctx.stroke()

    rowY = Math.max(nameEnd + 28, rowY + 46)
  }

  // Totals Summary Box
  const sumY = Math.max(rowY + 16, 1340)
  ctx.fillStyle = '#f8faf9'
  drawRoundedRect(ctx, 720, sumY, CANVAS_W - 776, 166, 12)
  ctx.fill()
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#475569'
  ctx.font = '19px "DM Sans", sans-serif'
  ctx.fillText('Subtotal:', 748, sumY + 38)
  ctx.fillText(`Discount (${sheet.couponCode}):`, 748, sumY + 72)
  ctx.fillText('Shipping:', 748, sumY + 106)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 19px "DM Sans", sans-serif'
  ctx.fillText(`₹${sheet.subtotal.toLocaleString('en-IN')}`, CANVAS_W - 82, sumY + 38)
  ctx.fillText(`-₹${sheet.discount.toLocaleString('en-IN')}`, CANVAS_W - 82, sumY + 72)
  ctx.fillText(sheet.shipping === 0 ? 'Free' : `₹${sheet.shipping}`, CANVAS_W - 82, sumY + 106)

  ctx.fillStyle = '#163829'
  ctx.font = 'bold 25px "DM Sans", sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText('GRAND TOTAL:', 748, sumY + 148)
  ctx.textAlign = 'right'
  ctx.fillText(`₹${sheet.total.toLocaleString('en-IN')}`, CANVAS_W - 82, sumY + 148)
  ctx.textAlign = 'left'

  // Footer Handover Signature Line
  const footY = CANVAS_H - 125
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(64, footY)
  ctx.lineTo(CANVAS_W - 64, footY)
  ctx.stroke()

  ctx.fillStyle = '#475569'
  ctx.font = 'bold 17px "DM Sans", sans-serif'
  ctx.fillText('Packed By: ________________________', 80, footY + 42)
  ctx.fillText('Courier Pickup Sign / Stamp: ________________________', 480, footY + 42)
  ctx.textAlign = 'right'
  ctx.fillText('Protect Life Sciences · Dispatch Copy', CANVAS_W - 80, footY + 42)
  ctx.textAlign = 'left'

  const jpegUrl = canvas.toDataURL('image/jpeg', 0.92)
  return {
    width: CANVAS_W,
    height: CANVAS_H,
    jpegBytes: dataUrlToUint8Array(jpegUrl),
  }
}

export async function generateDeliverySheetsPdf(orders = [], overridesById = {}) {
  const list = Array.isArray(orders) ? orders : []
  if (list.length === 0) {
    throw new Error('No orders selected for delivery sheet export.')
  }
  const logoImg = await loadImageSafe('/images/protect-logo.png')
  const pages = list.map((ord) => {
    const sheet = formatOrderDeliverySheet(ord, overridesById[ord.id] || {})
    return drawDeliverySheetPage(sheet, logoImg)
  })
  return buildPdfFromJpegPages(pages)
}
