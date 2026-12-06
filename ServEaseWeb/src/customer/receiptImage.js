import receiptLogo from '../assets/servease_logo.png';

// ₱2,000 for whole amounts, ₱2,000.50 when there are centavos (matches the receipt).
export const formatReceiptPeso = (value) => {
  const n = Number(value) || 0;
  return `₱${n.toLocaleString('en-PH', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

export const receiptImageFilename = (receipt) => {
  const reference = String(receipt?.receiptNo || receipt?.requestNumber || 'payment')
    .trim()
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'payment';
  return `ServEase-Receipt-${reference}.png`;
};

// Canvas does not wrap or ellipsis text itself. Keep long names and payment references inside the
// receipt rather than allowing them to run through the border or into another column.
const receiptCanvasText = (ctx, value, maxWidth) => {
  const text = String(value || '—');
  if (ctx.measureText(text).width <= maxWidth) return text;
  let shortened = text;
  while (shortened && ctx.measureText(`${shortened}…`).width > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return shortened ? `${shortened}…` : '…';
};

const loadReceiptLogo = () =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    // A decorative logo failure must not block the customer's payment record from downloading.
    image.onerror = () => resolve(null);
    image.src = receiptLogo;
  });

// Render directly with the browser Canvas API: no print/PDF intermediate and no extra dependency.
export async function downloadReceiptImage(receipt) {
  if (!receipt) throw new Error('There is no receipt to download.');

  const scale = 2;
  const width = 640;
  const height = 480;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not create the receipt image.');

  const logoPromise = loadReceiptLogo();
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Fall back to the browser's sans-serif font if the web font cannot be loaded.
    }
  }
  const logo = await logoPromise;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#18315B';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, width - 5, height - 5);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const left = 38;
  const right = 618;
  const contentWidth = right - left;
  const draw = (value, x, y, maxWidth = right - x) => {
    ctx.fillText(receiptCanvasText(ctx, value, maxWidth), x, y);
  };
  const divider = (y) => {
    ctx.fillStyle = '#5B5959';
    ctx.fillRect(left, y, contentWidth, 1);
    ctx.fillStyle = '#000000';
  };
  const metaRow = (label, value, y) => {
    const labelText = `${label}: `;
    ctx.font = 'bold 11px Inter, Arial, sans-serif';
    ctx.fillText(labelText, left, y);
    const valueX = left + ctx.measureText(labelText).width;
    ctx.font = '11px Inter, Arial, sans-serif';
    draw(value, valueX, y, right - valueX);
  };
  const amountRow = (label, value, y) => {
    ctx.font = '11px Inter, Arial, sans-serif';
    draw(label, left, y, 450);
    draw(formatReceiptPeso(value), 520, y, right - 520);
  };

  if (logo) ctx.drawImage(logo, 18, 14, 54, 54);
  ctx.fillStyle = '#021E79';
  ctx.font = 'bold 15px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAYMENT RECEIPT', width / 2, 47);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#000000';

  metaRow('Receipt no.', receipt.receiptNo, 90);
  metaRow(
    'Service Request',
    receipt.requestNumber ? `#${String(receipt.requestNumber).replace(/^#/, '')}` : '',
    109
  );
  metaRow('Date Paid', receipt.datePaid, 128);
  metaRow('Payment Type', receipt.paymentType, 147);
  divider(166);

  ctx.textAlign = 'center';
  ctx.font = 'bold 10px Inter, Arial, sans-serif';
  draw(receipt.customerName, 190, 188, 220);
  draw(receipt.providerName, 450, 188, 190);
  ctx.font = 'italic 9px Inter, Arial, sans-serif';
  ctx.fillText('Received from', 190, 203);
  ctx.fillText('Sent to', 450, 203);
  ctx.textAlign = 'left';
  divider(222);

  ctx.font = 'bold 11px Inter, Arial, sans-serif';
  draw('Description', left, 244, 450);
  draw('Amount', 520, 244, right - 520);
  amountRow(receipt.lineItem, receipt.subtotal, 266);
  let itemY = 266;
  if (receipt.showParts) {
    itemY += 19;
    amountRow('Parts', receipt.parts, itemY);
  }
  if (receipt.showServiceFee) {
    itemY += 19;
    amountRow('Service Fee', receipt.serviceFee, itemY);
  }

  divider(itemY + 22 + Number(receipt.itemsGap || 0));
  const totalY = itemY + 44 + Number(receipt.itemsGap || 0);
  amountRow('TOTAL', receipt.total, totalY);

  const footerY = totalY + (receipt.compact ? 53 : 41);
  metaRow('Payment Method', receipt.methodLabel, footerY);
  metaRow('Payment Reference', receipt.reference, footerY + 24);

  const filename = receiptImageFilename(receipt);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Your browser could not create the receipt image.'));
    }, 'image/png');
  });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
  return filename;
}
