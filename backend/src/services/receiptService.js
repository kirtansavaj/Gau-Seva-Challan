const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { numberToWords } = require('../utils/numberToWords');

// Warm ledger paper palette aligned with Vaishnav Gau Seva Trust web workspace
const COLORS = {
    white: '#FFFFFF',
    paper: '#FAF7F2',
    surface: '#F3EDE4',
    surfaceSoft: '#F7F4EE',
    inkPrimary: '#1F1B16',
    inkSecondary: '#5E554A',
    inkMuted: '#7B7266',
    hairline: '#E3DACB',
    hairlineLight: '#EFEAE0',
    hairlineDashed: '#CFC5B4',
    forest: '#14332B',
    forestBg: '#EDF5F0',
    forestBorder: '#BBD7C6',
    saffron: '#B45309',
    saffronBg: '#FDF6EC',
    saffronBorder: '#E9CFA8'
};

/**
 * Segment mixed Latin/Gujarati/symbol text into font runs and compute total width.
 */
function segmentMixedText(doc, text, fontSize, bold = false) {
    if (!text) return { segments: [], totalWidth: 0 };
    const latinFont = bold ? 'Helvetica-Bold' : 'Helvetica';
    const segments = [];
    let currentFont = null;
    let currentSegment = '';

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const isGujarati = /[\u0A80-\u0AFF]/.test(char);
        const isUnicodeSymbol = /[•₹]/.test(char);
        const isSpace = /\s/.test(char);

        let font = currentFont || (isGujarati ? 'Gujarati' : isUnicodeSymbol ? 'English' : latinFont);
        if (isGujarati) font = 'Gujarati';
        else if (isUnicodeSymbol) font = 'English';
        else if (!isSpace) font = latinFont;

        if (font !== currentFont && currentFont !== null && !isSpace) {
            segments.push({ text: currentSegment, font: currentFont });
            currentSegment = char;
            currentFont = font;
        } else {
            currentFont = font;
            currentSegment += char;
        }
    }
    if (currentSegment) {
        segments.push({ text: currentSegment, font: currentFont });
    }

    let totalWidth = 0;
    for (const seg of segments) {
        doc.font(seg.font).fontSize(fontSize);
        totalWidth += doc.widthOfString(seg.text);
    }

    return { segments, totalWidth };
}

/**
 * Render mixed-script text on a single line with aligned baselines.
 */
function renderMixedText(doc, text, x, y, options = {}) {
    if (!text) return;
    const fontSize = options.fontSize || 10;
    const bold = Boolean(options.bold);
    const { segments, totalWidth } = segmentMixedText(doc, text, fontSize, bold);

    let currentX = x;
    if (options.align === 'center') {
        currentX = x + (options.width || 0) / 2 - totalWidth / 2;
    } else if (options.align === 'right') {
        currentX = x + (options.width || 0) - totalWidth;
    }

    for (const seg of segments) {
        const yOffset = seg.font === 'Gujarati'
            ? -(fontSize * 0.12)
            : seg.font === 'English'
                ? -(fontSize * 0.24)
                : 0;
        doc.font(seg.font).fontSize(fontSize);
        doc.text(seg.text, currentX, y + yOffset, { continued: false, lineBreak: false });
        currentX += doc.widthOfString(seg.text);
    }
}

/**
 * Wrap mixed-script text into lines fitting within maxWidth.
 */
function wrapMixedText(doc, text, maxWidth, fontSize, bold = false) {
    const words = String(text).trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return ['-'];

    const lines = [];
    let currentLine = '';

    for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (segmentMixedText(doc, candidate, fontSize, bold).totalWidth <= maxWidth) {
            currentLine = candidate;
        } else {
            if (currentLine) lines.push(currentLine);
            if (segmentMixedText(doc, word, fontSize, bold).totalWidth <= maxWidth) {
                currentLine = word;
            } else {
                let chunk = '';
                for (const ch of word) {
                    const nextChunk = chunk + ch;
                    if (segmentMixedText(doc, nextChunk, fontSize, bold).totalWidth <= maxWidth) {
                        chunk = nextChunk;
                    } else {
                        if (chunk) lines.push(chunk);
                        chunk = ch;
                    }
                }
                currentLine = chunk;
            }
        }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
}

