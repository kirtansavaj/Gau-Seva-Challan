import { defineConfig } from 'vite';
import { resolve } from 'path';
import { copyFileSync, existsSync } from 'fs';

const CLEAN_ROUTES = {
  '/dashboard': '/index.html',
  '/login': '/login.html',
  '/new-challan': '/new-challan.html',
  '/history': '/history.html',
  '/profile': '/profile.html'
};

const LEGACY_REDIRECTS = {
  '/index.html': '/dashboard',
  '/login.html': '/login',
  '/new-challan.html': '/new-challan',
  '/history.html': '/history',
  '/profile.html': '/profile'
};

function cleanUrlsMiddleware(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const urlPath = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
  const query = qIdx === -1 ? '' : rawUrl.slice(qIdx);

  if (LEGACY_REDIRECTS[urlPath]) {
    res.statusCode = 302;
    res.setHeader('Location', LEGACY_REDIRECTS[urlPath] + query);
    res.end();
    return;
  }

  const normalized = urlPath.length > 1 ? urlPath.replace(/\/+$/, '') : urlPath;
  if (urlPath === '/') {
    res.statusCode = 302;
    res.setHeader('Location', '/dashboard' + query);
    res.end();
    return;
  }

  if (CLEAN_ROUTES[normalized]) {
    req.url = CLEAN_ROUTES[normalized] + query;
  }

  next();
}

function cleanUrlsPlugin() {
  return {
    name: 'clean-urls-routing',
    configureServer(server) {
      server.middlewares.use(cleanUrlsMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(cleanUrlsMiddleware);
    },
    closeBundle() {
      const distIndex = resolve(import.meta.dirname, 'dist', 'index.html');
      const distDashboard = resolve(import.meta.dirname, 'dist', 'dashboard.html');
      if (existsSync(distIndex)) {
        copyFileSync(distIndex, distDashboard);
      }
    }
  };
}

export default defineConfig({
  plugins: [cleanUrlsPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        login: resolve(import.meta.dirname, 'login.html'),
        history: resolve(import.meta.dirname, 'history.html'),
        newChallan: resolve(import.meta.dirname, 'new-challan.html'),
        profile: resolve(import.meta.dirname, 'profile.html')
      }
    }
  }
});
