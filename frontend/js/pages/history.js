import { challanApi } from '../api/challanApi.js';
import { getStoredUsername } from '../auth/auth.js';
import { viewReceipt, shareReceipt, downloadReceipt } from '../receiptAPI.js';

let currentPage = 1;
const limit = 15;
let currentSearchQuery = '';
let currentModeFilter = 'All';
let currentDonations = [];

document.addEventListener('DOMContentLoaded', () => {
    initAdminProfile();
    initSidebarClose();
    initModeFilters();
    loadHistoryData();
    initSearch();
    initPagination();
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

function initModeFilters() {
    const chips = document.querySelectorAll('.mode-chip');
    chips.forEach((chip) => {
        chip.addEventListener('click', () => {
            currentModeFilter = chip.getAttribute('data-mode-filter') || 'All';
            chips.forEach((btn) => {
                btn.classList.toggle('active', btn === chip);
            });
            renderFilteredHistory();
        });
    });
}

async function loadHistoryData() {
    try {
        const data = await challanApi.getHistoryData(currentPage, limit, currentSearchQuery);

        if (data && data.success) {
            currentDonations = data.data.donations || [];
            renderFilteredHistory();
            updatePaginationControls(data.data.currentPage, data.data.totalPages);
        } else if (data && !data.success) {
            showToast(data.message || 'Failed to load history', 'error');
            const tbody = document.getElementById('historyTableBody');
            if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center empty-cell">Error loading data</td></tr>';
            const mobileList = document.getElementById('historyMobileList');
            if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">Error loading data</div>';
        }
    } catch (error) {
        showToast('Failed to load history', 'error');
        console.error(error);
    }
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

function renderFilteredHistory() {
    const filtered = currentModeFilter === 'All'
        ? currentDonations
        : currentDonations.filter(d => d.paymentMode === currentModeFilter);

    const countEl = document.getElementById('historyCount');
    if (countEl) {
        countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'challan' : 'challans'}`;
    }

    renderHistoryTable(filtered);
}

function renderHistoryTable(donations) {
    const tbody = document.getElementById('historyTableBody');
    const mobileList = document.getElementById('historyMobileList');
    if (tbody) tbody.innerHTML = '';
    if (mobileList) mobileList.innerHTML = '';

    if (donations.length === 0) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center empty-cell">No donations found</td></tr>';
        if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">No donations found</div>';
        return;
    }

    donations.forEach(d => {
        const challanNo = escapeHtml(d.challanNo);
        const donorName = escapeHtml(d.donorName);
        const mobile = escapeHtml(d.mobile);
        const mode = escapeHtml(d.paymentMode);
        const dateStr = new Date(d.receiptDate).toLocaleDateString('en-IN');
        const amountStr = `₹ ${Number(d.amount || 0).toLocaleString('en-IN')}`;
        const badgeClass = d.paymentMode === 'UPI' ? 'mode-badge mode-upi' : 'mode-badge';
        const actionsHtml = renderActionButtons(d);

        if (tbody) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="cell-mono">${challanNo}</td>
                <td class="cell-muted-mono">${dateStr}</td>
                <td class="cell-donor">${donorName}</td>
                <td class="cell-muted-mono">${mobile}</td>
                <td class="cell-amount">${amountStr}</td>
                <td><span class="${badgeClass}">${mode}</span></td>
                <td class="action-cell">${actionsHtml}</td>
            `;
            tbody.appendChild(tr);
        }

        if (mobileList) {
            const card = document.createElement('article');
            card.className = 'history-mobile-card';
            card.innerHTML = `
                <div class="mobile-card-top">
                    <div>
                        <p class="mobile-challan-no">${challanNo}</p>
                        <h3 class="mobile-donor-name">${donorName}</h3>
                        <p class="mobile-mobile">${mobile}</p>
                    </div>
                    <div class="mobile-right">
                        <span class="mobile-amount">${amountStr}</span>
                        <span class="${badgeClass}">${mode}</span>
                    </div>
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

function updatePaginationControls(current, total) {
    currentPage = current;
    document.getElementById('pageInfo').textContent = `Page ${current} of ${total || 1}`;
    document.getElementById('prevPage').disabled = current <= 1;
    document.getElementById('nextPage').disabled = current >= total;
}

function initPagination() {
    document.getElementById('prevPage').addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage--;
            loadHistoryData();
        }
    });

    document.getElementById('nextPage').addEventListener('click', () => {
        currentPage++;
        loadHistoryData();
    });
}

function initSearch() {
    const searchInput = document.getElementById('searchInput');
    let timeout = null;

    if (!searchInput) return;

    searchInput.addEventListener('input', (e) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
            currentSearchQuery = e.target.value.trim();
            currentPage = 1;
            loadHistoryData();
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
            loadHistoryData();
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