let fontkitPatched = false;

/**
 * Guard against a fontkit GPOS bug where null anchors in NotoSansGujarati
 * throw `Cannot read properties of null (reading 'xCoordinate')`.
 */
function ensureFontkitNullAnchorGuard(doc) {
    if (fontkitPatched) return;
    try {
        doc.font('Gujarati');
        const gpos = doc._font?.font?._layoutEngine?.engine?.GPOSProcessor;
        if (gpos) {
            const proto = Object.getPrototypeOf(gpos);
            if (proto && !proto.__nullAnchorPatched) {
                if (typeof proto.applyAnchor === 'function') {
                    const origApplyAnchor = proto.applyAnchor;
                    proto.applyAnchor = function (markRecord, baseAnchor, baseGlyphIndex) {
                        if (!baseAnchor || !markRecord || !markRecord.markAnchor) return;
                        return origApplyAnchor.call(this, markRecord, baseAnchor, baseGlyphIndex);
                    };
                }
                if (typeof proto.getAnchor === 'function') {
                    const origGetAnchor = proto.getAnchor;
                    proto.getAnchor = function (anchor) {
                        if (!anchor) return { x: 0, y: 0 };
                        return origGetAnchor.call(this, anchor);
                    };
                }
                proto.__nullAnchorPatched = true;
                fontkitPatched = true;
            }
        }
    } catch (_) {
        // Non-fatal: continue with default fontkit behavior
    }
}

/**
 * Generate an official A4 PDF donation receipt aligned with the warm ledger design.
 * @param {Object} donation - The donation document from MongoDB
 * @returns {Promise<Buffer>} - The generated PDF buffer
 */
