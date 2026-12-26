import { authApi } from '../api/challanApi.js';
import { API_URL } from '../config.js';

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.innerHTML = type === 'success'
        ? `<i class='bx bx-check-circle'></i> ${message}`
        : `<i class='bx bx-error-circle'></i> ${message}`;
    toast.className = `toast ${type}`;
    toast.classList.remove('hidden');

    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

document.addEventListener('DOMContentLoaded', () => {
    // If already logged in, redirect to dashboard
    if (localStorage.getItem('token')) {
        window.location.href = '/dashboard';
        return;
    }

    // Wake up Render backend in the background while user types credentials
    const healthUrl = API_URL.replace(/\/api\/?$/, '/');
    fetch(healthUrl, { method: 'GET' }).catch(() => {});

    const loginForm = document.getElementById('loginForm');
    const errorMessage = document.getElementById('loginError');
    const errorText = document.getElementById('loginErrorText');
    const loginBtn = document.querySelector('.login-btn');
    const togglePasswordBtn = document.getElementById('togglePasswordBtn');
    const togglePasswordIcon = document.getElementById('togglePasswordIcon');
    const passwordInput = document.getElementById('password');
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');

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

    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', (e) => {
            e.preventDefault();
            showToast('Please contact the Trust Administrator to reset your password.', 'success');
        });
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const username = document.getElementById('username').value.trim();
        const password = passwordInput.value;

        if (!username || !password) return;

        // Visual feedback
        const originalBtnText = loginBtn.innerHTML;
        loginBtn.innerHTML = '<i class="bx bx-loader-alt bx-spin"></i> Signing in...';
        loginBtn.disabled = true;
        if (errorMessage) {
            errorMessage.classList.add('hidden');
        }

        try {
            const data = await authApi.login(username, password);

            if (data.success) {
                localStorage.setItem('token', data.token);
                localStorage.setItem('adminUsername', data.admin.username);
                showToast('User login successful', 'success');
                window.location.href = '/dashboard';
            } else {
                throw new Error('Wrong credentials');
            }
        } catch (error) {
            if (errorMessage && errorText) {
                errorText.textContent = error.message || 'Invalid credentials';
                errorMessage.classList.remove('hidden');
            }
            showToast(error.message, 'error');
        } finally {
            loginBtn.innerHTML = originalBtnText;
            loginBtn.disabled = false;
        }
    });
});
