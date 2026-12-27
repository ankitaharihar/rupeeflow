# 💸 RupeeFlow: Personal Expense Tracker...
 
A mobile-first expense tracker for Indian users. Log what you spend, set a monthly budget, and see where your money goes **today, this week, this month or this year**. All amounts are in ₹, formatted the Indian way (₹1,25,000).
 
Works in the browser, installs on Android as an app, and syncs your data across phone and laptop with Google Sign-In.
 
**🌐 Live app:** [rupeeflow-ani.ai.studio](https://rupeeflow-ani.ai.studio) &nbsp;·&nbsp; **📱 Android APK:** [Latest release](https://github.com/ankitaharihar/rupeeflow/releases/latest)
 
> Built with React · TypeScript · Firebase (Firestore + Auth) · Express · Gemini API · Tailwind CSS · Vite, using Google AI Studio Build mode
 
---
 
## 📸 Screenshots
 
| Reports | Add expense | Where it went |
|---|---|---|
| ![Reports](screenshot-reports.png) | ![Add expense](screenshot-add.png) | ![Categories](screenshot-categories.png) |
 
---
 
## ✨ Features
 
| Feature | Details |
|---|---|
| Quick add | Big **+** button, number keypad, category chips, optional note, any past date |
| Add from bank SMS | Paste a bank or UPI SMS and Gemini fills in the amount, category and note |
| Monthly budget | Set a budget and watch a progress bar: green, orange at 80%, red when over. A warning appears when a new expense crosses the limit |
| 8 categories | Food, Transport, Shopping, Bills, Health, Fun, Education, Other |
| Period reports | **Today / Week / Month / Year** tabs, with arrows to browse earlier periods |
| Key numbers | Total spent, number of expenses, daily average, % change vs previous period |
| Charts | Daily bars for week and month, monthly bars for the year |
| Where it went | Each category's total, share (%) and a coloured progress bar |
| Edit and delete | Tap to edit, swipe to delete, with an **Undo** snackbar |
| Cloud sync | Expenses saved in Cloud Firestore and synced live across devices |
| Google Sign-In | One-tap login with Firebase Authentication |
| Backup | Export all expenses to CSV and import them back |
| Installable | PWA and Android app (Trusted Web Activity), offline indicator |
| Dark mode | Light, dark or follow the device |
 
---
 
## 🏗️ Architecture
 
```mermaid
flowchart LR
    U[📱 User] --> A[React PWA<br/>Vite + Tailwind]
    A -->|Google Sign-In| B[Firebase Auth]
    A -->|read / write<br/>live updates| C[(Cloud Firestore<br/>Mumbai region)]
    R[Security Rules] -.guards.-> C
    A -->|SMS text +<br/>ID token| S[Express server<br/>/api/parse-sms]
    S -->|verify token| B
    S -->|parse SMS| G[Gemini API]
```
 
**Data model**
 
```
users/{userId}                     → email, displayName, createdAt, lastLoginAt, monthlyBudget (optional)
users/{userId}/expenses/{id}       → amount, category, note, date (YYYY-MM-DD), createdAt
```
 
**How "Add from SMS" works**
 
1. The user pastes a bank SMS in the app.
2. The app sends the text to `/api/parse-sms` with the user's Firebase ID token.
3. The server verifies the token, applies a per-user rate limit, and asks Gemini to extract the amount, merchant and category as JSON.
4. The app pre-fills the expense form. The user checks it and taps Save. The SMS itself is never stored.
 
---
 
## 🛡️ Security
 
**Database (Firestore rules)**, defined in [`firestore.rules`](firestore.rules) and documented in [`security_spec.md`](security_spec.md):
 
- **Default deny:** every path is blocked unless a rule explicitly allows it.
- **Owner-only access:** a user can read and write only their own data, and only with a verified email.
- **Closed schema:** each document may contain only the allowed fields. Extra fields (for example `isAdmin: true`) are rejected.
- **Validation:** amount must be positive and capped, category must be one of the 8 allowed values, note is limited to 120 characters, date must be `YYYY-MM-DD`, monthly budget must be a number from 0 to ₹1,00,00,000.
- **Server timestamps:** `createdAt` must equal the server time and can't be changed later.
- **Attack tests:** [`firestore.rules.test.ts`](firestore.rules.test.ts) checks cases such as cross-user reads, spoofed timestamps and oversized notes.
 
**API and keys**
 
- The Gemini API key lives only on the server, in AI Studio Secrets. It is never sent to the browser or committed to this repo.
- `/api/parse-sms` accepts only signed-in users (verified Firebase ID token), with a request size limit and a per-user rate limit.
- The Firebase web config in `firebase-applet-config.json` is a public identifier by design. Its API key is restricted in Google Cloud to this app's websites and to the Firebase APIs it needs.
- GitHub secret scanning with push protection is enabled.
 
---
 
## 🧰 Tech Stack
 
- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Lucide icons
- **Build:** Vite, `vite-plugin-pwa`
- **Backend:** Express (Node.js), Firebase Admin SDK, Gemini API (`@google/genai`)
- **Database and auth:** Cloud Firestore (asia-south1, Mumbai), Firebase Authentication (Google)
- **Android:** Trusted Web Activity built with PWABuilder, verified with Digital Asset Links
- **Tooling:** Google AI Studio Build mode, ESLint with the Firebase security-rules plugin
 
An `android/` folder contains a native **Kotlin + Jetpack Compose + Room** version of the app as source code for reference. It is not built or published.
 
---
 
## 💡 What I learned
 
- Writing Firestore security rules so each user can only reach their own data, and testing them against attack cases
- Keeping an AI key on the server and protecting the endpoint with token checks and rate limits
- Turning a web app into an installable Android app (PWA + Trusted Web Activity) and serving Android asset links from Express
- Responding to a GitHub secret-scanning alert: understanding which keys are public by design and restricting them instead of rotating
- Shipping features from real user feedback (the monthly budget and SMS ideas came from friends using the app)
 
---
 
## 🚀 Run Locally
 
```bash
git clone https://github.com/ankitaharihar/rupeeflow.git
cd rupeeflow
npm install
cp .env.example .env    # then put your own GEMINI_API_KEY in .env
npm run dev
```
 
The app opens at `http://localhost:3000`. To use your own Firebase project, replace the values in `firebase-applet-config.json` and deploy `firestore.rules` to it. Never commit your `.env` file.
 
---
 
## 📲 Install
 
**Android (app):** download `RupeeFlow.apk` from the [latest release](https://github.com/ankitaharihar/rupeeflow/releases/latest) and open it. You may need to allow installs from your browser.
 
**Android (from Chrome):** open the [live app](https://rupeeflow-ani.ai.studio) in Chrome → sign in → tap **⋮ → Add to Home screen** (or **Install app**).
 
**iPhone:** open the [live app](https://rupeeflow-ani.ai.studio) in Safari → tap **Share → Add to Home Screen**.
 
---
 
## 🔮 Roadmap
 
- [x] Monthly budget with overspend warnings
- [x] Add an expense from a bank SMS with Gemini
- [ ] Weekly spending summary
- [ ] Weekly push notifications
- [ ] Budget per category
- [ ] Natural-language quick add ("250 pizza, 40 chai")
- [ ] Recurring expenses (rent, subscriptions)
- [ ] Google Play Store release
 
---
📧 Support and privacy questions: [rupee.flowwapp@gmail.com](mailto:rupee.flowwapp@gmail.com) · [Privacy Policy](https://rupeeflow-ani.ai.studio/privacy) · [Delete account](https://rupeeflow-ani.ai.studio/delete-account)

---
 
💬 Feedback and feature ideas are welcome: open an [issue](https://github.com/ankitaharihar/rupeeflow/issues).
 
