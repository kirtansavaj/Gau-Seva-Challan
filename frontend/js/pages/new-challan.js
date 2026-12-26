import { challanApi } from '../api/challanApi.js';
import { getStoredUsername } from '../auth/auth.js';
import { viewReceipt, shareReceipt, downloadReceipt } from '../receiptAPI.js';

let currentChallanId = null;

document.addEventListener('DOMContentLoaded', () => {
    initAdminProfile();
    initSidebarClose();
    initForm();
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

function initForm() {
    const form = document.getElementById('donationForm');
    const resetBtn = document.getElementById('btnReset');
    const donorNamesContainer = document.getElementById('donorNamesContainer');
    const addDonorBtn = document.getElementById('addDonorBtn');

    if (addDonorBtn && donorNamesContainer) {
        addDonorBtn.addEventListener('click', () => {
            const group = document.createElement('div');
            group.className = 'donor-name-input-group';

            group.innerHTML = `
                <input type="text" class="donorNameInput" required minlength="3" placeholder="Additional donor name">
                <button type="button" class="remove-donor-btn" aria-label="Remove donor name" title="Remove donor name">
                    <span class="material-symbols-outlined">remove_circle</span>
                </button>
            `;
            donorNamesContainer.appendChild(group);

            group.querySelector('.remove-donor-btn').addEventListener('click', () => {
                group.remove();
            });
        });
    }

    resetBtn.addEventListener('click', () => {
        form.reset();
        if (donorNamesContainer) {
            const extraNames = donorNamesContainer.querySelectorAll('.donor-name-input-group:not(:first-of-type)');
            extraNames.forEach(el => el.remove());
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const btnSave = document.getElementById('btnSave');
        const originalBtnHtml = btnSave.innerHTML;
        btnSave.disabled = true;
        btnSave.innerHTML = '<span>Saving</span>';

        const formData = new FormData(form);
        const data = Object.fromEntries(formData.entries());
        data.amount = Number(data.amount);

        const donorNameInputs = document.querySelectorAll('.donorNameInput');
        const names = Array.from(donorNameInputs).map(input => input.value.trim()).filter(val => val !== '');
        data.donorName = names.join(' & ');

        try {
            const result = await challanApi.createChallan(data);

            if (result.success) {
                showToast('Challan generated');
                form.reset();
                if (donorNamesContainer) {
                    const extraNames = donorNamesContainer.querySelectorAll('.donor-name-input-group:not(:first-of-type)');
                    extraNames.forEach(el => el.remove());
                }
                showReceiptModal(result.data);
            } else {
                showToast(result.message || 'Validation failed', 'error');
            }
        } catch (error) {
            showToast('Failed to connect to server', 'error');
        } finally {
            btnSave.disabled = false;
            btnSave.innerHTML = originalBtnHtml;
        }
    });
}

function showReceiptModal(donation) {
    currentChallanId = donation._id;
    const modal = document.getElementById('receiptModal');
    const preview = document.getElementById('receiptPreviewData');

    const remarksHtml = donation.remarks && String(donation.remarks).trim()
        ? `<p><strong>Remarks</strong> <span>${escapeHtml(String(donation.remarks).trim())}</span></p>`
        : '';

    preview.innerHTML = `
        <p><strong>Receipt no</strong> <span class="mono-val">${escapeHtml(donation.challanNo)}</span></p>
        <p><strong>Donor name</strong> <span>${escapeHtml(donation.donorName)}</span></p>
        <p><strong>Amount</strong> <span class="mono-val amount-val">₹ ${Number(donation.amount || 0).toLocaleString('en-IN')}</span></p>
        <p><strong>Date</strong> <span class="mono-val">${new Date(donation.receiptDate).toLocaleDateString('en-IN')}</span></p>
        <p><strong>Donation purpose</strong> <span>${escapeHtml(donation.donationFor || 'General Gau Seva')}</span></p>
        <p><strong>Payment mode</strong> <span>${escapeHtml(donation.paymentMode)}</span></p>
        <p><strong>Collected by</strong> <span>${escapeHtml(donation.collectedBy || 'Admin')}</span></p>
        ${remarksHtml}
    `;

    modal.classList.remove('hidden');
}

document.querySelector('.close-modal').addEventListener('click', () => {
    document.getElementById('receiptModal').classList.add('hidden');
});

document.querySelector('.close-modal-btn').addEventListener('click', () => {
    document.getElementById('receiptModal').classList.add('hidden');
});

document.getElementById('btnViewPdf').addEventListener('click', () => {
    if (currentChallanId) viewReceipt(currentChallanId);
});

document.getElementById('btnDownloadPdf').addEventListener('click', () => {
    if (currentChallanId) downloadReceipt(currentChallanId);
});

document.getElementById('btnSharePdf').addEventListener('click', () => {
    if (currentChallanId) shareReceipt(currentChallanId);
});
