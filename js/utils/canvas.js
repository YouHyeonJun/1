import { showToast } from './dom.js';

export function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function wrapCanvasLines(ctx, text, maxWidth, maxLines = 2) {
  const str = String(text || '');
  if (!str) return [''];
  const tokens = str.split(/(\s+)/);
  const lines = [];
  let current = '';

  for (const tk of tokens) {
    const candidate = current + tk;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (current.trim().length > 0) {
      lines.push(current.trim());
      if (lines.length === maxLines) break;
      current = tk.trimStart();
    } else {
      let chunk = '';
      for (const ch of tk) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          if (lines.length === maxLines) break;
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && current.trim()) {
    lines.push(current.trim());
  }
  if (lines.length === maxLines && str.length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 2 ? `${last.slice(0, -1)}…` : `${last}…`;
  }
  return lines;
}

export function drawPill(ctx, x, y, text, palette, fontFamily, { fontSize = 15, height = 28, padX = 10, radius = 8 } = {}) {
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  const w = ctx.measureText(text).width + padX * 2;
  drawRoundedRect(ctx, x, y, w, height, radius);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  if (palette.border) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.border;
    ctx.stroke();
  }
  ctx.fillStyle = palette.fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX, y + height / 2 + 0.5);
  ctx.textBaseline = 'top';
  return w;
}

export function downloadCanvasAsPng(canvas, fileName, successMessage) {
  canvas.toBlob(blob => {
    if (!blob) {
      showToast('이미지 생성에 실패했습니다.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(successMessage);
  }, 'image/png');
}