function generatePdfReceipt(donation) {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({ margin: 0, size: 'A4' });
            const buffers = [];

            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const englishFont = path.join(__dirname, '../assets/fonts/NotoSans-Regular.ttf');
            const gujaratiFont = path.join(__dirname, '../assets/fonts/NotoSansGujarati-Regular.ttf');
            doc.registerFont('English', englishFont);
            doc.registerFont('Gujarati', gujaratiFont);
            ensureFontkitNullAnchorGuard(doc);

            const pageW = doc.page.width;   // 595.28pt
            const pageH = doc.page.height;  // 841.89pt
            const px = 36;
            const contentW = pageW - px * 2;

            // Warm ledger top edge rule (deep forest + quiet saffron underline)
            doc.rect(0, 0, pageW, 4).fill(COLORS.forest);
            doc.rect(0, 4, pageW, 1.5).fill(COLORS.saffron);

            const emblemPath = path.join(__dirname, '../assets/images/trust-emblem.png');
            const logoFile = fs.existsSync(emblemPath) ? emblemPath : null;

            // --- HEADER ---
            const headerY = 32;
            const avatarSize = 56;

            if (logoFile) {
                doc.image(logoFile, px, headerY, { width: avatarSize, height: avatarSize });
            }

            const titleX = px + avatarSize + 16;
            doc.fillColor(COLORS.saffron);
            renderMixedText(doc, 'Vaishnav Gau Seva Trust  •  Surat', titleX, headerY + 4, { fontSize: 8.5, bold: true });

            doc.fillColor(COLORS.inkPrimary)
                .font('Helvetica-Bold')
                .fontSize(17)
                .text('VAISHNAV GAU SEVA TRUST', titleX, headerY + 18, { lineBreak: false });

            doc.fillColor(COLORS.inkSecondary)
                .font('Helvetica')
                .fontSize(9.5)
                .text('Helpline:', titleX, headerY + 40, { lineBreak: false });
            doc.fillColor(COLORS.inkPrimary)
                .font('Helvetica-Bold')
                .fontSize(9.5)
                .text('+91 87809 49494', titleX + 44, headerY + 40, { lineBreak: false });

            // Right receipt meta block
            const receiptDate = new Date(donation.receiptDate || donation.createdAt).toLocaleDateString('en-IN');
            doc.fillColor(COLORS.saffron)
                .font('Helvetica-Bold')
                .fontSize(9.5)
                .text('Donation Receipt', px, headerY + 4, { width: contentW, align: 'right' });

            const drawMetaRow = (label, value, y) => {
                doc.font('Helvetica-Bold').fontSize(9.5);
                const valW = doc.widthOfString(value);
                const valX = px + contentW - valW;
                doc.fillColor(COLORS.inkPrimary).text(value, valX, y, { lineBreak: false });

                doc.font('Helvetica').fontSize(9.5);
                const lblW = doc.widthOfString(label);
                doc.fillColor(COLORS.inkMuted).text(label, valX - 8 - lblW, y, { lineBreak: false });
            };

            drawMetaRow('Receipt No.', String(donation.challanNo || '-'), headerY + 22);
            drawMetaRow('Date', receiptDate, headerY + 38);

            const headerLineY = headerY + avatarSize + 20;
            doc.moveTo(px, headerLineY)
                .lineTo(px + contentW, headerLineY)
                .lineWidth(1)
                .strokeColor(COLORS.inkPrimary)
                .stroke();

            // --- AMOUNT SUMMARY VOUCHER BAND ---
            const amountStripY = headerLineY + 20;
            const amountFormatted = Number(donation.amount || 0).toLocaleString('en-IN');
            const amountInWords = numberToWords(Number(donation.amount || 0));
            const amountStartX = px + 20;
            const wordsMaxW = contentW - 160;
            const wordLines = wrapMixedText(doc, `In words: ${amountInWords}`, wordsMaxW, 9.5, false).slice(0, 2);
            const amountStripH = wordLines.length > 1 ? 88 : 76;

            doc.roundedRect(px, amountStripY, contentW, amountStripH, 10)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.paper, COLORS.hairline);

            doc.fillColor(COLORS.saffron)
                .font('Helvetica-Bold')
                .fontSize(8.5)
                .text('Amount received', amountStartX, amountStripY + 14, { lineBreak: false });

            doc.fillColor(COLORS.inkPrimary);
            renderMixedText(doc, `₹ ${amountFormatted}`, amountStartX, amountStripY + 28, { fontSize: 26, bold: true });

            doc.fillColor(COLORS.inkSecondary);
            wordLines.forEach((line, idx) => {
                doc.font('Helvetica').fontSize(9.5).text(line, amountStartX, amountStripY + 58 + idx * 12, { lineBreak: false });
            });

            // Right Paid status & payment mode
            const pillW = 58;
            const pillH = 20;
            const pillX = px + contentW - 20 - pillW;
            const pillY = amountStripY + 16;

            doc.roundedRect(pillX, pillY, pillW, pillH, 6)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.forestBg, COLORS.forestBorder);

            doc.save()
                .translate(pillX + 9, pillY + 5.5)
                .scale(9 / 24)
                .path('M5 13l4 4L19 7')
                .lineWidth(2.8)
                .lineCap('round')
                .lineJoin('round')
                .strokeColor(COLORS.forest)
                .stroke()
                .restore();

            doc.fillColor(COLORS.forest)
                .font('Helvetica-Bold')
                .fontSize(8.75)
                .text('Paid', pillX + 22, pillY + 5.5, { lineBreak: false });

            const modeLabel = 'Mode: ';
            const modeVal = String(donation.paymentMode || 'Cash');
            doc.font('Helvetica-Bold').fontSize(9);
            const modeValW = doc.widthOfString(modeVal);
            doc.font('Helvetica').fontSize(9);
            const modeLblW = doc.widthOfString(modeLabel);
            const modeStartX = px + contentW - 20 - (modeLblW + modeValW);

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(9).text(modeLabel, modeStartX, pillY + 28, { lineBreak: false });
            doc.fillColor(COLORS.inkPrimary).font('Helvetica-Bold').fontSize(9).text(modeVal, modeStartX + modeLblW, pillY + 28, { lineBreak: false });

            // --- DONOR & CONTRIBUTION LEDGER GRID ---
            const gridY = amountStripY + amountStripH + 20;
            const leftColW = Math.round(contentW * 0.58);
            const rightColW = contentW - leftColW;
            const rightColX = px + leftColW;
            const padX = 20;

            const donorNameLines = wrapMixedText(doc, donation.donorName || '-', leftColW - padX * 2, 11, true).slice(0, 3);
            const addressLines = wrapMixedText(doc, donation.address || '-', leftColW - padX * 2, 10, false).slice(0, 4);
            const typeLines = wrapMixedText(doc, donation.donationFor || 'General Gau Seva', rightColW - padX * 2 - 16, 9.5, true).slice(0, 2);
            const collectedLines = wrapMixedText(doc, donation.collectedBy || 'Admin', rightColW - padX * 2, 10, true).slice(0, 2);
            const remarksVal = donation.remarks && String(donation.remarks).trim() ? String(donation.remarks).trim() : '-';
            const remarkLines = wrapMixedText(doc, remarksVal, rightColW - padX * 2, 9.75, false).slice(0, 4);

            const leftHeight = 20 + 20 + (14 + donorNameLines.length * 15 + 16) + (14 + 16 + 16) + (14 + addressLines.length * 14 + 20);
            const typeBadgeH = 12 + typeLines.length * 13;
            const rightHeight = 20 + 20 + (14 + typeBadgeH + 16) + (14 + collectedLines.length * 14 + 16) + (14 + remarkLines.length * 14 + 20);
            const gridH = Math.max(leftHeight, rightHeight, 196);

            // Outer white card + quiet warm right column clipped inside rounded border
            doc.save();
            doc.roundedRect(px, gridY, contentW, gridH, 10).clip();
            doc.rect(px, gridY, leftColW, gridH).fill(COLORS.white);
            doc.rect(rightColX, gridY, rightColW, gridH).fill(COLORS.surfaceSoft);
            doc.restore();

            // Subtle emblem watermark centered inside ledger card
            if (logoFile) {
                const wmSize = 180;
                doc.save()
                    .roundedRect(px, gridY, contentW, gridH, 10)
                    .clip()
                    .opacity(0.04)
                    .image(logoFile, px + contentW / 2 - wmSize / 2, gridY + gridH / 2 - wmSize / 2, {
                        width: wmSize,
                        height: wmSize
                    })
                    .restore();
            }

            doc.roundedRect(px, gridY, contentW, gridH, 10)
                .lineWidth(0.75)
                .strokeColor(COLORS.hairline)
                .stroke();

            doc.moveTo(rightColX, gridY)
                .lineTo(rightColX, gridY + gridH)
                .lineWidth(0.75)
                .strokeColor(COLORS.hairline)
                .stroke();

            // Left column: Donor details
            let curY = gridY + 20;
            doc.fillColor(COLORS.saffron)
                .font('Helvetica-Bold')
                .fontSize(8.5)
                .text('Donor details', px + padX, curY, { lineBreak: false });
            curY += 20;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Donor name', px + padX, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.inkPrimary);
            donorNameLines.forEach((line, idx) => {
                renderMixedText(doc, line, px + padX, curY + idx * 15, { fontSize: 11, bold: true });
            });
            curY += donorNameLines.length * 15 + 8;
            doc.moveTo(px + padX, curY).lineTo(rightColX - padX, curY).lineWidth(0.75).strokeColor(COLORS.hairlineLight).stroke();
            curY += 8;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Mobile', px + padX, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.inkPrimary).font('Helvetica-Bold').fontSize(10).text(String(donation.mobile || '-'), px + padX, curY, { lineBreak: false });
            curY += 16 + 8;
            doc.moveTo(px + padX, curY).lineTo(rightColX - padX, curY).lineWidth(0.75).strokeColor(COLORS.hairlineLight).stroke();
            curY += 8;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Address', px + padX, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.inkSecondary);
            addressLines.forEach((line, idx) => {
                renderMixedText(doc, line, px + padX, curY + idx * 14, { fontSize: 10, bold: false });
            });

            // Right column: Contribution details
            let rY = gridY + 20;
            doc.fillColor(COLORS.saffron)
                .font('Helvetica-Bold')
                .fontSize(8.5)
                .text('Contribution details', rightColX + padX, rY, { lineBreak: false });
            rY += 20;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Donation purpose', rightColX + padX, rY, { lineBreak: false });
            rY += 13;
            const maxTypeLineW = Math.max(...typeLines.map((l) => segmentMixedText(doc, l, 9.5, true).totalWidth));
            const typeTagW = Math.min(rightColW - padX * 2, maxTypeLineW + 16);
            doc.roundedRect(rightColX + padX, rY, typeTagW, typeBadgeH, 4)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.surface, COLORS.hairline);
            doc.fillColor(COLORS.inkPrimary);
            typeLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padX + 8, rY + 6 + idx * 13, { fontSize: 9.5, bold: true });
            });
            rY += typeBadgeH + 8;
            doc.moveTo(rightColX + padX, rY).lineTo(px + contentW - padX, rY).lineWidth(0.75).strokeColor(COLORS.hairline).stroke();
            rY += 8;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Collected by', rightColX + padX, rY, { lineBreak: false });
            rY += 13;
            doc.fillColor(COLORS.inkPrimary);
            collectedLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padX, rY + idx * 14, { fontSize: 10, bold: true });
            });
            rY += collectedLines.length * 14 + 8;
            doc.moveTo(rightColX + padX, rY).lineTo(px + contentW - padX, rY).lineWidth(0.75).strokeColor(COLORS.hairline).stroke();
            rY += 8;

            doc.fillColor(COLORS.inkMuted).font('Helvetica').fontSize(8).text('Remarks', rightColX + padX, rY, { lineBreak: false });
            rY += 13;
            doc.fillColor(COLORS.inkSecondary);
            remarkLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padX, rY + idx * 14, { fontSize: 9.75, bold: false });
            });

            // --- BANK TRANSFER & UPI QR CARD (Warm Ledger Paper Surface) ---
            const bankY = gridY + gridH + 20;
            const qrPath = path.join(__dirname, '../assets/images/kotak-upi-qr.png');
            const hasQr = fs.existsSync(qrPath);
            const bankH = hasQr ? 124 : 96;

            doc.roundedRect(px, bankY, contentW, bankH, 10)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.surface, COLORS.hairline);

            const bankInnerX = px + 20;
            const qrBoxSize = 84;
            const bankInfoW = hasQr ? contentW - 20 - 20 - qrBoxSize - 20 : contentW - 40;

            doc.fillColor(COLORS.saffron)
                .font('Helvetica-Bold')
                .fontSize(8.5)
                .text('Direct bank transfer', bankInnerX, bankY + 16, { lineBreak: false });

            doc.fillColor(COLORS.inkPrimary)
                .font('Helvetica-Bold')
                .fontSize(9.25)
                .text('Kotak Mahindra Bank', bankInnerX, bankY + 15, { width: bankInfoW, align: 'right' });

            doc.moveTo(bankInnerX, bankY + 34)
                .lineTo(bankInnerX + bankInfoW, bankY + 34)
                .lineWidth(0.75)
                .strokeColor(COLORS.hairline)
                .stroke();

            const drawBankCell = (label, value, x, y) => {
                doc.fillColor(COLORS.inkMuted)
                    .font('Helvetica')
                    .fontSize(8)
                    .text(label, x, y, { lineBreak: false });
                doc.fillColor(COLORS.inkPrimary)
                    .font('Helvetica-Bold')
                    .fontSize(9.5)
                    .text(value, x, y + 11, { lineBreak: false });
            };

            const col2X = hasQr ? bankInnerX + 216 : bankInnerX + 250;
            const col3X = hasQr ? bankInnerX + 308 : bankInnerX + 360;

            if (hasQr) {
                // Clean 2-row bank layout so Account Name never crowds Account No.
                drawBankCell('Account name', 'VAISHNAV GAU SEVA TRUST', bankInnerX, bankY + 44);
                drawBankCell('Account no.', '8780949494', col2X, bankY + 44);

                drawBankCell('CRN no.', '281522977', bankInnerX, bankY + 76);
                drawBankCell('IFSC code', 'KKBK0000883', bankInnerX + 104, bankY + 76);
                drawBankCell('UPI ID', '8780949494@kotak', col2X, bankY + 76);

                doc.fillColor(COLORS.inkSecondary)
                    .font('Helvetica')
                    .fontSize(8)
                    .text('Accepted via GPay, PhonePe, Paytm, BHIM or any UPI app', bankInnerX, bankY + 104, { lineBreak: false });

                const qrBoxX = px + contentW - 20 - qrBoxSize;
                const qrBoxY = bankY + 12;
                doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 8)
                    .lineWidth(0.75)
                    .fillAndStroke(COLORS.white, COLORS.hairline);
                doc.image(qrPath, qrBoxX + 4, qrBoxY + 4, { width: qrBoxSize - 8, height: qrBoxSize - 8 });

                doc.fillColor(COLORS.inkSecondary)
                    .font('Helvetica-Bold')
                    .fontSize(7.25)
                    .text('Scan to pay (UPI)', qrBoxX - 4, qrBoxY + qrBoxSize + 6, { width: qrBoxSize + 8, align: 'center' });
            } else {
                drawBankCell('Account name', 'VAISHNAV GAU SEVA TRUST', bankInnerX, bankY + 44);
                drawBankCell('Account no.', '8780949494', col2X, bankY + 44);
                drawBankCell('CRN no.', '281522977', col3X, bankY + 44);
                drawBankCell('IFSC code', 'KKBK0000883', bankInnerX, bankY + 72);
            }

            // --- OFFICIAL FOOTER ---
            const footerLineY = bankY + bankH + 24;
            doc.save()
                .moveTo(px, footerLineY)
                .lineTo(px + contentW, footerLineY)
                .dash(3, { space: 3 })
                .lineWidth(0.75)
                .strokeColor(COLORS.hairlineDashed)
                .stroke()
                .restore();

            const footerTextY = footerLineY + 16;
            doc.fillColor(COLORS.inkPrimary)
                .font('Helvetica-Bold')
                .fontSize(9.75)
                .text('Thank you for supporting Gau Seva at Vaishnav Gau Seva Trust.', px, footerTextY, { lineBreak: false });
            doc.fillColor(COLORS.inkMuted)
                .font('Helvetica')
                .fontSize(8.25)
                .text('Computer-generated official ledger receipt; no physical signature required.', px, footerTextY + 14, { lineBreak: false });

            const stampText = `Ref ${String(donation.challanNo || '-')}`;
            doc.font('Courier-Bold').fontSize(8.5);
            const stampW = Math.max(120, doc.widthOfString(stampText) + 24);
            const stampH = 24;
            const stampX = px + contentW - stampW;
            const stampY = footerTextY + 2;

            doc.roundedRect(stampX, stampY, stampW, stampH, 6)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.paper, COLORS.hairline);
            doc.fillColor(COLORS.inkSecondary)
                .font('Courier-Bold')
                .fontSize(8.5)
                .text(stampText, stampX, stampY + 8, { width: stampW, align: 'center' });

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

module.exports = { generatePdfReceipt };
