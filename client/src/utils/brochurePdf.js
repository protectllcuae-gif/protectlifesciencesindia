/**
 * Client-side Marketing Brochure PDF generator for Protect Life Sciences.
 * Renders crisp A4 pages on high-resolution canvases and packages them into
 * a standard multi-page PDF 1.4 document with zero external dependencies.
 */

const A4_WIDTH_PT = 595.28
const A4_HEIGHT_PT = 841.89
const CANVAS_W = 1240
const CANVAS_H = 1754

export function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(',')[1] || ''
  const binary = atob(base64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/**
 * Packages JPEG canvas pages into a spec-compliant multi-page PDF 1.4 Uint8Array.
 * Exported for unit testing as well as browser downloads.
 */
export function buildPdfBytesFromJpegPages(pages) {
  const encoder = new TextEncoder()
  const chunks = []
  let byteOffset = 0
  const offsets = [0]

  const pushBytes = (bytes) => {
    chunks.push(bytes)
    byteOffset += bytes.length
  }
  const pushStr = (str) => pushBytes(encoder.encode(str))

  // Header + binary marker
  pushStr('%PDF-1.4\n')
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  const pageCount = pages.length
  const pageRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')

  // Object 1: Catalog
  offsets[1] = byteOffset
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')

  // Object 2: Pages tree
  offsets[2] = byteOffset
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${pageRefs} ] /Count ${pageCount} >>\nendobj\n`)

  pages.forEach((page, index) => {
    const pObj = 3 + index * 3
    const cObj = pObj + 1
    const imgObj = pObj + 2
    const contentStream = `q\n${A4_WIDTH_PT} 0 0 ${A4_HEIGHT_PT} 0 0 cm\n/Im0 Do\nQ\n`

    offsets[pObj] = byteOffset
    pushStr(
      `${pObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH_PT} ${A4_HEIGHT_PT}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${cObj} 0 R >>\nendobj\n`
    )

    offsets[cObj] = byteOffset
    pushStr(
      `${cObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    )

    offsets[imgObj] = byteOffset
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    )
    pushBytes(page.jpegBytes)
    pushStr('\nendstream\nendobj\n')
  })

  const totalObjects = 2 + pageCount * 3
  const xrefStart = byteOffset
  pushStr(`xref\n0 ${totalObjects + 1}\n`)
  pushStr('0000000000 65535 f \n')
  for (let i = 1; i <= totalObjects; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`)

  const merged = new Uint8Array(byteOffset)
  let pos = 0
  for (const chunk of chunks) {
    merged.set(chunk, pos)
    pos += chunk.length
  }
  return merged
}

export function buildPdfFromJpegPages(pages) {
  return new Blob([buildPdfBytesFromJpegPages(pages)], { type: 'application/pdf' })
}

export function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null)
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

export function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  let line = ''
  let curY = y
  let lineCount = 0

  for (let i = 0; i < words.length; i += 1) {
    const testLine = line ? `${line} ${words[i]}` : words[i]
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lineCount += 1
      if (lineCount >= maxLines) {
        ctx.fillText(`${line}...`, x, curY)
        return curY + lineHeight
      }
      ctx.fillText(line, x, curY)
      line = words[i]
      curY += lineHeight
    } else {
      line = testLine
    }
  }
  if (line) {
    ctx.fillText(line, x, curY)
    curY += lineHeight
  }
  return curY
}

function drawCoverPage(logoImg, options) {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')

  // Deep emerald background gradient
  const bg = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H)
  bg.addColorStop(0, '#04140f')
  bg.addColorStop(0.5, '#09281d')
  bg.addColorStop(1, '#051812')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Subtle gold halo
  const halo = ctx.createRadialGradient(CANVAS_W / 2, 460, 40, CANVAS_W / 2, 460, 520)
  halo.addColorStop(0, 'rgba(232, 200, 114, 0.16)')
  halo.addColorStop(1, 'rgba(232, 200, 114, 0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Gold border frame
  ctx.strokeStyle = 'rgba(232, 200, 114, 0.55)'
  ctx.lineWidth = 3
  drawRoundedRect(ctx, 48, 48, CANVAS_W - 96, CANVAS_H - 96, 28)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(232, 200, 114, 0.2)'
  ctx.lineWidth = 1.5
  drawRoundedRect(ctx, 64, 64, CANVAS_W - 128, CANVAS_H - 128, 22)
  ctx.stroke()

  // Eyebrow
  ctx.textAlign = 'center'
  ctx.fillStyle = '#e8c872'
  ctx.font = 'bold 24px Georgia, serif'
  ctx.fillText('FROM DUBAI TO INDIA  •  PRODUCT MARKETING BOOK', CANVAS_W / 2, 160)

  // Logo badge
  if (logoImg) {
    const targetW = 320
    const ratio = logoImg.height / logoImg.width || 0.45
    const targetH = Math.min(180, targetW * ratio)
    const drawW = targetH / ratio
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
    drawRoundedRect(ctx, CANVAS_W / 2 - 210, 215, 420, 210, 26)
    ctx.fill()
    ctx.drawImage(logoImg, CANVAS_W / 2 - drawW / 2, 320 - targetH / 2, drawW, targetH)
  } else {
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 54px Georgia, serif'
    ctx.fillText('PROTECT LIFE SCIENCES', CANVAS_W / 2, 330)
  }

  // Main Title
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 74px Georgia, serif'
  ctx.fillText(options.title || 'Protect Gummies', CANVAS_W / 2, 560)

  ctx.fillStyle = '#e8c872'
  ctx.font = 'italic 44px Georgia, serif'
  ctx.fillText(options.subtitle || 'Science-Backed Nutraceutical Catalog', CANVAS_W / 2, 628)

  // Gold separator
  ctx.fillStyle = 'rgba(232, 200, 114, 0.65)'
  ctx.fillRect(CANVAS_W / 2 - 140, 675, 280, 3)

  // Highlights box
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
  drawRoundedRect(ctx, 130, 740, CANVAS_W - 260, 420, 24)
  ctx.fill()
  ctx.strokeStyle = 'rgba(232, 200, 114, 0.35)'
  ctx.lineWidth = 2
  ctx.stroke()

  const pillars = [
    'Pharmaceutical-Grade & Lab-Tested Quality Standards',
    'Trusted Globally  •  Formulated Under USA Technical Guidance',
    '100% Vegetarian, Sugar-Free Delicious Gummy Format',
    `${options.productCount} Premium Daily Wellness Formulations (30 Gummies / Jar)`,
  ]
  ctx.textAlign = 'left'
  ctx.font = 'bold 28px Arial, sans-serif'
  pillars.forEach((line, idx) => {
    const py = 825 + idx * 90
    ctx.fillStyle = '#e8c872'
    ctx.fillText('✦', 180, py)
    ctx.fillStyle = '#f8f3e6'
    ctx.fillText(line, 230, py)
  })

  // Price Mode badge
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(232, 200, 114, 0.16)'
  drawRoundedRect(ctx, CANVAS_W / 2 - 230, 1235, 460, 68, 34)
  ctx.fill()
  ctx.strokeStyle = 'rgba(232, 200, 114, 0.55)'
  ctx.stroke()
  ctx.fillStyle = '#fde68a'
  ctx.font = 'bold 25px Arial, sans-serif'
  ctx.fillText(
    options.includePrices ? 'RETAIL CATALOG  •  WITH MRP PRICES' : 'STORE PRESENTATION  •  CATALOG EDITION',
    CANVAS_W / 2,
    1278
  )

  // Contact Footer Box
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 30px Arial, sans-serif'
  ctx.fillText('Retail Enquiries & Wholesale Orders', CANVAS_W / 2, 1460)
  ctx.fillStyle = '#e8c872'
  ctx.font = 'bold 34px Arial, sans-serif'
  ctx.fillText(options.contactText || 'WhatsApp: +91 7385060011', CANVAS_W / 2, 1515)
  ctx.fillStyle = 'rgba(248, 243, 230, 0.78)'
  ctx.font = '24px Arial, sans-serif'
  ctx.fillText('Protect Life Sciences  •  protectgummies.com', CANVAS_W / 2, 1575)

  return {
    width: CANVAS_W,
    height: CANVAS_H,
    jpegBytes: dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92)),
  }
}

function drawCatalogPage(items, imagesMap, pageNum, totalPages, options) {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')

  // Warm luxury cream page background
  ctx.fillStyle = '#faf7f0'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Top Header Strip
  ctx.fillStyle = '#061c14'
  ctx.fillRect(0, 0, CANVAS_W, 130)
  ctx.fillStyle = '#e8c872'
  ctx.fillRect(0, 126, CANVAS_W, 4)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#e8c872'
  ctx.font = 'bold 22px Arial, sans-serif'
  ctx.fillText('PROTECT LIFE SCIENCES', 64, 58)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px Georgia, serif'
  ctx.fillText('Product Catalog & Formulations', 64, 100)

  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(248, 243, 230, 0.8)'
  ctx.font = 'bold 22px Arial, sans-serif'
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, CANVAS_W - 64, 84)

  // 2x2 Grid of Product Cards
  const marginX = 56
  const gapX = 36
  const gapY = 34
  const cardW = (CANVAS_W - marginX * 2 - gapX) / 2
  const cardH = 710
  const startY = 166

  items.forEach((product, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = marginX + col * (cardW + gapX)
    const y = startY + row * (cardH + gapY)

    // Card shell
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, x, y, cardW, cardH, 22)
    ctx.fill()
    ctx.strokeStyle = 'rgba(22, 56, 41, 0.16)'
    ctx.lineWidth = 2
    ctx.stroke()

    // Image Container
    const imgBoxX = x + 22
    const imgBoxY = y + 22
    const imgBoxW = cardW - 44
    const imgBoxH = 295
    ctx.fillStyle = '#f3efe4'
    drawRoundedRect(ctx, imgBoxX, imgBoxY, imgBoxW, imgBoxH, 16)
    ctx.fill()

    const img = imagesMap.get(product.image_url)
    if (img) {
      ctx.save()
      drawRoundedRect(ctx, imgBoxX, imgBoxY, imgBoxW, imgBoxH, 16)
      ctx.clip()
      const scale = Math.min(imgBoxW / img.width, imgBoxH / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      ctx.drawImage(
        img,
        imgBoxX + (imgBoxW - dw) / 2,
        imgBoxY + (imgBoxH - dh) / 2,
        dw,
        dh
      )
      ctx.restore()
    } else {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#8a6d1b'
      ctx.font = 'bold 22px Arial, sans-serif'
      ctx.fillText('Protect Gummies', imgBoxX + imgBoxW / 2, imgBoxY + imgBoxH / 2)
    }

    // Category Badge
    const category = (product.category || 'Wellness').toUpperCase()
    ctx.textAlign = 'left'
    ctx.fillStyle = '#163829'
    drawRoundedRect(ctx, x + 24, y + 334, Math.min(cardW - 48, category.length * 14 + 34), 34, 17)
    ctx.fill()
    ctx.fillStyle = '#e8c872'
    ctx.font = 'bold 16px Arial, sans-serif'
    ctx.fillText(category, x + 40, y + 357)

    // Product Title
    ctx.fillStyle = '#0d261c'
    ctx.font = 'bold 25px Georgia, serif'
    const afterTitleY = wrapText(ctx, product.name, x + 24, y + 402, cardW - 48, 30, 2)

    // Active Ingredients / Short Description
    ctx.fillStyle = '#4a5568'
    ctx.font = '19px Arial, sans-serif'
    const detailText = product.ingredients
      ? `Key Actives: ${product.ingredients}`
      : product.short_description || ''
    const afterDescY = wrapText(ctx, detailText, x + 24, afterTitleY + 12, cardW - 48, 25, 2)

    // Benefits pills / bullets
    const benefitsList = String(product.benefits || '')
      .split('|')
      .map((b) => b.trim())
      .filter(Boolean)
      .slice(0, 3)

    let benY = Math.max(afterDescY + 14, y + 528)
    ctx.font = 'bold 17px Arial, sans-serif'
    benefitsList.forEach((b) => {
      if (benY < y + cardH - 92) {
        ctx.fillStyle = '#2d6a4f'
        ctx.fillText('✓', x + 24, benY)
        ctx.fillStyle = '#222b26'
        ctx.fillText(b.slice(0, 44), x + 48, benY)
        benY += 27
      }
    })

    // Bottom Divider & Price / Pack Bar
    const barY = y + cardH - 70
    ctx.strokeStyle = 'rgba(22, 56, 41, 0.12)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x + 24, barY)
    ctx.lineTo(x + cardW - 24, barY)
    ctx.stroke()

    if (options.includePrices) {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#64748b'
      ctx.font = 'bold 17px Arial, sans-serif'
      ctx.fillText('MRP (30 Gummies)', x + 24, barY + 40)

      ctx.textAlign = 'right'
      ctx.fillStyle = '#061c14'
      ctx.font = 'bold 30px Arial, sans-serif'
      const priceVal = Number(product.price) || 0
      ctx.fillText(`₹${priceVal.toLocaleString('en-IN')}`, x + cardW - 24, barY + 43)
    } else {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#163829'
      ctx.font = 'bold 19px Arial, sans-serif'
      ctx.fillText('30 Gummies  •  Pharma-Grade Standard', x + 24, barY + 40)
    }
  })

  // Footer
  ctx.fillStyle = '#061c14'
  ctx.fillRect(0, CANVAS_H - 72, CANVAS_W, 72)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#e8c872'
  ctx.font = 'bold 19px Arial, sans-serif'
  ctx.fillText(options.contactText || 'Orders & Distribution: +91 7385060011', 56, CANVAS_H - 29)
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)'
  ctx.font = 'bold 18px Arial, sans-serif'
  ctx.fillText('Premium Quality  •  Pharma Grade  •  Great Taste', CANVAS_W - 56, CANVAS_H - 29)

  return {
    width: CANVAS_W,
    height: CANVAS_H,
    jpegBytes: dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92)),
  }
}

/**
 * Generates and downloads a multi-page Marketing Brochure PDF for the supplied products.
 */
export async function generateBrochurePdf(products, options = {}) {
  const list = Array.isArray(products) ? products : []
  if (list.length === 0) {
    throw new Error('No products available to include in the brochure.')
  }

  const imagePaths = Array.from(
    new Set(['/images/protect-logo.png', ...list.map((p) => p.image_url).filter(Boolean)])
  )
  const loaded = await Promise.all(
    imagePaths.map(async (src) => [src, await loadImageSafe(src)])
  )
  const imagesMap = new Map(loaded)
  const logoImg = imagesMap.get('/images/protect-logo.png') || null

  const perPage = 4
  const chunks = []
  for (let i = 0; i < list.length; i += perPage) {
    chunks.push(list.slice(i, i + perPage))
  }

  const totalPages = 1 + chunks.length
  const pages = [
    drawCoverPage(logoImg, { ...options, productCount: list.length }),
    ...chunks.map((group, idx) =>
      drawCatalogPage(group, imagesMap, idx + 2, totalPages, options)
    ),
  ]

  const blob = buildPdfFromJpegPages(pages)
  const filename = options.includePrices
    ? 'Protect-Gummies-Marketing-Brochure-MRP.pdf'
    : 'Protect-Gummies-Marketing-Brochure.pdf'

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1500)

  return { filename, pageCount: totalPages, productCount: list.length }
}
