# 💸 RupeeFlow: Personal Expense Tracker
 
A mobile-first expense tracker for Indian users. Log what you spend, see where your money goes, and track it **today, this week, this month or this year**. All amounts are in ₹, formatted the Indian way (₹1,25,000).
 
Installable on Android as an app (PWA), with data stored securely in the cloud and synced across devices with Google Sign-In.
 
> Built with React · TypeScript · Firebase (Firestore + Auth) · Tailwind CSS · Vite, using Google AI Studio Build mode
 
**Live app:** add your published `.ai.studio` link here
 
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
| 8 categories | Food, Transport, Shopping, Bills, Health, Fun, Education, Other |
| Period reports | **Today / Week / Month / Year** tabs, with arrows to browse earlier periods |
| Key numbers | Total spent, number of expenses, daily average, % change vs previous period |
| Charts | Daily bars for week and month, monthly bars for the year |
| Category breakdown | Each category's total, share (%) and a coloured progress bar |
| Edit and delete | Tap to edit, swipe to delete, with an **Undo** snackbar |
| Cloud sync | Expenses saved in Cloud Firestore and synced across phone and laptop |
| Google Sign-In | One-tap login with Firebase Authentication |
| Backup | Export all expenses to CSV and import them back |
| Installable | PWA with app icon, full-screen standalone mode, offline indicator |
| Dark mode | Light and dark themes |
 
---
 
## 🏗️ Architecture
 
```mermaid
flowchart LR
    U[📱 User] --> A[React PWA<br/>Vite + Tailwind]
    A -->|Google Sign-In| B[Firebase Auth]
    A -->|read / write<br/>live updates| C[(Cloud Firestore<br/>Mumbai region)]
    C --> D[users/uid]
    D --> E[expenses/expenseId]
    R[Security Rules] -.guards.-> C
```
 
**Data model**
 
```
users/{userId}                     → email, displayName, createdAt, lastLoginAt
users/{userId}/expenses/{id}       → amount, category, note, date (YYYY-MM-DD), createdAt
```
 
---
 
## 🛡️ Security
 
Firestore access is locked down with [`firestore.rules`](firestore.rules), documented in [`security_spec.md`](security_spec.md):
 
- **Default deny:** every path is blocked unless a rule explicitly allows it.
- **Owner-only access:** a user can read and write only their own data (`request.auth.uid == userId`), and only with a verified email.
- **Closed schema:** each expense must have exactly the allowed fields. Extra fields (for example `isAdmin: true`) are rejected.
- **Validation:** amount must be positive and capped, category must be one of the 8 allowed values, note is limited to 120 characters, date must be `YYYY-MM-DD`.
- **Server timestamps:** `createdAt` must equal the server time and can't be changed later.
- **Tested against attacks:** [`firestore.rules.test.ts`](firestore.rules.test.ts) covers 12 attack cases, such as cross-user reads, spoofed timestamps and oversized notes.
 
No secret keys are stored in this repository. The Firebase web config in `firebase-applet-config.json` is a public project identifier by design; access is controlled by the security rules above.
 
---
 
## 🧰 Tech Stack
 
- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Lucide icons
- **Build:** Vite, `vite-plugin-pwa`
- **Backend:** Firebase Authentication (Google), Cloud Firestore (asia-south1, Mumbai)
- **Tooling:** Google AI Studio Build mode, ESLint with the Firebase security-rules plugin
 
An `android/` folder contains a native **Kotlin + Jetpack Compose + Room** version of the app as source code for reference. It is not built or published.
 
---
 
## 🚀 Run Locally
 
```bash
git clone https://github.com/ankitaharihar/rupeeflow.git
cd rupeeflow
npm install
npm run dev
```
 
The app opens at `http://localhost:3000`. To use your own Firebase project, replace the values in `firebase-applet-config.json` and deploy `firestore.rules` to it.
 
---
 
## 📲 Install on Android
 
1. Open the live app link in **Chrome** on your phone.
2. Sign in with Google.
3. Tap **⋮ → Add to Home screen** (or **Install app**).
 
---
 
## 🔮 Future Improvements
 
- [ ] Monthly budget per category with alerts
- [ ] Natural-language quick add ("250 pizza, 40 chai") using Gemini
- [ ] Recurring expenses (rent, subscriptions)
- [ ] Spending insights and tips
 
---
 
## 👩‍💻 Author
 
**Ankita Harihar (Ani)**, aspiring AI Engineer
 
[GitHub](https://github.com/ankitaharihar) · [LinkedIn](https://www.linkedin.com/in/ankita-harihar/) · [Medium](https://medium.com/@AnkitaHarihar)
 
