# 🚀 Mavix — Connect. Share. Explore.

> **In one minute:** A full-stack social networking application for creating posts, discovering people, following accounts, sharing media and exploring membership features.
>
> **Who this is for:** Developers interested in full-stack product engineering, authentication, media uploads, payments and social application workflows.
>
> **Quick start:** Configure the backend and frontend environment files, install each package's dependencies, then start the backend and Next.js frontend in separate terminals.
>
> **Explore:** Use the sections below to understand the project before opening the code or following the setup steps.


**Mavix** is a modern social networking platform designed to connect people through technology, creativity, ideas, and communities. Users can create posts, share media, discover people, follow interests, interact with content, and access premium membership features.

> More than just tweets. A platform to connect, share, and grow.

---

## 🌟 Features

### 👤 User Accounts & Profiles
- Secure registration and login.
- Email/password authentication.
- Google authentication with Firebase.
- Custom usernames and profile management.
- Profile photo and bio editing.
- Phone number and interest-based onboarding.
- Personalized user profiles.

### 📰 Social Networking
- Create, edit, and delete posts.
- Share image and audio posts.
- Like and unlike posts.
- Comment and interact with posts.
- Repost content.
- Follow and unfollow users.
- View followers and following lists.
- Discover users and search for content.
- Personalized feeds.
- Real-time notifications.

### 💎 Membership & Subscriptions

Mavix supports three membership tiers:

| Plan | Price | Membership |
|---|---:|---|
| Bronze | ₹100 | Entry-level membership |
| Silver | ₹300 | Enhanced membership |
| Gold | ₹1,000 | Premium membership |

*Prices and benefits are subject to the current subscription configuration.*

- Razorpay payment integration.
- Secure payment verification.
- Subscription management.
- Membership badges.
- Premium feature access.
- Transaction records and invoice generation.

### 🛡️ Account Security
- Firebase authentication.
- Protected backend APIs.
- Role-based admin access.
- Password reset and OTP functionality.
- Input validation and authorization.
- Secure media upload handling.

### 🖼️ Media Management
- Cloudinary image uploads.
- Profile picture management.
- Image and audio post support.
- Media validation and file-size restrictions.

### ⚙️ Admin Dashboard
- User management.
- Subscription management.
- Membership and verification management.
- Platform content management.
- Website content and branding management.
- Platform monitoring and administration.

---

## 🛠️ Technology Stack

### Frontend
- Next.js 14
- React
- TypeScript
- Tailwind CSS
- Firebase Authentication
- Axios

### Backend
- Node.js
- Express.js
- MongoDB
- Mongoose
- Socket.IO
- Firebase Admin SDK

### Integrations
- Firebase Authentication
- MongoDB Atlas
- Cloudinary
- Razorpay
- Gmail SMTP

### Deployment
- Vercel — Frontend
- Render — Backend
- MongoDB Atlas — Database
- Cloudinary — Media storage

---

## 🏗️ Project Architecture

```text
Mavix/
│
├── twitter/                  # Next.js frontend
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   └── lib/
│   ├── package.json
│   └── next.config.js
│
├── backend/                  # Express backend
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── utils/
│   ├── index.js
│   └── package.json
│
└── README.md
```

*Directory descriptions are based on the project structure and may evolve.*

---

## 🚀 Getting Started

### Prerequisites

Install the following:

- Node.js
- npm
- Git
- MongoDB Atlas account
- Firebase project
- Cloudinary account
- Razorpay account for payment testing

### 1. Clone the Repository

```bash
git clone https://github.com/muhil-amuthan/Mavix.git

cd Mavix
```

### 2. Configure the Backend

```bash
cd backend
npm install
```

Create a `.env` file inside the `backend` directory.

Configure the required variables using your own credentials:

```env
PORT=5001

MONGO_URI=your_mongodb_connection_string

FIREBASE_PROJECT_ID=your_firebase_project_id

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

EMAIL_USER=your_email_address
EMAIL_PASS=your_gmail_app_password

RAZORPAY_KEY_ID=your_razorpay_test_key_id
RAZORPAY_KEY_SECRET=your_razorpay_test_key_secret
RAZORPAY_WEBHOOK_SECRET=your_razorpay_webhook_secret

# Optional SMS OTP delivery (Twilio) for mobile phone recovery & non-French language switching
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_PHONE_NUMBER=+1XXXXXXXXXX

# Optional Firebase Admin credentials to sync password resets to Firebase Auth
FIREBASE_CLIENT_EMAIL=your_firebase_client_email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

Configure any additional variables required by the existing backend configuration.

Start the backend:

```bash
npm start
```

Backend local URL:

```text
http://localhost:5001
```

### 3. Configure the Frontend

Open another terminal:

```bash
cd twitter
npm install
```

Create `.env.local` inside the `twitter` directory.

```env
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_firebase_auth_domain
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_firebase_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_firebase_storage_bucket
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_firebase_messaging_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id

NEXT_PUBLIC_BACKEND_URL=http://localhost:5001
```

Start the frontend:

```bash
npm run dev
```

Frontend local URL:

```text
http://localhost:3000
```

---

## 🔐 Security Notes

- Never commit `.env` or `.env.local` files.
- Never expose Firebase Admin credentials.
- Never expose Razorpay secret keys in frontend code.
- Keep payment verification on the backend.
- Enforce admin permissions on the server.
- Validate user input and uploaded files.
- Use HTTPS for production deployments.
- Keep Razorpay in Test Mode during development.

---

## 🌐 Live Deployment

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | MongoDB Atlas |
| Media | Cloudinary |

**Repository:**  
https://github.com/muhil-amuthan/Mavix

**Frontend:**  
https://mavix-muhi.vercel.app

**Backend:**  
https://mavix-backend-sent.onrender.com

- **Portfolio:** [Muhil Amuthan Portfolio](https://muhil-dev.vercel.app)

---

## 🧪 Testing

Run frontend checks:

```bash
cd twitter
npx tsc --noEmit
npm run build
```

Run backend:

```bash
cd backend
npm start
```

Verify the backend health endpoint:

```text
http://localhost:5001/health
```

Test authentication, profile management, social interactions, media uploads, subscriptions, and admin authorization before production deployment.

---

## 🎯 Project Vision

Mavix aims to create a connected digital community where people can:

- Share knowledge and ideas.
- Explore new interests.
- Connect with like-minded people.
- Build meaningful communities.
- Discover opportunities.
- Grow through collaboration.

---

## 👨‍💻 Developer

**Muhil Amuthan M.**

Electronics and Communication Engineering Student  
AI/ML | Full Stack Development | IoT | Software Engineering

- GitHub: https://github.com/muhil-amuthan
- LinkedIn: https://www.linkedin.com/in/muhil-amuthan-m

---

## 📄 License

Refer to the repository's existing LICENSE file for licensing terms.

---

**Mavix — Connect. Share. Explore.** 🚀
