import { challanApi } from '../api/challanApi.js';
import { getStoredUsername } from '../auth/auth.js';
import { viewReceipt, shareReceipt, downloadReceipt } from '../receiptAPI.js';

const MODE_COLORS = {
    'Cash': '#14332B',
    'UPI': '#B45309',
    'Bank Transfer': '#7B7266',
    'Cheque': '#C9BFB0'
};

document.addEventListener('DOMContentLoaded', () => {
    initAdminProfile();
    initSidebarClose();
    loadDashboardData();
    initSearch();
});

function initAdminProfile() {
    const adminUsername = getStoredUsername();
    const nameEl = document.getElementById('sidebarAdminName');
    const avatarEl = document.getElementById('headerAdminAvatar');
    if (nameEl) nameEl.textContent = adminUsername;
    if (avatarEl) avatarEl.textContent = adminUsername.charAt(0).toUpperCase();
}

function initSidebarClose() {
    const closeBtn = document.getElementById('closeSidebarBtn');
    const navbar = document.querySelector('.navbar');
    if (!closeBtn || !navbar) return;

    closeBtn.addEventListener('click', () => {
        navbar.classList.remove('active');
        const overlay = document.getElementById('sidebarOverlay');
        if (overlay) overlay.classList.remove('active');
        document.body.style.overflow = '';
    });
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const iconName = type === 'success' ? 'check_circle' : 'error';
    toast.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span><span>${escapeHtml(message)}</span>`;
    toast.className = `toast ${type}`;
    toast.classList.remove('hidden');

    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

async function loadDashboardData(searchQuery = '') {
    try {
        const data = await challanApi.getDashboardData(searchQuery);

        if (data && data.success) {
            const donations = data.data.donations || [];
            const totalReceipts = data.data.total ?? donations.length;
            updateDashboardStats(donations, totalReceipts);
            renderModeBreakdown(donations);
            renderDonationsTable(donations);
        } else if (data && !data.success) {
            showToast(data.message || 'Failed to load data', 'error');
            const tbody = document.getElementById('recentDonationsTable');
            if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center empty-cell">Error loading data</td></tr>';
            const mobileList = document.getElementById('donationsMobileList');
            if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">Error loading data</div>';
        }
    } catch (error) {
        showToast('Failed to load data', 'error');
        console.error(error);
    }
}

function updateDashboardStats(donations, totalReceipts) {
    let todayTotal = 0;
    let monthTotal = 0;
    let recentTotal = 0;
    let todayCount = 0;
    let monthCount = 0;

    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();

    donations.forEach(d => {
        const date = new Date(d.receiptDate);
        recentTotal += d.amount;

        if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
            monthTotal += d.amount;
            monthCount += 1;
        }

        if (date.toDateString() === today.toDateString()) {
            todayTotal += d.amount;
            todayCount += 1;
        }
    });

    document.getElementById('todayTotal').textContent = `₹ ${todayTotal.toLocaleString('en-IN')}`;
    document.getElementById('monthTotal').textContent = `₹ ${monthTotal.toLocaleString('en-IN')}`;
    document.getElementById('allTimeTotal').textContent = `₹ ${recentTotal.toLocaleString('en-IN')}`;
    document.getElementById('receiptCount').textContent = totalReceipts.toLocaleString('en-IN');

    const todayMeta = document.getElementById('todayMeta');
    const monthMeta = document.getElementById('monthMeta');
    if (todayMeta) todayMeta.textContent = `${todayCount} ${todayCount === 1 ? 'challan' : 'challans'} today`;
    if (monthMeta) monthMeta.textContent = `${monthCount} in recent batch`;
}

function renderModeBreakdown(donations) {
    const barEl = document.getElementById('modeBar');
    const legendEl = document.getElementById('modeLegend');
    const summaryEl = document.getElementById('modeShareSummary');
    if (!barEl || !legendEl) return;

    const totals = {};
    let grandTotal = 0;

    donations.forEach(d => {
        const mode = d.paymentMode || 'Cash';
        const amt = Number(d.amount || 0);
        totals[mode] = (totals[mode] || 0) + amt;
        grandTotal += amt;
    });

    barEl.innerHTML = '';
    legendEl.innerHTML = '';

    if (grandTotal === 0) {
        if (summaryEl) summaryEl.textContent = 'No donations in view';
        return;
    }

    if (summaryEl) {
        summaryEl.textContent = `₹ ${grandTotal.toLocaleString('en-IN')} across ${donations.length} ${donations.length === 1 ? 'challan' : 'challans'}`;
    }

    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    entries.forEach(([mode, amt]) => {
        const pct = Math.max(4, Math.round((amt / grandTotal) * 100));
        const color = MODE_COLORS[mode] || '#7B7266';

        const seg = document.createElement('div');
        seg.className = 'mode-bar-segment';
        seg.style.width = `${pct}%`;
        seg.style.backgroundColor = color;
        seg.title = `${mode}: ₹ ${amt.toLocaleString('en-IN')} (${Math.round((amt / grandTotal) * 100)}%)`;
        barEl.appendChild(seg);

        const item = document.createElement('div');
        item.className = 'mode-legend-item';
        item.innerHTML = `
            <span class="mode-dot" style="background-color: ${color};"></span>
            <span>${escapeHtml(mode)}</span>
            <span class="mode-legend-amount">₹ ${amt.toLocaleString('en-IN')}</span>
        `;
        legendEl.appendChild(item);
    });
}

function renderActionButtons(d) {
    const safeChallan = escapeHtml(d.challanNo);
    const id = escapeHtml(d._id);
    return `
        <div class="action-group">
            <button type="button" class="action-btn" onclick="window.viewReceipt('${id}')" aria-label="View slip ${safeChallan}" title="View PDF">
                <span class="material-symbols-outlined">visibility</span>
            </button>
            <button type="button" class="action-btn" onclick="window.downloadReceipt('${id}')" aria-label="Download slip ${safeChallan}" title="Download PDF">
                <span class="material-symbols-outlined">download</span>
            </button>
            <button type="button" class="action-btn share-btn" onclick="window.shareReceipt('${id}')" aria-label="Share slip ${safeChallan}" title="Share receipt">
                <span class="material-symbols-outlined">share</span>
            </button>
            <button type="button" class="action-btn delete-btn" onclick="window.deleteChallan('${id}')" aria-label="Delete slip ${safeChallan}" title="Delete challan">
                <span class="material-symbols-outlined">delete</span>
            </button>
        </div>
    `;
}

function renderDonationsTable(donations) {
    const tbody = document.getElementById('recentDonationsTable');
    const mobileList = document.getElementById('donationsMobileList');
    if (tbody) tbody.innerHTML = '';
    if (mobileList) mobileList.innerHTML = '';

    if (donations.length === 0) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center empty-cell">No donations found</td></tr>';
        if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">No donations found</div>';
        return;
    }

    donations.slice(0, 10).forEach(d => {
        const challanNo = escapeHtml(d.challanNo);
        const donorName = escapeHtml(d.donorName);
        const dateStr = new Date(d.receiptDate).toLocaleDateString('en-IN');
        const amountStr = `₹ ${Number(d.amount || 0).toLocaleString('en-IN')}`;
        const actionsHtml = renderActionButtons(d);

        if (tbody) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="cell-mono">${challanNo}</td>
                <td class="cell-date">${dateStr}</td>
                <td class="cell-donor">${donorName}</td>
                <td class="cell-amount">${amountStr}</td>
                <td class="action-cell">${actionsHtml}</td>
            `;
            tbody.appendChild(tr);
        }

        if (mobileList) {
            const card = document.createElement('article');
            card.className = 'donation-mobile-card';
            card.innerHTML = `
                <div class="mobile-card-top">
                    <div>
                        <p class="mobile-challan-no">${challanNo}</p>
                        <h3 class="mobile-donor-name">${donorName}</h3>
                    </div>
                    <span class="mobile-amount">${amountStr}</span>
                </div>
                <div class="mobile-card-bottom">
                    <span class="mobile-date">${dateStr}</span>
                    ${actionsHtml}
                </div>
            `;
            mobileList.appendChild(card);
        }
    });
}

function initSearch() {
    const searchInput = document.getElementById('searchInput');
    let timeout = null;

    if (!searchInput) return;

    searchInput.addEventListener('input', (e) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
            loadDashboardData(e.target.value);
        }, 400);
    });
}

async function deleteChallan(id) {
    if (!confirm('Delete this challan? This action cannot be undone.')) {
        return;
    }

    try {
        const data = await challanApi.deleteChallan(id);

        if (data.success) {
            showToast('Challan deleted');
            loadDashboardData();
        } else {
            showToast(data.message || 'Failed to delete', 'error');
        }
    } catch (error) {
        showToast('Error deleting challan', 'error');
    }
}
window.deleteChallan = deleteChallan;
window.viewReceipt = viewReceipt;
window.shareReceipt = shareReceipt;
window.downloadReceipt = downloadReceipt;
