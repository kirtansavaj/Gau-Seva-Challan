// auth.js - Enforces authentication on protected pages and supports session persistence

export function getStoredToken() {
    return localStorage.getItem('token') || sessionStorage.getItem('token');
}

export function getStoredUsername() {
    return localStorage.getItem('adminUsername') || sessionStorage.getItem('adminUsername') || 'Admin';
}

export function setAuthSession(token, username, remember = true) {
    localStorage.removeItem('token');
    localStorage.removeItem('adminUsername');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('adminUsername');

    const storage = remember ? localStorage : sessionStorage;
    storage.setItem('token', token);
    storage.setItem('adminUsername', username);
}

export function updateStoredUsername(username) {
    if (localStorage.getItem('token')) {
        localStorage.setItem('adminUsername', username);
    } else if (sessionStorage.getItem('token')) {
        sessionStorage.setItem('adminUsername', username);
    } else {
        localStorage.setItem('adminUsername', username);
    }
}

export function clearAuthSession() {
    localStorage.removeItem('token');
    localStorage.removeItem('adminUsername');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('adminUsername');
}

export function getAuthHeaders() {
    return {
        'Authorization': `Bearer ${getStoredToken()}`
    };
}

export function performLogout() {
    clearAuthSession();
    window.location.href = '/login';
}

document.addEventListener('DOMContentLoaded', () => {
    const token = getStoredToken();
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    const isLoginPage = path === '/login' || path.endsWith('/login.html');

    // Redirect to login if no token and not on login page
    if (!token && !isLoginPage) {
        window.location.href = '/login';
        return;
    }

    // Redirect to dashboard if they have a token and are on login page
    if (token && isLoginPage) {
        window.location.href = '/dashboard';
        return;
    }

    // Auto-logout due to inactivity (1 hour)
    const INACTIVITY_LIMIT = 60 * 60 * 1000; // 1 hour in ms
    let inactivityTimer;

    const resetInactivityTimer = () => {
        clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(performLogout, INACTIVITY_LIMIT);
    };

    // Only set up inactivity timer if logged in and not on login page
    if (!isLoginPage && token) {
        resetInactivityTimer();
        const activityEvents = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'scroll'];
        activityEvents.forEach(event => {
            window.addEventListener(event, resetInactivityTimer, { passive: true });
        });
    }

    // Set up logout button if it exists
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            performLogout();
        });
    }
});
