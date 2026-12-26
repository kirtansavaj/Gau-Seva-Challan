const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { numberToWords } = require('../utils/numberToWords');

const COLORS = {
    white: '#FFFFFF',
    zinc900: '#18181B',
    zinc700: '#3F3F46',
    zinc600: '#52525B',
    zinc500: '#71717A',
    zinc400: '#A1A1AA',
    zinc300: '#D4D4D8',
    zinc200: '#E4E4E7',
    zinc100: '#F4F4F5',
    zinc50: '#FAFAFA',
    orange700: '#C2410C',
    orange600: '#EA580C',
    orange500: '#F97316',
    orange400: '#FB923C',
    orange200: '#FED7AA',
    orange100: '#FFEDD5',
    orange50: '#FFF7ED',
    amber900: '#9A3412',
    emerald800: '#065F46',
    emerald600: '#059669',
    emerald200: '#A7F3D0',
    emerald50: '#ECFDF5',
    darkDivider: '#3A3A3D'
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
                ? -(fontSize * 0.18)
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
            if (proto && typeof proto.applyAnchor === 'function' && !proto.__nullAnchorPatched) {
                const origApplyAnchor = proto.applyAnchor;
                proto.applyAnchor = function (markRecord, baseAnchor, baseGlyphIndex) {
                    if (!baseAnchor || !markRecord || !markRecord.markAnchor) return;
                    return origApplyAnchor.call(this, markRecord, baseAnchor, baseGlyphIndex);
                };
                proto.__nullAnchorPatched = true;
                fontkitPatched = true;
            }
        }
    } catch (_) {
        // Non-fatal: continue with default fontkit behavior
    }
}

