# Vaishnav Gau Seva Trust — Digital Donation Challan System

A full-stack donation management and digital receipt system built for **Vaishnav Gau Seva Trust (Surat)** to record contributions, manage donor history, and generate A4 PDF donation slips with bilingual English/Gujarati support and UPI QR integration.

## Features

- **Admin Authentication:** JWT-based login, profile management, and automatic 1-hour inactivity logout.
- **Dashboard Overview:** Today's collection, monthly collection, total donations, receipt count, and searchable recent donations.
- **Create New Challan:** Support for multiple donor names, 10-digit mobile validation, address, donation purpose (`Gau Grass`, `Ganga Swarupa Baheno Kit Sahay`, `Gaushala Shelter`, `Medical Care`, `General Gau Seva`, `Other`), payment modes (`Cash`, `UPI`, `Bank Transfer`, `Cheque`), collector tracking, and optional remarks.
- **Challan History:** Paginated donation table with mobile card view, live search (by challan number, donor name, or mobile), payment mode filter chips, and receipt actions.
- **A4 PDF Donation Slip:** Generated server-side with `PDFKit`, featuring sequential challan numbering (`GS-YYYY-XXXXXX`), trust emblem & watermark, mixed English + Gujarati font rendering (`NotoSans` + `NotoSansGujarati`), amount in words, remarks, Kotak Mahindra Bank details, and scannable UPI QR code.
- **Clean URLs:** Extensionless routes (`/login`, `/dashboard`, `/new-challan`, `/history`, `/profile`) configured via Vite middleware.

## Tech Stack

- **Backend:** Node.js, Express 5, MongoDB & Mongoose, PDFKit, Joi, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, Helmet, Express Rate Limit, Winston
- **Frontend:** Vite 8, HTML5, CSS3, Vanilla ES Modules

## Project Structure

```text
.
├── backend/
│   ├── src/
│   │   ├── assets/
│   │   │   ├── fonts/          # NotoSans & NotoSansGujarati fonts
│   │   │   └── images/         # Trust emblem & Kotak UPI QR
│   │   ├── config/             # MongoDB connection & Winston logger
│   │   ├── controllers/        # Auth & Challan request handlers
│   │   ├── middleware/         # JWT protect middleware
│   │   ├── models/             # Admin, Counter, Donation schemas
│   │   ├── routes/             # /api/auth & /api/challan routes
│   │   ├── services/           # Donation persistence & PDF receipt generator
│   │   ├── utils/              # Indian number-to-words converter
│   │   ├── validators/         # Joi validation schemas
│   │   ├── app.js              # Express app setup
│   │   ├── seedAdmin.js        # Default admin seed script
│   │   └── server.js           # Server entrypoint
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── css/                    # Page-specific stylesheets
│   ├── images/                 # Trust emblem & Gau Mata illustration
│   ├── js/
│   │   ├── api/                # API client & endpoints
│   │   ├── auth/               # Session guard & logout
│   │   ├── pages/              # Page controllers
│   │   ├── utils/              # Navigation drawer toggle
│   │   ├── config.js
│   │   └── receiptAPI.js       # View, download, and share PDF slips
│   ├── index.html              # Dashboard (/dashboard)
│   ├── login.html              # Admin Login (/login)
│   ├── new-challan.html        # Challan Entry (/new-challan)
│   ├── history.html            # Challan History (/history)
│   ├── profile.html            # Admin Profile (/profile)
│   ├── vite.config.js          # Clean URL routing & multi-page build
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Setup & Installation

### 1. Backend Setup

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` and fill in your MongoDB URI and JWT secret:

```bash
cp .env.example .env
```

*(Optional)* Seed the initial admin account using `src/seedAdmin.js`:

```bash
node src/seedAdmin.js
```

Start the backend server:

```bash
npm run dev
```

The API runs on `http://localhost:3000`.

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The frontend runs on `http://localhost:5173`.

To build for production:

```bash
npm run build
```

## Frontend Routes

| Route | Page |
| --- | --- |
| `/login` | Admin Sign-In |
| `/dashboard` | Overview & Recent Donations |
| `/new-challan` | Create New Donation Challan |
| `/history` | Donation History, Filters & Pagination |
| `/profile` | Admin Profile Settings |

## API Endpoints

### Auth (`/api/auth`)
- `POST /api/auth/login` — Authenticate admin and return JWT token
- `PUT /api/auth/profile` — Update authenticated admin username/password (`Bearer` token required)

### Challans (`/api/challan`)
- `POST /api/challan` — Create a new donation challan (`Bearer` token required)
- `GET /api/challan` — List paginated donations (`Bearer` token required)
- `GET /api/challan/search?q=` — Search by challan number, donor name, or mobile (`Bearer` token required)
- `GET /api/challan/:id` — Get a single donation record by ID
- `GET /api/challan/:id/receipt` — Generate and stream the A4 PDF receipt (`Bearer` token required)
- `DELETE /api/challan/:id` — Delete a challan record (`Bearer` token required)
