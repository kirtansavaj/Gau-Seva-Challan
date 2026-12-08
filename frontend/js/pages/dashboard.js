import { challanApi } from '../api/challanApi.js';
import { viewReceipt, shareReceipt, downloadReceipt } from '../receiptAPI.js';

document.addEventListener('DOMContentLoaded', () => {
    initAdminProfile();
    initSidebarClose();
    loadDashboardData();
    initSearch();
});

function initAdminProfile() {
    const adminUsername = localStorage.getItem('adminUsername') || 'Admin';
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
    toast.textContent = message;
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
            updateDashboardStats(data.data.donations);
            renderDonationsTable(data.data.donations);
        } else if (data && !data.success) {
            showToast(data.message || 'Failed to load data', 'error');
            const tbody = document.getElementById('recentDonationsTable');
            if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center empty-cell">Error loading data.</td></tr>';
            const mobileList = document.getElementById('donationsMobileList');
            if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">Error loading data.</div>';
        }
    } catch (error) {
        showToast('Failed to load data', 'error');
        console.error(error);
    }
}

function updateDashboardStats(donations) {
    let todayTotal = 0;
    let monthTotal = 0;
    let allTimeTotal = 0;

    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();

    donations.forEach(d => {
        const date = new Date(d.receiptDate);
        allTimeTotal += d.amount;

        if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
            monthTotal += d.amount;
        }

        if (date.toDateString() === today.toDateString()) {
            todayTotal += d.amount;
        }
    });

    document.getElementById('todayTotal').textContent = `₹ ${todayTotal.toLocaleString('en-IN')}`;
    document.getElementById('monthTotal').textContent = `₹ ${monthTotal.toLocaleString('en-IN')}`;
    document.getElementById('allTimeTotal').textContent = `₹ ${allTimeTotal.toLocaleString('en-IN')}`;
    document.getElementById('receiptCount').textContent = donations.length;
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
            <button type="button" class="action-btn share-btn" onclick="window.shareReceipt('${id}')" aria-label="Share slip ${safeChallan}" title="Share Receipt">
                <span class="material-symbols-outlined">share</span>
            </button>
            <button type="button" class="action-btn delete-btn" onclick="window.deleteChallan('${id}')" aria-label="Delete slip ${safeChallan}" title="Delete Challan">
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
        if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center empty-cell">No donations found.</td></tr>';
        if (mobileList) mobileList.innerHTML = '<div class="mobile-empty-card">No donations found.</div>';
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
        }, 500);
    });
}

async function deleteChallan(id) {
    if (!confirm('Are you sure you want to delete this challan? This action cannot be undone.')) {
        return;
    }

    try {
        const data = await challanApi.deleteChallan(id);

        if (data.success) {
            showToast('Challan deleted successfully');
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
