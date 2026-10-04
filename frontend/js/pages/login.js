import { authApi } from '../api/challanApi.js';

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
        window.location.href = 'index.html';
        return;
    }

    const loginForm = document.getElementById('loginForm');
    const errorMessage = document.getElementById('loginError');
    const loginBtn = document.querySelector('.login-btn');

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        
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
                // Store token and redirect
                localStorage.setItem('token', data.token);
                localStorage.setItem('adminUsername', data.admin.username);
                showToast('User login successful', 'success');
                setTimeout(() => {
                    window.location.href = 'index.html';
                }, 1000); // Give time for toast to be seen before redirecting
            } else {
                throw new Error('Wrong credentials');
            }
        } catch (error) {
            showToast(error.message, 'error');
        } finally {
            loginBtn.innerHTML = originalBtnText;
            loginBtn.disabled = false;
        }
    });
});