/**
 * Generate a PDF receipt for a donation and return a Promise resolving to a Buffer.
 * Styled from the Stitch "Vaishnav Gau Seva Trust — Modern Donation Slip" A4 layout.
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

            // Register Unicode fonts alongside built-in Helvetica / Helvetica-Bold
            const englishFont = path.join(__dirname, '../assets/fonts/NotoSans-Regular.ttf');
            const gujaratiFont = path.join(__dirname, '../assets/fonts/NotoSansGujarati-Regular.ttf');
            doc.registerFont('English', englishFont);
            doc.registerFont('Gujarati', gujaratiFont);
            ensureFontkitNullAnchorGuard(doc);

            const pageW = doc.page.width;   // 595.28pt (matches 794px * 0.75)
            const pageH = doc.page.height;  // 841.89pt (matches 1123px * 0.75)
            const px = 36;                  // 48px * 0.75
            const contentW = pageW - px * 2;

            // --- TOP SAFFRON ACCENT BAR ---
            const topGrad = doc.linearGradient(0, 0, pageW, 0)
                .stop(0, COLORS.orange600)
                .stop(0.5, COLORS.orange500)
                .stop(1, COLORS.orange400);
            doc.rect(0, 0, pageW, 6).fill(topGrad);

            // --- SUBTLE CENTERED WATERMARK ---
            const emblemPath = path.join(__dirname, '../assets/images/trust-emblem.png');
            const logoFile = fs.existsSync(emblemPath) ? emblemPath : null;

            if (logoFile) {
                const wmSize = 255; // 340px * 0.75
                doc.save()
                    .opacity(0.035)
                    .image(logoFile, pageW / 2 - wmSize / 2, pageH * 0.55 - wmSize / 2, {
                        width: wmSize,
                        height: wmSize
                    })
                    .restore();
            }

            // --- HEADER ---
            const headerY = 36;
            const avatarSize = 60; // 80px * 0.75

            if (logoFile) {
                doc.image(logoFile, px, headerY, { width: avatarSize, height: avatarSize });
            }

            // Left title block
            const titleX = px + avatarSize + 15;
            doc.fillColor(COLORS.orange600);
            renderMixedText(doc, 'GAU SEVA PARIVAR • SURAT', titleX, headerY + 6, { fontSize: 8.25, bold: true });

            doc.fillColor(COLORS.zinc900)
                .font('Helvetica-Bold')
                .fontSize(17.25)
                .text('VAISHNAV GAU SEVA TRUST', titleX, headerY + 19, { lineBreak: false });

            doc.fillColor(COLORS.zinc600)
                .font('Helvetica')
                .fontSize(9.75)
                .text('Contact:', titleX, headerY + 42, { lineBreak: false });
            doc.fillColor(COLORS.zinc900)
                .font('Helvetica-Bold')
                .fontSize(9.75)
                .text('+91 87809 49494', titleX + 42, headerY + 42, { lineBreak: false });

            // Right receipt meta block
            const receiptDate = new Date(donation.receiptDate || donation.createdAt).toLocaleDateString('en-IN');
            doc.fillColor(COLORS.orange600)
                .font('Helvetica-Bold')
                .fontSize(9.75)
                .text('DONATION RECEIPT', px, headerY + 7, { width: contentW, align: 'right' });

            const drawMetaRow = (label, value, y) => {
                doc.font('Helvetica-Bold').fontSize(9.75);
                const valW = doc.widthOfString(value);
                const valX = px + contentW - valW;
                doc.fillColor(COLORS.zinc900).text(value, valX, y, { lineBreak: false });

                doc.font('Helvetica').fontSize(9.75);
                const lblW = doc.widthOfString(label);
                doc.fillColor(COLORS.zinc500).text(label, valX - 9 - lblW, y, { lineBreak: false });
            };

            drawMetaRow('Receipt No.', String(donation.challanNo || '-'), headerY + 26);
            drawMetaRow('Date', receiptDate, headerY + 41);

            const headerLineY = headerY + avatarSize + 20;
            doc.moveTo(px, headerLineY)
                .lineTo(px + contentW, headerLineY)
                .lineWidth(1.5)
                .strokeColor(COLORS.zinc900)
                .stroke();

            // --- AMOUNT SUMMARY STRIP ---
            const amountStripY = headerLineY + 22;
            const amountFormatted = Number(donation.amount || 0).toLocaleString('en-IN');
            const amountInWords = numberToWords(Number(donation.amount || 0));

            // Pre-calculate wrapped words next to amount to determine strip height
            doc.font('Helvetica-Bold').fontSize(31);
            const amountNumW = doc.widthOfString(amountFormatted);
            const rupeeSymbolW = segmentMixedText(doc, '₹ ', 31, true).totalWidth;
            const amountStartX = px + 24;
            const wordsX = amountStartX + rupeeSymbolW + amountNumW + 14;
            const rightBadgeReserve = 120;
            const wordsMaxW = Math.max(120, px + contentW - rightBadgeReserve - wordsX);
            const wordLines = wrapMixedText(doc, amountInWords, wordsMaxW, 10.5, false).slice(0, 2);
            const amountStripH = wordLines.length > 1 ? 82 : 74;

            doc.roundedRect(px, amountStripY, contentW, amountStripH, 12)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.orange50, COLORS.orange200);

            doc.fillColor(COLORS.orange700)
                .font('Helvetica-Bold')
                .fontSize(8.25)
                .text('AMOUNT RECEIVED', amountStartX, amountStripY + 15, { lineBreak: false });

            doc.fillColor(COLORS.zinc900);
            renderMixedText(doc, `₹ ${amountFormatted}`, amountStartX, amountStripY + 33, { fontSize: 31, bold: true });

            doc.fillColor(COLORS.zinc600);
            const wordsBaseY = wordLines.length > 1 ? amountStripY + 37 : amountStripY + 46;
            wordLines.forEach((line, idx) => {
                doc.font('Helvetica').fontSize(10.5).text(line, wordsX, wordsBaseY + idx * 14, { lineBreak: false });
            });

            // Right PAID pill & payment mode
            const pillW = 68;
            const pillH = 22;
            const pillX = px + contentW - 24 - pillW;
            const pillY = amountStripY + 17;

            doc.roundedRect(pillX, pillY, pillW, pillH, 11)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.emerald50, COLORS.emerald200);

            // Checkmark icon inside PAID pill
            doc.save()
                .translate(pillX + 11, pillY + 6)
                .scale(10 / 24)
                .path('M5 13l4 4L19 7')
                .lineWidth(3)
                .lineCap('round')
                .lineJoin('round')
                .strokeColor(COLORS.emerald600)
                .stroke()
                .restore();

            doc.fillColor(COLORS.emerald800)
                .font('Helvetica-Bold')
                .fontSize(9)
                .text('PAID', pillX + 26, pillY + 7, { lineBreak: false });

            const modeLabel = 'Mode: ';
            const modeVal = String(donation.paymentMode || 'Cash');
            doc.font('Helvetica-Bold').fontSize(9);
            const modeValW = doc.widthOfString(modeVal);
            doc.font('Helvetica').fontSize(9);
            const modeLblW = doc.widthOfString(modeLabel);
            const modeStartX = px + contentW - 24 - (modeLblW + modeValW);

            doc.fillColor(COLORS.zinc500).font('Helvetica').fontSize(9).text(modeLabel, modeStartX, pillY + 29, { lineBreak: false });
            doc.fillColor(COLORS.zinc900).font('Helvetica-Bold').fontSize(9).text(modeVal, modeStartX + modeLblW, pillY + 29, { lineBreak: false });

            // --- CLEAN HAIRLINE LEDGER GRID ---
            const gridY = amountStripY + amountStripH + 22;
            const leftColW = Math.round(contentW * (7 / 12)); // ~305pt
            const rightColW = contentW - leftColW;            // ~218pt
            const rightColX = px + leftColW;
            const padL = 21;
            const padR = 21;

            const donorNameLines = wrapMixedText(doc, donation.donorName || '-', leftColW - padL * 2, 11.5, true).slice(0, 3);
            const addressLines = wrapMixedText(doc, donation.address || '-', leftColW - padL * 2, 10.25, false).slice(0, 4);
            const typeLines = wrapMixedText(doc, donation.donationFor || 'General Fund', rightColW - padR * 2 - 18, 9.75, true).slice(0, 2);
            const collectedLines = wrapMixedText(doc, donation.collectedBy || 'Admin', rightColW - padR * 2, 10.25, true).slice(0, 2);
            const remarksVal = donation.remarks && String(donation.remarks).trim() ? String(donation.remarks).trim() : '-';
            const remarkLines = wrapMixedText(doc, remarksVal, rightColW - padR * 2, 10, false).slice(0, 4);

            const leftHeight = 20 + 18 + (14 + donorNameLines.length * 15 + 10) + (14 + 14 + 10) + (14 + addressLines.length * 14 + 18);
            const typeBadgeH = 12 + typeLines.length * 13;
            const rightHeight = 20 + 18 + (16 + typeBadgeH + 10) + (14 + collectedLines.length * 14 + 10) + (14 + remarkLines.length * 14 + 18);
            const gridH = Math.max(leftHeight, rightHeight, 185);

            // Outer white card + right-column tint clipped inside rounded border
            doc.save();
            doc.roundedRect(px, gridY, contentW, gridH, 12).clip();
            doc.rect(px, gridY, leftColW, gridH).fillOpacity(0.95).fill(COLORS.white);
            doc.rect(rightColX, gridY, rightColW, gridH).fillOpacity(0.7).fill(COLORS.zinc50);
            doc.restore();

            doc.roundedRect(px, gridY, contentW, gridH, 12)
                .lineWidth(0.75)
                .strokeColor(COLORS.zinc200)
                .stroke();

            doc.moveTo(rightColX, gridY)
                .lineTo(rightColX, gridY + gridH)
                .lineWidth(0.75)
                .strokeColor(COLORS.zinc200)
                .stroke();

            // Left column: Donor Information
            let curY = gridY + 20;
            doc.fillColor(COLORS.orange600)
                .font('Helvetica-Bold')
                .fontSize(8.25)
                .text('DONOR INFORMATION', px + padL, curY, { lineBreak: false });
            curY += 20;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('DONOR NAME', px + padL, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.zinc900);
            donorNameLines.forEach((line, idx) => {
                renderMixedText(doc, line, px + padL, curY + idx * 15, { fontSize: 11.5, bold: true });
            });
            curY += donorNameLines.length * 15 + 7;
            doc.moveTo(px + padL, curY).lineTo(rightColX - padL, curY).lineWidth(0.75).strokeColor(COLORS.zinc100).stroke();
            curY += 9;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('MOBILE NUMBER', px + padL, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.zinc900).font('Helvetica-Bold').fontSize(10.5).text(String(donation.mobile || '-'), px + padL, curY, { lineBreak: false });
            curY += 16 + 6;
            doc.moveTo(px + padL, curY).lineTo(rightColX - padL, curY).lineWidth(0.75).strokeColor(COLORS.zinc100).stroke();
            curY += 9;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('ADDRESS', px + padL, curY, { lineBreak: false });
            curY += 13;
            doc.fillColor(COLORS.zinc700);
            addressLines.forEach((line, idx) => {
                renderMixedText(doc, line, px + padL, curY + idx * 14, { fontSize: 10.25, bold: false });
            });

            // Right column: Donation Details
            let rY = gridY + 20;
            doc.fillColor(COLORS.orange600)
                .font('Helvetica-Bold')
                .fontSize(8.25)
                .text('DONATION DETAILS', rightColX + padR, rY, { lineBreak: false });
            rY += 20;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('DONATION TYPE', rightColX + padR, rY, { lineBreak: false });
            rY += 14;
            const maxTypeLineW = Math.max(...typeLines.map((l) => segmentMixedText(doc, l, 9.75, true).totalWidth));
            const typePillW = Math.min(rightColW - padR * 2, maxTypeLineW + 18);
            doc.roundedRect(rightColX + padR, rY, typePillW, typeBadgeH, 4).fill(COLORS.orange100);
            doc.fillColor(COLORS.amber900);
            typeLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padR + 9, rY + 6 + idx * 13, { fontSize: 9.75, bold: true });
            });
            rY += typeBadgeH + 9;
            doc.moveTo(rightColX + padR, rY).lineTo(px + contentW - padR, rY).lineWidth(0.75).strokeColor(COLORS.zinc200).stroke();
            rY += 9;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('COLLECTED BY', rightColX + padR, rY, { lineBreak: false });
            rY += 13;
            doc.fillColor(COLORS.zinc900);
            collectedLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padR, rY + idx * 14, { fontSize: 10.25, bold: true });
            });
            rY += collectedLines.length * 14 + 7;
            doc.moveTo(rightColX + padR, rY).lineTo(px + contentW - padR, rY).lineWidth(0.75).strokeColor(COLORS.zinc200).stroke();
            rY += 9;

            doc.fillColor(COLORS.zinc500).font('Helvetica-Bold').fontSize(8).text('REMARKS', rightColX + padR, rY, { lineBreak: false });
            rY += 13;
            doc.fillColor(COLORS.zinc600);
            remarkLines.forEach((line, idx) => {
                renderMixedText(doc, line, rightColX + padR, rY + idx * 14, { fontSize: 10, bold: false });
            });

            // --- GAU SEVA DEDICATION STRIP ---
            const dedY = gridY + gridH + 22;
            const dedH = 58;
            doc.roundedRect(px, dedY, contentW, dedH, 12)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.zinc50, COLORS.zinc200);

            doc.fillColor(COLORS.zinc900)
                .font('Helvetica-Bold')
                .fontSize(11.25)
                .text('Supporting Daily Gau Seva & Green Fodder', px + 18, dedY + 14, { lineBreak: false });

            doc.fillColor(COLORS.zinc600)
                .font('Helvetica')
                .fontSize(9.25)
                .text('Every contribution helps provide nutritious grass, clean shelter, and care for cows at our trust.', px + 18, dedY + 32, {
                    width: contentW - 115,
                    lineBreak: false
                });

            const tagW = 66;
            const tagH = 22;
            const tagX = px + contentW - 18 - tagW;
            const tagY = dedY + (dedH - tagH) / 2;
            doc.roundedRect(tagX, tagY, tagW, tagH, 6)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.orange50, COLORS.orange200);
            doc.fillColor(COLORS.orange600)
                .font('Helvetica-Bold')
                .fontSize(8.25)
                .text('GAU SEVA', tagX, tagY + 7, { width: tagW, align: 'center' });

            // --- BOTTOM SECTION: DARK BANK DETAILS + UPI QR CARD & OFFICIAL FOOTER ---
            const bottomMargin = 30;
            const footerBlockH = 44;
            const qrPath = path.join(__dirname, '../assets/images/kotak-upi-qr.png');
            const hasQr = fs.existsSync(qrPath);
            const bankH = hasQr ? 104 : 82;
            const bankToFooterGap = 18;
            const totalBottomH = bankH + bankToFooterGap + footerBlockH;
            const bankY = Math.max(dedY + dedH + 20, pageH - bottomMargin - totalBottomH);

            doc.roundedRect(px, bankY, contentW, bankH, 12).fill(COLORS.zinc900);

            const bankInnerX = px + 21;
            const qrBoxSize = 76;
            const bankInfoW = hasQr ? contentW - 21 - 18 - qrBoxSize - 18 : contentW - 42;

            doc.fillColor(COLORS.orange400)
                .font('Helvetica-Bold')
                .fontSize(8.25)
                .text('BANK ACCOUNT DETAILS (DIRECT TRANSFER)', bankInnerX, bankY + 15, { lineBreak: false });

            doc.fillColor(COLORS.white)
                .font('Helvetica-Bold')
                .fontSize(9.25)
                .text('Kotak Mahindra Bank', bankInnerX, bankY + 14, { width: bankInfoW, align: 'right' });

            doc.moveTo(bankInnerX, bankY + 34)
                .lineTo(bankInnerX + bankInfoW, bankY + 34)
                .lineWidth(0.75)
                .strokeColor(COLORS.darkDivider)
                .stroke();

            const drawBankCol = (label, value, x) => {
                doc.fillColor(COLORS.zinc400)
                    .font('Helvetica')
                    .fontSize(8)
                    .text(label, x, bankY + 43, { lineBreak: false });
                doc.fillColor(COLORS.white)
                    .font('Helvetica-Bold')
                    .fontSize(9.25)
                    .text(value, x, bankY + 56, { lineBreak: false });
            };

            if (hasQr) {
                drawBankCol('Account Name', 'VAISHNAV GAU SEVA TRUST', bankInnerX);
                drawBankCol('Account No.', '8780949494', bankInnerX + 152);
                drawBankCol('CRN No.', '281522977', bankInnerX + 232);
                drawBankCol('IFSC Code', 'KKBK0000883', bankInnerX + 307);

                doc.fillColor(COLORS.zinc400);
                renderMixedText(
                    doc,
                    'UPI ID: 8780949494@kotak  |  Pay via GPay, PhonePe, Paytm, BHIM or any UPI app',
                    bankInnerX,
                    bankY + 79,
                    { fontSize: 8, bold: false }
                );

                // White QR Card on right side of dark bank block
                const qrBoxX = px + contentW - 18 - qrBoxSize;
                const qrBoxY = bankY + 9;
                doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 8).fill(COLORS.white);
                doc.image(qrPath, qrBoxX + 3, qrBoxY + 3, { width: qrBoxSize - 6, height: qrBoxSize - 6 });

                doc.fillColor(COLORS.orange400)
                    .font('Helvetica-Bold')
                    .fontSize(6.75)
                    .text('SCAN TO PAY (UPI)', qrBoxX - 4, qrBoxY + qrBoxSize + 5, { width: qrBoxSize + 8, align: 'center' });
            } else {
                drawBankCol('Account Name', 'VAISHNAV GAU SEVA TRUST', bankInnerX);
                drawBankCol('Account No.', '8780949494', bankInnerX + bankInfoW * (5 / 12));
                drawBankCol('CRN No.', '281522977', bankInnerX + bankInfoW * (8 / 12));
                drawBankCol('IFSC Code', 'KKBK0000883', bankInnerX + bankInfoW * (10 / 12));
            }

            // Official Footer
            const footerLineY = bankY + bankH + bankToFooterGap;
            doc.save()
                .moveTo(px, footerLineY)
                .lineTo(px + contentW, footerLineY)
                .dash(3, { space: 3 })
                .lineWidth(0.75)
                .strokeColor(COLORS.zinc300)
                .stroke()
                .restore();

            const footerTextY = footerLineY + 14;
            doc.fillColor(COLORS.zinc900)
                .font('Helvetica-Bold')
                .fontSize(10)
                .text('Thank you for your valuable contribution.', px, footerTextY, { lineBreak: false });
            doc.fillColor(COLORS.zinc500)
                .font('Helvetica')
                .fontSize(8.5)
                .text('This is a computer generated receipt and does not require a physical signature.', px, footerTextY + 14, { lineBreak: false });

            const badgeW = 148;
            const badgeH = 22;
            const badgeX = px + contentW - badgeW;
            const badgeY = footerTextY + 2;
            doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 5)
                .lineWidth(0.75)
                .fillAndStroke(COLORS.emerald50, COLORS.emerald200);
            doc.fillColor(COLORS.emerald800)
                .font('Helvetica-Bold')
                .fontSize(7.75)
                .text('VERIFIED DIGITAL RECEIPT', badgeX, badgeY + 7.5, { width: badgeW, align: 'center' });

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

module.exports = { generatePdfReceipt };
