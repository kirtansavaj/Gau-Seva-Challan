import { authApi } from '../api/challanApi.js';
import { API_URL } from '../config.js';
import { getStoredToken, setAuthSession } from '../auth/auth.js';

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const iconName = type === 'success' ? 'check_circle' : 'error';
    toast.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${iconName}</span><span>${message}</span>`;
    toast.className = `toast ${type}`;
    toast.classList.remove('hidden');

    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

document.addEventListener('DOMContentLoaded', () => {
    if (getStoredToken()) {
        window.location.href = '/dashboard';
        return;
    }

    // Wake up Render backend in the background while user enters credentials
    const healthUrl = API_URL.replace(/\/api\/?$/, '/');
    fetch(healthUrl, { method: 'GET' }).catch(() => {});

    const loginForm = document.getElementById('loginForm');
    const errorMessage = document.getElementById('loginError');
    const errorText = document.getElementById('loginErrorText');
    const loginBtn = document.querySelector('.login-btn');
    const togglePasswordBtn = document.getElementById('togglePasswordBtn');
    const togglePasswordIcon = document.getElementById('togglePasswordIcon');
    const passwordInput = document.getElementById('password');
    const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
    const resetHelpNote = document.getElementById('resetHelpNote');
    const rememberMe = document.getElementById('rememberMe');

    if (togglePasswordBtn && togglePasswordIcon && passwordInput) {
        togglePasswordBtn.addEventListener('click', () => {
            if (passwordInput.type === 'password') {
                passwordInput.type = 'text';
                togglePasswordIcon.textContent = 'visibility_off';
                togglePasswordBtn.setAttribute('aria-label', 'Hide password');
            } else {
                passwordInput.type = 'password';
                togglePasswordIcon.textContent = 'visibility';
                togglePasswordBtn.setAttribute('aria-label', 'Show password');
            }
        });
    }

    if (forgotPasswordBtn && resetHelpNote) {
        forgotPasswordBtn.addEventListener('click', () => {
            resetHelpNote.classList.toggle('hidden');
        });
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const username = document.getElementById('username').value.trim();
        const password = passwordInput.value;

        if (!username || !password) return;

        const originalBtnText = loginBtn.innerHTML;
        loginBtn.innerHTML = '<span>Signing in</span>';
        loginBtn.disabled = true;
        if (errorMessage) {
            errorMessage.classList.add('hidden');
        }

        try {
            const data = await authApi.login(username, password);

            if (data.success) {
                const keepSignedIn = rememberMe ? rememberMe.checked : true;
                setAuthSession(data.token, data.admin.username, keepSignedIn);
                window.location.href = '/dashboard';
            } else {
                throw new Error('Invalid credentials');
            }
        } catch (error) {
            if (errorMessage && errorText) {
                errorText.textContent = error.message || 'Invalid credentials';
                errorMessage.classList.remove('hidden');
            }
            showToast(error.message || 'Invalid credentials', 'error');
        } finally {
            loginBtn.innerHTML = originalBtnText;
            loginBtn.disabled = false;
        }
    });
});
