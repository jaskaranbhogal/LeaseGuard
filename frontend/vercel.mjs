const remotePreview = process.env.VITE_LEASEGUARD_REMOTE_PREVIEW === 'true';
let apiOrigin = 'https://leaseguard-api-dyrb.onrender.com';
let firebaseOrigin = 'https://leaseguard-9141a.firebaseapp.com';

if (remotePreview) {
  if (process.env.VERCEL_ENV !== 'preview' ||
      process.env.VERCEL_GIT_COMMIT_REF !== 'feature/inspection-reports-history') {
    throw new Error('The LeaseGuard tunnel is limited to the inspection reports preview.');
  }
  const apiUrl = process.env.VITE_API_BASE_URL || '';
  const authDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN || '';
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || '';
  if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/api$/.test(apiUrl)) {
    throw new Error('Set VITE_API_BASE_URL to the current HTTPS Cloudflare Quick Tunnel /api URL.');
  }
  if (!/^[a-z][a-z0-9-]+$/.test(projectId) || projectId === 'leaseguard-9141a' ||
      authDomain !== `${projectId}.firebaseapp.com` ||
      !process.env.VITE_FIREBASE_API_KEY || !process.env.VITE_FIREBASE_APP_ID) {
    throw new Error('Set the public client configuration for the dedicated test Firebase project.');
  }
  apiOrigin = new URL(apiUrl).origin;
  firebaseOrigin = `https://${authDomain}`;
}

export const config = {
  "buildCommand": "npm run build:web",
  "outputDirectory": "dist",
  "rewrites": [
    {
      "source": "/((?!assets/|icons/|manifest\\.webmanifest$|sw\\.js$|offline\\.html$|offline\\.css$).*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "X-Content-Type-Options",
          "value": "nosniff"
        },
        {
          "key": "Referrer-Policy",
          "value": "strict-origin-when-cross-origin"
        },
        {
          "key": "X-Frame-Options",
          "value": "DENY"
        },
        {
          "key": "Cross-Origin-Opener-Policy",
          "value": "same-origin-allow-popups"
        },
        {
          "key": "Permissions-Policy",
          "value": "camera=(self), microphone=(), geolocation=()"
        },
        {
          "key": "Content-Security-Policy",
          "value": `default-src 'self'; script-src 'self' https://maps.googleapis.com https://maps.gstatic.com https://apis.google.com https://www.gstatic.com; font-src 'self' https://fonts.gstatic.com; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; img-src 'self' https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com blob: data:; worker-src 'self' blob:; connect-src 'self' https://*.googleapis.com https://*.gstatic.com blob: ${apiOrigin} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com ${firebaseOrigin} https://www.googleapis.com; frame-src ${firebaseOrigin} https://accounts.google.com https://apis.google.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
        }
      ]
    },
    {
      "source": "/assets/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    },
    {
      "source": "/sw.js",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "no-store"
        },
        {
          "key": "Service-Worker-Allowed",
          "value": "/"
        }
      ]
    },
    {
      "source": "/manifest.webmanifest",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=0, must-revalidate"
        },
        {
          "key": "Content-Type",
          "value": "application/manifest+json"
        }
      ]
    },
    {
      "source": "/invite/accept",
      "headers": [
        {
          "key": "Referrer-Policy",
          "value": "no-referrer"
        },
        {
          "key": "Cache-Control",
          "value": "no-store"
        }
      ]
    }
  ],
  "installCommand": "npm ci"
}
