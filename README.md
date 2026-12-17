# Snake Duel

A mobile-first, skill-based PvP Snake game. Two players accept a challenge with an entry fee, each plays their own Snake round under identical conditions, and the higher score takes the prize pool (minus a platform fee).

## Features

- Challenge lobby: create a match with an entry fee, or join an open one
- Separate but identical game boards for each player, with server-side score comparison
- Wallet with deposits and withdrawals through Nigerian payment gateways
- Player profiles with username, avatar, match history and win/loss record
- Sign-in with phone number, email or Google

## Tech stack

- React + TypeScript + Vite
- Tailwind CSS and shadcn/ui
- Supabase for auth, database and storage

## Running locally

```bash
npm install
npm run dev
```

Create a `.env` file with your own Supabase project values (see the variable names in the existing `.env`).

---

Built by **Destiny Ajibade** · [github.com/Cyber-Destiny](https://github.com/Cyber-Destiny)
