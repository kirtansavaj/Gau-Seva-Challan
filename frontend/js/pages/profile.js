import { authApi } from '../api/challanApi.js';
import { getStoredUsername, updateStoredUsername } from '../auth/auth.js';

document.addEventListener('DOMContentLoaded', () => {
    initSidebarClose();
    initProfile();
});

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

function initProfile() {
    const adminUsername = getStoredUsername();

    document.getElementById('displayUsername').textContent = adminUsername;
    document.getElementById('username').value = adminUsername;

    const sidebars = document.querySelectorAll('#sidebarAdminName');
    sidebars.forEach(el => { el.textContent = adminUsername; });

    const avatars = document.querySelectorAll('.profile-avatar, .large-avatar');
    avatars.forEach(el => { el.textContent = adminUsername.charAt(0).toUpperCase(); });

    const form = document.getElementById('profileForm');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const btnSave = document.getElementById('btnSave');
        const originalHtml = btnSave.innerHTML;
        btnSave.disabled = true;
        btnSave.innerHTML = '<span>Saving</span>';

        const username = document.getElementById('username').value.trim();

        try {
            const result = await authApi.updateProfile(username);

            if (result.success) {
                showToast('Profile updated');

                updateStoredUsername(result.admin.username);
                document.getElementById('displayUsername').textContent = result.admin.username;

                sidebars.forEach(el => { el.textContent = result.admin.username; });
                avatars.forEach(el => { el.textContent = result.admin.username.charAt(0).toUpperCase(); });
            } else {
                showToast(result.message || 'Failed to update profile', 'error');
            }
        } catch (error) {
            showToast('Failed to connect to server', 'error');
        } finally {
            btnSave.disabled = false;
            btnSave.innerHTML = originalHtml;
        }
    });
}
